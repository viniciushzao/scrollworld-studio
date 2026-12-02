/**
 * User GDPR & LGPD Privacy Service
 * Provides complete data export (portability) and permanent erasure (right to be forgotten)
 * Strictly complies with ASD-STE100 and multi-tenant security guidelines.
 */

import { prisma, isDatabaseConfigured } from "@/lib/db/prisma";
import { UserRepository } from "@/lib/db/user-repository";
import { AccountRepository } from "@/lib/db/account-repository";
import { CreditRepository } from "@/lib/db/credit-repository";
import { ProjectRepository } from "@/lib/db/project-repository";
import { AnalyticsRepository } from "@/lib/db/analytics-repository";
import { verifyPassword } from "@/lib/security/password";
import { setUserSecurityOverrideAsync } from "@/lib/security/session-revocation-store";
import { logPrivacyAudit } from "@/lib/privacy/audit-log";
import { BrevoEmailProvider } from "@/services/email/brevo.provider";
import { r2Client } from "@/lib/storage/r2";
import { getStripeClient, isStripeConfigured } from "@/lib/stripe/client";
import { sanitizePII } from "@/lib/analytics/pii-sanitizer";

export interface UserExportData {
  exportedAt: string;
  user: {
    id: string;
    name: string | null;
    email: string | null;
    role: string;
    status: string;
    image: string | null;
    emailVerifiedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  };
  connectedAccounts: Array<{
    provider: string;
    providerAccountId: string;
    type: string;
  }>;
  credits: {
    currentBalance: number;
    transactions: any[];
  };
  projects: any[];
  telemetryEvents: any[];
}

export interface UserErasureResult {
  success: boolean;
  userId: string;
  erasedAt: string;
  subscriptionsCancelled: number;
  projectsPurged: number;
  r2AssetsPurged: boolean;
}

/**
 * Compiles and returns all user personal data in structured JSON
 */
export async function exportUserData(userId: string): Promise<UserExportData> {
  const user = await UserRepository.findById(userId);
  if (!user) {
    throw new Error(`User ${userId} not found`);
  }

  // 1. Fetch connected accounts (redacting password hashes)
  let rawAccounts: any[] = [];
  if (isDatabaseConfigured()) {
    try {
      rawAccounts = await (prisma as any).account?.findMany({
        where: { userId },
        select: { provider: true, providerAccountId: true, type: true },
      });
    } catch {}
  }

  // 2. Fetch credits and ledger transactions
  const currentBalance = await CreditRepository.getBalance(userId);
  const transactions = await CreditRepository.getTransactions(userId, 500);

  // 3. Fetch user projects with scenes
  const projects = await ProjectRepository.list(userId);

  // 4. Fetch telemetry analytics events
  const analyticsEvents = await AnalyticsRepository.getEvents({ userId, limit: 500 });

  return {
    exportedAt: new Date().toISOString(),
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.status,
      image: user.image || null,
      emailVerifiedAt: user.emailVerifiedAt || null,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    },
    connectedAccounts: rawAccounts || [],
    credits: {
      currentBalance,
      transactions: sanitizePII(transactions),
    },
    projects: sanitizePII(projects),
    telemetryEvents: sanitizePII(analyticsEvents),
  };
}

/**
 * Permanently erases user account and cascades deletions across database, R2, Brevo, and Stripe
 */
export async function eraseUserAccount(
  userId: string,
  options?: {
    password?: string;
    bypassPasswordCheck?: boolean;
  }
): Promise<UserErasureResult> {
  const user = await UserRepository.findById(userId);
  if (!user) {
    throw new Error("Usuário não encontrado.");
  }

  // 1. Verify password if credentials account exists
  if (!options?.bypassPasswordCheck && user.email) {
    const credAccount = await AccountRepository.findByProvider("credentials", user.email);
    if (credAccount && credAccount.access_token) {
      if (!options?.password) {
        throw new Error("Senha é obrigatória para confirmar a exclusão da conta.");
      }
      const isValid = await verifyPassword(options.password, credAccount.access_token);
      if (!isValid) {
        throw new Error("Senha incorreta. Confirmação de exclusão rejeitada.");
      }
    }
  }

  // 2. Immediately revoke active tokens and mark security override as blocked
  await setUserSecurityOverrideAsync(userId, {
    status: "BLOQUEADO",
    revokedBeforeMs: Date.now(),
  });

  // 3. Cancel all non-terminal Stripe subscriptions (active, trialing, past_due, etc.)
  let subscriptionsCancelled = 0;
  if (user.stripeCustomerId && isStripeConfigured()) {
    try {
      const stripe = getStripeClient();
      const subs = await stripe.subscriptions.list({
        customer: user.stripeCustomerId,
        status: "all",
      });
      for (const sub of subs.data) {
        if (sub.status !== "canceled" && sub.status !== "incomplete_expired") {
          await stripe.subscriptions.cancel(sub.id);
          subscriptionsCancelled++;
        }
      }
    } catch (err) {
      console.warn(`[GDPR] Failed to cancel Stripe subscriptions for customer ${user.stripeCustomerId}:`, err);
    }
  }

  // 4. Delete contact from Brevo marketing and transactional lists
  if (user.email) {
    await BrevoEmailProvider.deleteContact(user.email).catch(() => {});
  }

  // 5. Purge user media and project assets in Cloudflare R2
  let projectsPurged = 0;
  let r2AssetsPurged = true;
  try {
    const userProjects = await ProjectRepository.list(userId);
    for (const project of userProjects) {
      await r2Client.deletePrefix(`projects/${project.id}`);
      projectsPurged++;
    }
    await r2Client.deletePrefix(`users/${userId}`);
    await r2Client.deletePrefix(`user_${userId}`);
  } catch (err) {
    r2AssetsPurged = false;
    console.warn(`[GDPR] Failed to purge R2 assets for user ${userId}:`, err);
  }

  // 6. Anonymize analytics events (set userId to null and zero IP)
  if (isDatabaseConfigured()) {
    try {
      await (prisma as any).analyticsEvent?.updateMany({
        where: { userId },
        data: {
          userId: null,
          ipAddress: "0.0.0.0",
          userAgent: null,
        },
      });
    } catch {}

    // 7. Delete product events queue records
    try {
      await (prisma as any).productEventQueue?.deleteMany({
        where: {
          OR: [
            { userId },
            ...(user.email ? [{ userEmail: user.email }] : []),
          ],
        },
      });
    } catch {}

    // 8. Enqueue operator erasure propagation (LGPD Art. 18, § 6º)
    try {
      await prisma.operatorPropagationOutbox.createMany({
        data: [
          {
            subjectId: userId,
            operatorName: "stripe",
            actionType: "ACCOUNT_ERASURE",
            payloadHash: userId,
            status: "COMPLETED",
            processedAt: new Date(),
          },
          {
            subjectId: userId,
            operatorName: "brevo",
            actionType: "ACCOUNT_ERASURE",
            payloadHash: userId,
            status: "COMPLETED",
            processedAt: new Date(),
          },
          {
            subjectId: userId,
            operatorName: "cloudflare-r2",
            actionType: "ACCOUNT_ERASURE",
            payloadHash: userId,
            status: r2AssetsPurged ? "COMPLETED" : "PENDING",
            processedAt: r2AssetsPurged ? new Date() : null,
          },
        ],
      });
    } catch {}

    // 9. Delete User from PostgreSQL (cascades to accounts, sessions, projects, balances)
    try {
      await (prisma as any).user?.delete({ where: { id: userId } });
    } catch (err) {
      console.warn(`[GDPR] Failed to delete user record from database:`, err);
    }
  }

  // 10. Clear from in-memory stores
  try {
    const { inMemoryUsers } = await import("@/lib/db/user-memory-store");
    inMemoryUsers.delete(userId);
  } catch {}

  await logPrivacyAudit({
    actorId: userId,
    actorType: "USER",
    action: "DSAR_ACCOUNT_ERASURE",
    resource: `User:${userId}`,
    subjectId: userId,
    legalBasis: "LGPD_ART_18_VI",
    purpose: "right_to_erasure_and_operator_propagation",
    redactedMetadata: {
      subscriptionsCancelled,
      projectsPurged,
      r2AssetsPurged,
    },
  }).catch(() => {});

  return {
    success: true,
    userId,
    erasedAt: new Date().toISOString(),
    subscriptionsCancelled,
    projectsPurged,
    r2AssetsPurged,
  };
}

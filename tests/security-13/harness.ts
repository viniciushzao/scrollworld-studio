import { NextRequest } from "next/server";
import { UserRepository } from "@/lib/db/user-repository";
import { AccountRepository } from "@/lib/db/account-repository";
import {
  AnalyticsRepository,
  CreditRepository,
  JobRepository,
  ProjectRepository,
  WebhookRepository,
} from "@/lib/db/repository";
import { inMemoryWebhookEvents } from "@/lib/db/webhook-memory-store";
import { createAuthToken, UserRole } from "@/lib/security/auth";
import { hashPassword } from "@/lib/security/password";
import { resetRateLimit } from "@/lib/security/rate-limit";
import { BrevoEmailProvider } from "@/services/email/brevo.provider";
import { EmailVerificationService } from "@/services/email/verification.service";
import { AccountStatus } from "@/types/email-verification.types";

export interface SubcaseResult {
  vectorId: number;
  subcaseId: string;
  title: string;
  passed: boolean;
  expected: string;
  observed: string;
  durationMs?: number;
}

export interface VectorSummary {
  vectorId: number;
  name: string;
  subcases: SubcaseResult[];
  passedCount: number;
  failedCount: number;
}

export interface SyntheticActor {
  id: string;
  email: string;
  name: string;
  role: "CREATOR" | "PRO" | "ADMIN";
  status: AccountStatus;
  password: string;
  token: string;
}

export interface CapturedEmailDispatch {
  toEmail: string;
  toName: string;
  subject: string;
  htmlContent: string;
  otpCode?: string;
}

export const capturedEmails: CapturedEmailDispatch[] = [];

export function configureSecurityTestEnv(): void {
  process.env.DATABASE_URL = "";
  process.env.REDIS_URL = "";
  process.env.OTP_SECRET = "test_otp_hmac_secret_key_with_minimum_32_chars_2026";
  process.env.BREVO_WEBHOOK_SECRET = "whsec_scrollworld_brevo_test_secret_2026";
  process.env.BREVO_SENDER_NAME = "OrbitFlow Studio";
  process.env.BREVO_SENDER_EMAIL = "noreply@orbitflow.space";
  process.env.STRIPE_SECRET_KEY = "sk_test_scrollworld_security13_dummy_key";
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_scrollworld_stripe_test_secret_2026";
  process.env.AUTH_SECRET = "scrollworld_security13_auth_secret_key_2026";
  process.env.NEXTAUTH_SECRET = "scrollworld_security13_auth_secret_key_2026";
  process.env.APP_URL = "http://localhost:3000";
  process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";

  BrevoEmailProvider.setTransportHook(async (payload) => {
    const codeMatch = payload.htmlContent.match(/\b(\d{6})\b/);
    capturedEmails.push({
      toEmail: payload.toEmail,
      toName: payload.toName,
      subject: payload.subject,
      htmlContent: payload.htmlContent,
      otpCode: payload.otpCode || (codeMatch ? codeMatch[1] : undefined),
    });
    return {
      messageId: `<sec13_${Date.now()}_${Math.random().toString(16).slice(2, 8)}@orbitflow.space>`,
    };
  });
}

configureSecurityTestEnv();

export function sanitizeAllState(): void {
  UserRepository.clearInMemory();
  AccountRepository.clearInMemory();
  CreditRepository.clearInMemory();
  ProjectRepository.clearInMemory();
  JobRepository.clearInMemory();
  WebhookRepository.clearInMemory();
  EmailVerificationService.clearInMemory();
  AnalyticsRepository.clearInMemory();
  inMemoryWebhookEvents.clear();
  resetRateLimit();
  capturedEmails.length = 0;
}

export function buildJsonRequest(
  url: string,
  method: string,
  body?: unknown,
  headers?: Record<string, string>
): NextRequest {
  const reqHeaders = new Headers(headers);
  const upperMethod = method.toUpperCase();
  const hasBody = body !== undefined && upperMethod !== "GET" && upperMethod !== "HEAD";
  const serializedBody = hasBody ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined;
  if (hasBody && !reqHeaders.has("content-type")) reqHeaders.set("content-type", "application/json");
  return new NextRequest(url, { method: upperMethod, headers: reqHeaders, ...(serializedBody !== undefined ? { body: serializedBody } : {}) });
}

export async function readJsonBody(res: Response): Promise<Record<string, unknown>> {
  const raw = await res.text();
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
    return { value: parsed };
  } catch {
    return { raw };
  }
}

export async function createSyntheticActor(params: {
  id: string;
  email: string;
  name: string;
  role: "CREATOR" | "PRO" | "ADMIN";
  status: AccountStatus;
  balanceUsd?: number;
}): Promise<SyntheticActor> {
  const normalizedEmail = params.email.toLowerCase().trim();
  const password = "Sec13ValidPassword!2026";
  const passwordHash = await hashPassword(password);

  await UserRepository.upsertUser({
    id: params.id,
    email: normalizedEmail,
    name: params.name,
    role: params.role as UserRole,
    status: params.status,
    emailVerifiedAt: params.status === "ATIVO" ? new Date() : null,
  });

  await AccountRepository.saveCredentials(params.id, normalizedEmail, passwordHash);
  await CreditRepository.initializePendingBalance(params.id);

  const targetBalance = params.balanceUsd !== undefined ? params.balanceUsd : params.status === "ATIVO" ? CreditRepository.DEFAULT_INITIAL_BALANCE : 0;
  if (targetBalance > 0) {
    await CreditRepository.addCredits(params.id, targetBalance, "Security 13 synthetic seed balance", `sec13_seed_${params.id}_${Date.now()}`);
  }

  const token = await createAuthToken({
    id: params.id,
    email: normalizedEmail,
    name: params.name,
    role: params.role as UserRole,
    status: params.status,
  });

  return { id: params.id, email: normalizedEmail, name: params.name, role: params.role, status: params.status, password, token };
}

export function computeMedianMs(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function assertNoSecretLeak(rawBody: string, extraForbidden: string[] = []): { clean: boolean; leakedTokens: string[] } {
  const defaultSensitive = [
    "postgres://",
    "postgresql://",
    "password_hash",
    "passwordHash",
    "access_token",
    "STRIPE_SECRET_KEY",
    "BREVO_API_KEY",
    "AUTH_SECRET",
    "OTP_SECRET",
    "at Object.",
    "at async ",
    ...extraForbidden,
  ];
  const leakedTokens = defaultSensitive.filter((token) => token.length > 0 && rawBody.includes(token));
  return { clean: leakedTokens.length === 0, leakedTokens };
}

export function recordCheck(
  vectorId: number,
  subcaseId: string,
  title: string,
  passed: boolean,
  expected: string,
  observed: string,
  durationMs?: number
): SubcaseResult {
  const icon = passed ? "PASS" : "FAIL";
  const timingTag = durationMs !== undefined ? ` (${durationMs.toFixed(1)} ms)` : "";
  console.log(`  [${icon}] V${vectorId}.${subcaseId} ${title}${timingTag} -> ${observed}`);
  return { vectorId, subcaseId, title, passed, expected, observed, durationMs };
}

export function summarizeVector(vectorId: number, name: string, subcases: SubcaseResult[]): VectorSummary {
  const passedCount = subcases.filter((s) => s.passed).length;
  return { vectorId, name, subcases, passedCount, failedCount: subcases.length - passedCount };
}

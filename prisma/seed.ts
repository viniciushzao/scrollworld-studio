import { prisma } from "../src/lib/db/prisma";
import { hashPassword } from "../src/lib/security/password";
import crypto from "crypto";

async function main() {
  const adminPassword = process.env.SEED_ADMIN_PASSWORD?.trim() || "";
  if (adminPassword.length < 12) {
    throw new Error("SEED_ADMIN_PASSWORD deve ser configurada com no mínimo 12 caracteres.");
  }

  const rawEmails = process.env.SEED_ADMIN_EMAILS?.trim() || "";
  const adminEmails = rawEmails
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  if (adminEmails.length === 0) {
    throw new Error("SEED_ADMIN_EMAILS deve conter ao menos um email administrativo.");
  }

  const passwordHash = await hashPassword(adminPassword);
  const now = new Date();

  for (const adminEmail of adminEmails) {
    const user = await prisma.user.upsert({
      where: { email: adminEmail },
      update: {
        name: "Super Admin",
        role: "ADMIN",
        status: "ATIVO",
        emailVerified: now,
        emailVerifiedAt: now,
      },
      create: {
        id: "usr_admin_" + crypto.randomBytes(6).toString("hex"),
        email: adminEmail,
        name: "Super Admin",
        role: "ADMIN",
        status: "ATIVO",
        emailVerified: now,
        emailVerifiedAt: now,
        creditBalance: {
          create: {
            balance: 9999.0,
          },
        },
      },
    });

    await prisma.account.upsert({
      where: {
        provider_providerAccountId: {
          provider: "credentials",
          providerAccountId: adminEmail,
        },
      },
      update: {
        access_token: passwordHash,
      },
      create: {
        id: "acc_" + crypto.randomBytes(8).toString("hex"),
        userId: user.id,
        type: "credentials",
        provider: "credentials",
        providerAccountId: adminEmail,
        access_token: passwordHash,
      },
    });

    console.log(`[Seed] Conta ADMIN suprema garantida: ${adminEmail}`);
  }
}

main()
  .catch((e) => {
    console.error("[Seed Error]", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

/**
 * OTP Verification & Account Activation Processor (`PENDENTE` -> `ATIVO` + US$ 2.00 Welcome Grant)
 */

import { isDatabaseConfigured } from "@/lib/db/prisma";
import { UserRepository } from "@/lib/db/user-repository";
import { CreditRepository } from "@/lib/db/credit-repository";
import { OtpVerificationRecord, VerifyOtpResult } from "@/types/email-verification.types";
import { verifyOtpCode } from "./otp-crypto.service";
import {
  PrismaExtendedClient,
  extPrisma,
  inMemoryOtpByEmail,
  activationDurationsSeconds,
  isEmailSuppressedInStore,
  findLatestOtpRecordInStore,
} from "./verification-store";

export async function executeVerifyCodeAndActivateUser(params: {
  email: string;
  code: string;
}): Promise<VerifyOtpResult> {
  const normalizedEmail = params.email.toLowerCase().trim();
  const candidateCode = params.code.trim();

  const user = await UserRepository.findByEmail(normalizedEmail);
  const otpRecord = await findLatestOtpRecordInStore(normalizedEmail);

  if (user?.status === "BLOQUEADO" || isEmailSuppressedInStore(normalizedEmail)) {
    return {
      success: false,
      status: "BLOQUEADO",
      httpStatus: 403,
      code: "ACCOUNT_BLOCKED",
      message: "Esta conta ou endereço de e-mail foi bloqueado permanentemente.",
    };
  }

  // 1. Replay protection if account is already verified and OTP was consumed (`409 Conflict`)
  if (
    user &&
    user.status === "ATIVO" &&
    user.emailVerifiedAt !== null &&
    (!otpRecord || otpRecord.consumedAt !== null)
  ) {
    return {
      success: false,
      status: "ATIVO",
      verifiedAt: user.emailVerifiedAt,
      httpStatus: 409,
      code: "ALREADY_VERIFIED",
      message: "Este email já foi verificado e sua conta já está ativa.",
    };
  }

  if (!otpRecord) {
    return {
      success: false,
      httpStatus: 400,
      code: "OTP_NOT_FOUND",
      message: "Nenhum código de verificação pendente encontrado para este email.",
    };
  }

  // 2. If OTP was already consumed, block replay with 409 Conflict
  if (otpRecord.consumedAt !== null) {
    return {
      success: false,
      status: user?.status || "ATIVO",
      httpStatus: 409,
      code: "ALREADY_VERIFIED",
      message: "Este código de verificação já foi utilizado.",
    };
  }

  // 3. Check if max brute-force attempts (5) have already been reached
  if (otpRecord.attempts >= otpRecord.maxAttempts) {
    return {
      success: false,
      remainingAttempts: 0,
      httpStatus: 429,
      code: "MAX_ATTEMPTS_EXCEEDED",
      message:
        "Limite máximo de 5 tentativas excedido. O código foi invalidado por segurança. Solicite um novo código.",
    };
  }

  // 4. Check 15-minute TTL expiration (`410 Gone`)
  const now = new Date();
  if (now.getTime() > otpRecord.expiresAt.getTime()) {
    return {
      success: false,
      httpStatus: 410,
      code: "CODE_EXPIRED",
      message:
        "O código de verificação expirou (prazo de 15 minutos encerrado). Solicite um novo código.",
    };
  }

  // 5. Constant-time HMAC-SHA256 comparison (`crypto.timingSafeEqual`)
  const isValid = verifyOtpCode(candidateCode, otpRecord.codeHash);

  if (!isValid) {
    let updatedAttempts = otpRecord.attempts + 1;

    if (isDatabaseConfigured() && extPrisma.otpVerification) {
      try {
        const dbUpdated = (await extPrisma.otpVerification.update({
          where: { id: otpRecord.id },
          data: { attempts: { increment: 1 } },
        })) as { attempts?: number } | null;
        if (typeof dbUpdated?.attempts === "number") {
          updatedAttempts = dbUpdated.attempts;
        }
      } catch {}
    }

    const updatedRecord: OtpVerificationRecord = {
      ...otpRecord,
      attempts: updatedAttempts,
    };
    inMemoryOtpByEmail.set(normalizedEmail, updatedRecord);

    if (updatedAttempts >= otpRecord.maxAttempts) {
      return {
        success: false,
        remainingAttempts: 0,
        httpStatus: 429,
        code: "MAX_ATTEMPTS_EXCEEDED",
        message:
          "Limite máximo de 5 tentativas incorretas atingido. Este código foi bloqueado e invalidado.",
      };
    }

    const remaining = Math.max(0, otpRecord.maxAttempts - updatedAttempts);
    return {
      success: false,
      remainingAttempts: remaining,
      httpStatus: 400,
      code: "CODE_INVALID",
      message: `Código de verificação incorreto. Você ainda possui ${remaining} tentativa(s).`,
    };
  }

  // 6. Code is valid! Mark OTP as consumed with concurrency protection
  const verifiedAt = new Date();

  const currentMemRecord = inMemoryOtpByEmail.get(normalizedEmail);
  if (currentMemRecord?.consumedAt !== null && currentMemRecord?.consumedAt !== undefined) {
    return {
      success: false,
      status: user?.status || "ATIVO",
      httpStatus: 409,
      code: "ALREADY_VERIFIED",
      message: "Este código de verificação já foi utilizado.",
    };
  }

  const consumedRecord: OtpVerificationRecord = {
    ...otpRecord,
    consumedAt: verifiedAt,
  };
  inMemoryOtpByEmail.set(normalizedEmail, consumedRecord);

  const targetUserId = user?.id || otpRecord.userId;

  if (isDatabaseConfigured() && extPrisma.$transaction) {
    try {
      await extPrisma.$transaction(async (tx: PrismaExtendedClient) => {
        const existingTxRecord = tx.otpVerification?.findUnique
          ? await tx.otpVerification.findUnique({
              where: { id: otpRecord.id },
            })
          : null;
        if (existingTxRecord?.consumedAt) {
          throw new Error("OTP_ALREADY_CONSUMED");
        }
        await tx.otpVerification?.update({
          where: { id: otpRecord.id },
          data: { consumedAt: verifiedAt },
        });
        await tx.user?.update({
          where: { id: targetUserId },
          data: { status: "ATIVO", emailVerified: verifiedAt, emailVerifiedAt: verifiedAt },
        });
      });
    } catch (txErr: any) {
      if (txErr?.message === "OTP_ALREADY_CONSUMED") {
        return {
          success: false,
          status: user?.status || "ATIVO",
          httpStatus: 409,
          code: "ALREADY_VERIFIED",
          message: "Este código de verificação já foi utilizado.",
        };
      }
    }
  }

  const activationSeconds = Math.max(
    1,
    Math.round((verifiedAt.getTime() - otpRecord.createdAt.getTime()) / 1000)
  );
  activationDurationsSeconds.push(activationSeconds);

  // 7. Transition User status from PENDENTE to ATIVO
  await UserRepository.updateVerificationStatus(targetUserId, "ATIVO", verifiedAt);

  // 8. Grant idempotent US$ 2.00 welcome bonus
  const creditResult = await CreditRepository.grantWelcomeCreditsIdempotent(targetUserId);

  return {
    success: true,
    status: "ATIVO",
    verifiedAt,
    creditsGranted: creditResult.granted,
    httpStatus: 200,
    code: "VERIFIED",
    message: "Email verificado com sucesso! Sua conta está ativa.",
  };
}

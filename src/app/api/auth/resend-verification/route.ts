/**
 * POST /api/auth/resend-verification
 *
 * Invalidates any previous pending OTP code, generates a new 6-digit code,
 * resets the 15-minute expiration timer, and dispatches a new email via Brevo
 * while strictly enforcing the 60-second cooldown and max 5 resends/hour limit.
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { EmailVerificationService } from "@/services/email/verification.service";
import { createSafeErrorResponse } from "@/lib/security/error-sanitizer";
import {
  getClientIp,
  checkRateLimitAsync,
  createRateLimitHeaders,
} from "@/lib/security/rate-limit";

const ResendVerificationSchema = z.object({
  email: z
    .string({ required_error: "O endereço de e-mail é obrigatório." })
    .trim()
    .toLowerCase()
    .email("Formato de e-mail inválido.")
    .max(255),
});

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const clientIp = getClientIp(request);
    const ipCheck = await checkRateLimitAsync(clientIp, {
      maxRequests: 10,
      windowSeconds: 60,
      prefix: "rl:resend_otp_ip",
    });

    if (!ipCheck.success) {
      const retrySeconds = ipCheck.retryAfterSeconds || 60;
      return NextResponse.json(
        {
          success: false,
          code: "RATE_LIMITED_IP",
          error: `Muitas solicitações a partir deste IP. Aguarde ${retrySeconds} segundos.`,
        },
        { status: 429, headers: createRateLimitHeaders(ipCheck) }
      );
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        {
          success: false,
          code: "INVALID_BODY",
          error: "Payload JSON inválido na requisição.",
        },
        { status: 400 }
      );
    }

    const parsed = ResendVerificationSchema.safeParse(rawBody);
    if (!parsed.success) {
      const firstError =
        parsed.error.issues[0]?.message || "Endereço de e-mail inválido.";
      return NextResponse.json(
        {
          success: false,
          code: "VALIDATION_ERROR",
          error: firstError,
        },
        { status: 400 }
      );
    }

    const email = parsed.data.email;
    const resendResult = await EmailVerificationService.resendOtpCode({ email });

    if (!resendResult.success) {
      if (
        resendResult.code === "COOLDOWN_ACTIVE" ||
        resendResult.code === "HOURLY_LIMIT_EXCEEDED"
      ) {
        const retryAfter = resendResult.retryAfterSeconds ?? 60;
        return NextResponse.json(
          {
            success: false,
            code: resendResult.code,
            error:
              resendResult.error ||
              `Aguarde ${retryAfter} segundos antes de solicitar um novo código.`,
            retryAfterSeconds: retryAfter,
            data: {
              resendCooldownSeconds: resendResult.resendCooldownSeconds,
              retryAfterSeconds: retryAfter,
            },
          },
          {
            status: 429,
            headers: {
              "Retry-After": String(retryAfter),
            },
          }
        );
      }

      if (resendResult.code === "ALREADY_VERIFIED") {
        return NextResponse.json(
          {
            success: true,
            code: "OTP_RESENT",
            data: {
              email,
              expiresInSeconds: 900,
              resendCooldownSeconds: 60,
            },
            message:
              "Se o e-mail estiver pendente de verificação, enviamos um novo código de 6 dígitos.",
          },
          { status: 200 }
        );
      }

      return NextResponse.json(
        {
          success: false,
          code: resendResult.code || "RESEND_FAILED",
          error:
            resendResult.error ||
            "Não foi possível reenviar o código de verificação para este e-mail.",
        },
        { status: 400 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        code: "OTP_RESENT",
        data: {
          email,
          expiresInSeconds: resendResult.expiresInSeconds,
          resendCooldownSeconds: resendResult.resendCooldownSeconds,
        },
        message:
          "Se o e-mail estiver pendente de verificação, enviamos um novo código de 6 dígitos.",
      },
      { status: 200 }
    );
  } catch (err: unknown) {
    return createSafeErrorResponse(err, {
      publicError: "Falha interna ao processar reenvio do código.",
      code: "INTERNAL_ERROR",
      logPrefix: "[POST /api/auth/resend-verification]",
    });
  }
}

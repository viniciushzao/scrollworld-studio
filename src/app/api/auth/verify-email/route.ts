/**
 * POST /api/auth/verify-email
 *
 * Validates the 6-digit OTP verification code, transitions user status from
 * 'PENDENTE' to 'ATIVO', grants the US$ 2.00 welcome bonus idempotently,
 * and updates the JWT session cookie (`authjs.session-token`) with `status: 'ATIVO'`.
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { EmailVerificationService } from "@/services/email/verification.service";
import { UserRepository } from "@/lib/db/user-repository";
import { createAuthToken } from "@/lib/security/auth";
import {
  getClientIp,
  checkRateLimitAsync,
  createRateLimitHeaders,
} from "@/lib/security/rate-limit";

const VerifyEmailRequestSchema = z
  .object({
    email: z
      .string({ required_error: "O endereço de e-mail é obrigatório." })
      .trim()
      .toLowerCase()
      .email("Formato de e-mail inválido.")
      .max(255),
    codigo: z.string().trim().optional(),
    code: z.string().trim().optional(),
  })
  .refine(
    (data) => {
      const candidate = data.codigo ?? data.code ?? "";
      return /^\d{6}$/.test(candidate);
    },
    {
      message: "O código de verificação deve conter exatamente 6 dígitos numéricos.",
      path: ["codigo"],
    }
  );

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const clientIp = getClientIp(request);
    const ipCheck = await checkRateLimitAsync(clientIp, {
      maxRequests: 30,
      windowSeconds: 60,
      prefix: "rl:verify_email_ip",
    });

    if (!ipCheck.success) {
      const retrySeconds = ipCheck.retryAfterSeconds || 60;
      return NextResponse.json(
        {
          success: false,
          code: "RATE_LIMITED_IP",
          error: `Muitas tentativas de validação a partir deste IP. Aguarde ${retrySeconds} segundos.`,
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

    const parsed = VerifyEmailRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      const firstIssue =
        parsed.error.issues[0]?.message || "Dados de verificação inválidos.";
      return NextResponse.json(
        {
          success: false,
          code: "CODE_INVALID",
          error: firstIssue,
          message: firstIssue,
        },
        { status: 400 }
      );
    }

    const email = parsed.data.email;
    const code = (parsed.data.codigo ?? parsed.data.code ?? "").trim();

    const verificationResult = await EmailVerificationService.verifyOtpCode({
      email,
      code,
    });

    if (!verificationResult.success) {
      return NextResponse.json(
        {
          success: false,
          code: verificationResult.code,
          error: verificationResult.message,
          message: verificationResult.message,
          ...(verificationResult.remainingAttempts !== undefined
            ? { remainingAttempts: verificationResult.remainingAttempts }
            : {}),
          data: {
            ...(verificationResult.status ? { status: verificationResult.status } : {}),
            ...(verificationResult.remainingAttempts !== undefined
              ? { remainingAttempts: verificationResult.remainingAttempts }
              : {}),
          },
        },
        { status: verificationResult.httpStatus }
      );
    }

    const user = await UserRepository.findByEmail(email);
    const verifiedAtIso = (verificationResult.verifiedAt || new Date()).toISOString();
    const creditsGranted = verificationResult.creditsGranted ?? 2.0;

    const response = NextResponse.json(
      {
        success: true,
        code: "VERIFIED",
        data: {
          status: "ATIVO" as const,
          verifiedAt: verifiedAtIso,
          creditsGranted,
        },
        message: "Email verificado com sucesso! Sua conta está ativa.",
      },
      { status: 200 }
    );

    // Refresh session cookie with updated `status: 'ATIVO'`
    if (user) {
      const token = await createAuthToken({
        id: user.id,
        email: user.email || email,
        name: user.name,
        role: user.role,
        status: "ATIVO",
      });

      const isProduction = process.env.NODE_ENV === "production";
      const cookieMaxAge = 30 * 24 * 60 * 60;

      response.cookies.set({
        name: "authjs.session-token",
        value: token,
        httpOnly: true,
        secure: isProduction,
        sameSite: "lax",
        path: "/",
        maxAge: cookieMaxAge,
      });

      if (isProduction) {
        response.cookies.set({
          name: "__Secure-authjs.session-token",
          value: token,
          httpOnly: true,
          secure: true,
          sameSite: "lax",
          path: "/",
          maxAge: cookieMaxAge,
        });
      }
    }

    return response;
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Erro interno ao verificar código OTP.";
    return NextResponse.json(
      {
        success: false,
        code: "INTERNAL_ERROR",
        error: "Falha interna ao validar código de verificação.",
        message,
      },
      { status: 500 }
    );
  }
}

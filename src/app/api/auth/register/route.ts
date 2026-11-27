import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  createAuthToken,
  sanitizeCallbackUrl,
  UserRole,
} from "@/lib/security/auth";
import {
  checkRateLimitAsync,
  getClientIp,
  createRateLimitHeaders,
  RateLimitPresets,
} from "@/lib/security/rate-limit";
import { UserRepository } from "@/lib/db/user-repository";
import { AccountRepository } from "@/lib/db/account-repository";
import { CreditRepository } from "@/lib/db/credit-repository";
import { hashPassword } from "@/lib/security/password";
import { sanitizeUserName } from "@/lib/security/sanitize";
import {
  canonicalizeEmail,
  checkPasswordHygieneForRegistration,
  isDisposableEmailDomain,
} from "@/lib/security/email-hygiene";
import { createSafeErrorResponse } from "@/lib/security/error-sanitizer";
import { EmailVerificationService } from "@/services/email/verification.service";
import { AccountStatus } from "@/types/email-verification.types";

const RawRegisterPayloadSchema = z
  .object({
    name: z.string().optional(),
    nome: z.string().optional(),
    email: z
      .string({ required_error: "E-mail é obrigatório" })
      .trim()
      .toLowerCase()
      .email("E-mail com formato inválido")
      .max(255, "E-mail não pode exceder 255 caracteres"),
    password: z.string().optional(),
    senha: z.string().optional(),
    confirmPassword: z.string().optional(),
    termsAccepted: z.boolean().optional(),
    callbackUrl: z.string().optional().nullable(),
  })
  .superRefine((raw, ctx) => {
    const rawName = raw.name ?? raw.nome;
    if (typeof rawName !== "string") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Nome completo é obrigatório",
        path: ["name"],
      });
    } else {
      const sanitized = sanitizeUserName(rawName);
      if (sanitized.length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Nome deve ter pelo menos 2 caracteres",
          path: ["name"],
        });
      } else if (sanitized.length > 100) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Nome não pode exceder 100 caracteres",
          path: ["name"],
        });
      }
    }

    const rawPassword = raw.password ?? raw.senha;
    if (typeof rawPassword !== "string") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Senha é obrigatória",
        path: ["password"],
      });
    } else {
      if (rawPassword.length < 8) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "A senha deve ter pelo menos 8 caracteres",
          path: ["password"],
        });
      }
      if (rawPassword.length > 100) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "A senha não pode exceder 100 caracteres",
          path: ["password"],
        });
      }
      if (!/[a-zA-Z]/.test(rawPassword)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "A senha deve conter pelo menos uma letra",
          path: ["password"],
        });
      }
      if (!/[0-9]/.test(rawPassword)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "A senha deve conter pelo menos um número",
          path: ["password"],
        });
      }
    }

    // If canonical `password` is used (or `confirmPassword` is provided), validate match
    const isSimplifiedPayload =
      raw.nome !== undefined &&
      raw.senha !== undefined &&
      raw.confirmPassword === undefined;

    if (!isSimplifiedPayload) {
      if (typeof raw.confirmPassword !== "string") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Confirmação de senha é obrigatória",
          path: ["confirmPassword"],
        });
      } else if (rawPassword !== raw.confirmPassword) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "As senhas não coincidem",
          path: ["confirmPassword"],
        });
      }

      if (raw.termsAccepted !== true) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "Você deve aceitar os Termos de Uso e Política de Privacidade",
          path: ["termsAccepted"],
        });
      }
    } else if (raw.termsAccepted === false) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "Você deve aceitar os Termos de Uso e Política de Privacidade",
        path: ["termsAccepted"],
      });
    }
  });

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const clientIp = getClientIp(request);

    // 1. Two-tier Rate Limiting Protection - Tier 1: IP flood defense (Max 15 registrations per 10m)
    const ipCheck = await checkRateLimitAsync(
      clientIp,
      RateLimitPresets.AUTH_REGISTER_IP
    );

    if (!ipCheck.success) {
      const retrySeconds = ipCheck.retryAfterSeconds || 600;
      return NextResponse.json(
        {
          success: false,
          error: `Muitas tentativas de cadastro a partir deste IP. Aguarde ${retrySeconds} segundos antes de tentar novamente.`,
          code: "RATE_LIMITED_IP",
        },
        {
          status: 429,
          headers: createRateLimitHeaders(ipCheck),
        }
      );
    }

    // 2. Parse request JSON body safely
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        {
          success: false,
          error: "JSON inválido na requisição",
          code: "INVALID_BODY",
        },
        { status: 400 }
      );
    }

    // 3. Strict Input Validation with Zod
    const parseResult = RawRegisterPayloadSchema.safeParse(body);
    if (!parseResult.success) {
      const firstError =
        parseResult.error.issues[0]?.message || "Dados de cadastro inválidos";
      return NextResponse.json(
        {
          success: false,
          error: firstError,
          code: "VALIDATION_ERROR",
          errors: parseResult.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const rawData = parseResult.data;
    const sanitizedName = sanitizeUserName(rawData.name ?? rawData.nome ?? "");
    const rawPassword = rawData.password ?? rawData.senha ?? "";
    const normalizedEmail = rawData.email.toLowerCase().trim();
    const canonicalEmail = canonicalizeEmail(normalizedEmail);

    // 3.1 Block known disposable / temporary email domains (V3.3)
    if (isDisposableEmailDomain(normalizedEmail)) {
      return NextResponse.json(
        {
          success: false,
          error: "Domínio de e-mail temporário ou descartável não é permitido.",
          code: "DISPOSABLE_EMAIL_BLOCKED",
        },
        { status: 422 }
      );
    }

    // 3.2 Reject compromised or weak sequential passwords (V5.1)
    const passwordHygiene = checkPasswordHygieneForRegistration(
      rawPassword,
      normalizedEmail
    );
    if (passwordHygiene.weak) {
      return NextResponse.json(
        {
          success: false,
          error:
            passwordHygiene.message ||
            "Esta senha é muito fraca ou consta em listas públicas de vazamentos.",
          code: "COMPROMISED_PASSWORD",
        },
        { status: 422 }
      );
    }

    // 4. Two-tier Rate Limiting Protection - Tier 2: Specific Account/Email target defense (Max 5 attempts per 10m)
    const accountRateLimitKey = canonicalEmail;
    const accountCheck = await checkRateLimitAsync(
      accountRateLimitKey,
      RateLimitPresets.AUTH_REGISTER_ACCOUNT
    );

    if (!accountCheck.success) {
      const retrySeconds = accountCheck.retryAfterSeconds || 600;
      return NextResponse.json(
        {
          success: false,
          error: `Muitas tentativas de cadastro para este e-mail. Aguarde ${retrySeconds} segundos antes de tentar novamente.`,
          code: "RATE_LIMITED_ACCOUNT",
        },
        {
          status: 429,
          headers: createRateLimitHeaders(accountCheck),
        }
      );
    }

    // 5. Duplicate & Canonical Email Collision Detection (V3.2)
    const existingCredentials =
      (await AccountRepository.getCredentials(normalizedEmail)) ||
      (canonicalEmail !== normalizedEmail
        ? await AccountRepository.getCredentials(canonicalEmail)
        : null);
    const hasCanonicalUserCollision = await UserRepository.hasCanonicalEmailConflict(
      canonicalEmail
    );
    if (existingCredentials || hasCanonicalUserCollision) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Este e-mail já possui uma conta ativa. Faça login para acessar o Studio.",
          code: "EMAIL_ALREADY_EXISTS",
        },
        { status: 409 }
      );
    }

    // 6. Cryptographic Password Hashing (scrypt with cryptographically random salt)
    const passwordHash = await hashPassword(rawPassword);

    // 7. Role resolution with ADMIN_EMAILS whitelist check
    const adminEmails = (process.env.ADMIN_EMAILS || "")
      .toLowerCase()
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const existingUser = await UserRepository.findByEmail(normalizedEmail);
    const role: UserRole =
      existingUser?.role ||
      (adminEmails.includes(normalizedEmail) ? "ADMIN" : "CREATOR");

    const initialStatus: AccountStatus = "PENDENTE";

    // 8. Persist User in DB with status = 'PENDENTE' and emailVerifiedAt = null
    const user = await UserRepository.upsertUser({
      id: existingUser?.id,
      email: normalizedEmail,
      name: sanitizedName,
      role,
      status: initialStatus,
      emailVerifiedAt: null,
    });

    // 9. Persist Credentials Account in DB
    await AccountRepository.saveCredentials(
      user.id,
      normalizedEmail,
      passwordHash
    );

    // 10. Initialize Pending Balance strictly at US$ 0.00 (`initialBalance: 0`)
    const initialBalance = await CreditRepository.initializePendingBalance(
      user.id
    );

    // 11. Issue 6-digit CSPRNG OTP and dispatch transactional email via Brevo
    const otpDispatch = await EmailVerificationService.issueOtpForUser({
      userId: user.id,
      email: normalizedEmail,
      name: sanitizedName,
    });

    // 12. Generate signed JWT session token with status: 'PENDENTE'
    const targetUser = {
      id: user.id,
      email: user.email || normalizedEmail,
      name: user.name || sanitizedName,
      role: user.role,
      status: initialStatus,
    };

    const token = await createAuthToken(targetUser);
    const safeCallbackUrl = sanitizeCallbackUrl(
      rawData.callbackUrl,
      "/verify-email"
    );

    const response = NextResponse.json(
      {
        success: true,
        user: targetUser,
        initialBalance,
        requiresEmailVerification: true,
        callbackUrl: safeCallbackUrl,
        data: {
          userId: user.id,
          email: normalizedEmail,
          status: initialStatus,
          expiresInSeconds: otpDispatch.expiresInSeconds,
          resendCooldownSeconds: otpDispatch.resendCooldownSeconds,
        },
        message:
          "Cadastro iniciado. Enviamos um código de 6 dígitos para o seu email.",
      },
      { status: 201 }
    );

    // 13. Issue Auth.js compatible session cookies
    const isProduction = process.env.NODE_ENV === "production";
    const cookieMaxAge = 30 * 24 * 60 * 60; // 30 days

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

    return response;
  } catch (err: unknown) {
    const errRecord = err as { code?: string; message?: string };
    if (
      errRecord?.code === "P2002" ||
      errRecord?.message?.includes("Unique constraint") ||
      errRecord?.message?.includes("already exists")
    ) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Este e-mail já possui uma conta ativa. Faça login para acessar o Studio.",
          code: "EMAIL_ALREADY_EXISTS",
        },
        { status: 409 }
      );
    }

    return createSafeErrorResponse(err, {
      publicError: "Falha interna ao processar cadastro.",
      logPrefix: "[POST /api/auth/register]",
    });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  createAuthToken,
  sanitizeCallbackUrl,
  UserRole,
} from "@/lib/security/auth";
import {
  checkRateLimit,
  checkRateLimitAsync,
  getClientIdentifier,
  createRateLimitHeaders,
  RateLimitPresets,
} from "@/lib/security/rate-limit";
import { UserRepository } from "@/lib/db/user-repository";
import { AccountRepository } from "@/lib/db/account-repository";
import { verifyPassword } from "@/lib/security/password";

const DUMMY_SCRYPT_HASH = "00000000000000000000000000000000:" + "0".repeat(128);

const LoginRequestSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("credentials"),
    email: z.string().trim().email("E-mail com formato inválido").max(255),
    password: z.string().min(4, "Senha deve ter pelo menos 4 caracteres").max(100),
    callbackUrl: z.string().optional().nullable(),
  }),
  z.object({
    mode: z.literal("magic-link"),
    email: z.string().trim().email("E-mail com formato inválido").max(255),
    callbackUrl: z.string().optional().nullable(),
  }),
  z.object({
    mode: z.literal("social"),
    provider: z.enum(["google", "github"]),
    callbackUrl: z.string().optional().nullable(),
  }),
  z.object({
    mode: z.literal("demo"),
    role: z.enum(["CREATOR", "ADMIN"]).optional(),
    callbackUrl: z.string().optional().nullable(),
  }),
]);

export async function POST(request: NextRequest) {
  try {
    const clientIp = getClientIdentifier(request);
    let body: any;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "JSON inválido na requisição", code: "INVALID_BODY" },
        { status: 400 }
      );
    }

    // Explicit and strict defense: block all demo access attempts immediately
    if (body && body.mode === "demo") {
      return NextResponse.json(
        {
          success: false,
          error: "O modo de demonstração foi estritamente desativado por questões de segurança. Utilize suas credenciais reais ou autenticação Google/GitHub.",
          code: "DEMO_MODE_DISABLED",
        },
        { status: 403 }
      );
    }

    // Explicit defense: block unauthenticated magic link access
    if (body && body.mode === "magic-link") {
      return NextResponse.json(
        {
          success: false,
          error: "O login por magic link foi desativado. Utilize sua senha ou autenticação Google/GitHub.",
          code: "MAGIC_LINK_DISABLED",
        },
        { status: 400 }
      );
    }

    const parseResult = LoginRequestSchema.safeParse(body);
    if (!parseResult.success) {
      const firstError = parseResult.error.issues[0]?.message || "Dados de login inválidos";
      return NextResponse.json(
        { success: false, error: firstError, code: "VALIDATION_ERROR" },
        { status: 400 }
      );
    }

    const data = parseResult.data;

    // Reject demo mode if reached parseResult
    if (data.mode === "demo") {
      return NextResponse.json(
        {
          success: false,
          error: "O modo de demonstração foi estritamente desativado.",
          code: "DEMO_MODE_DISABLED",
        },
        { status: 403 }
      );
    }

    // Reject magic link mode if reached parseResult
    if (data.mode === "magic-link") {
      return NextResponse.json(
        {
          success: false,
          error: "O login por magic link foi desativado. Utilize sua senha ou autenticação Google/GitHub.",
          code: "MAGIC_LINK_DISABLED",
        },
        { status: 400 }
      );
    }

    // Direct social login must use secure OAuth redirect flow
    if (data.mode === "social") {
      return NextResponse.json(
        {
          success: false,
          error: `A autenticação com ${data.provider} requer o fluxo OAuth 2.0 seguro. Acesse /api/auth/oauth/${data.provider}.`,
          code: "OAUTH_REDIRECT_REQUIRED",
          oauthUrl: `/api/auth/oauth/${data.provider}?callbackUrl=${encodeURIComponent(data.callbackUrl || "/studio")}`,
        },
        { status: 400 }
      );
    }

    // Only credentials mode is valid beyond this point
    if (data.mode !== "credentials") {
      return NextResponse.json(
        { success: false, error: "Modo de login inválido", code: "INVALID_MODE" },
        { status: 400 }
      );
    }

    // Two-tier Rate Limiting Protection:
    // 1. IP-level flood protection (Max 30 attempts per minute from an IP)
    const ipCheck = await checkRateLimitAsync(clientIp, {
      maxRequests: 30,
      windowSeconds: 60,
      prefix: "rl:auth_login_ip",
    });

    if (!ipCheck.success) {
      const retrySeconds = ipCheck.retryAfterSeconds || 60;
      return NextResponse.json(
        {
          success: false,
          error: `Muitas tentativas a partir deste IP. Aguarde ${retrySeconds} segundos antes de tentar novamente.`,
          code: "RATE_LIMITED_IP",
        },
        {
          status: 429,
          headers: createRateLimitHeaders(ipCheck),
        }
      );
    }

    // 2. Account-level brute force protection: independent of IP rotation (Max 10 attempts per minute per email)
    const accountIdentifier = data.email.toLowerCase().trim();
    const rateCheck = await checkRateLimitAsync(accountIdentifier, RateLimitPresets.AUTH_LOGIN);

    if (!rateCheck.success) {
      const retrySeconds = rateCheck.retryAfterSeconds || 60;
      return NextResponse.json(
        {
          success: false,
          error: `Muitas tentativas de login. Aguarde ${retrySeconds} segundos antes de tentar novamente.`,
          code: "RATE_LIMITED",
        },
        {
          status: 429,
          headers: createRateLimitHeaders(rateCheck),
        }
      );
    }

    const email = data.email.toLowerCase().trim();
    const existingUser = await UserRepository.findByEmail(email);
    const storedAccount = await AccountRepository.getCredentials(email);

    if (!existingUser || !storedAccount?.access_token) {
      // Execute dummy scrypt verification to prevent timing attacks / user enumeration
      await verifyPassword(data.password, DUMMY_SCRYPT_HASH);
      return NextResponse.json(
        {
          success: false,
          error: "Credenciais inválidas. Verifique seu e-mail e senha.",
          code: "INVALID_CREDENTIALS",
        },
        { status: 401 }
      );
    }

    // Validate password against cryptographic scrypt salt/hash
    const isValid = await verifyPassword(data.password, storedAccount.access_token);
    if (!isValid) {
      return NextResponse.json(
        {
          success: false,
          error: "Credenciais inválidas. Verifique seu e-mail e senha.",
          code: "INVALID_CREDENTIALS",
        },
        { status: 401 }
      );
    }

    if (existingUser.status === "BLOQUEADO") {
      return NextResponse.json(
        {
          success: false,
          error: "Sua conta foi bloqueada devido a falha permanente de verificação ou denúncia de spam.",
          code: "ACCOUNT_BLOCKED",
        },
        { status: 403 }
      );
    }

    const name = existingUser.name || email.split("@")[0];
    const userStatus: "PENDENTE" | "ATIVO" | "BLOQUEADO" =
      existingUser.status || "ATIVO";
    const targetUser: {
      id: string;
      email: string;
      name: string;
      role: UserRole;
      status: "PENDENTE" | "ATIVO" | "BLOQUEADO";
    } = {
      id: existingUser.id || storedAccount.userId,
      email,
      name,
      role: existingUser.role || "CREATOR",
      status: userStatus,
    };

    // Generate signed JWT session token
    const token = await createAuthToken(targetUser);
    const defaultRedirect =
      userStatus === "PENDENTE"
        ? `/verify-email?email=${encodeURIComponent(email)}`
        : "/studio";
    const safeCallbackUrl =
      userStatus === "PENDENTE"
        ? defaultRedirect
        : sanitizeCallbackUrl(data.callbackUrl, "/studio");

    const response = NextResponse.json({
      success: true,
      user: targetUser,
      callbackUrl: safeCallbackUrl,
    });

    // Set standard session cookies compatible with Auth.js and verifyAuthToken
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
  } catch (err: any) {
    console.error("[API POST /api/auth/login] Error:", err?.message || err);
    return NextResponse.json(
      {
        success: false,
        error: "Falha interna ao processar autenticação.",
        message: "Ocorreu um erro interno ao processar sua solicitação de login.",
      },
      { status: 500 }
    );
  }
}

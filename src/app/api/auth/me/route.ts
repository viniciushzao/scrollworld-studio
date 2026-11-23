import { NextRequest, NextResponse } from "next/server";
import {
  extractTokenFromRequest,
  verifyAuthToken,
  createAuthToken,
  isGuest,
} from "@/lib/security/auth";
import { UserRepository } from "@/lib/db/user-repository";
import { eraseUserAccount } from "@/lib/services/user-gdpr.service";

export const dynamic = "force-dynamic";

const NO_CACHE_HEADERS = {
  "Cache-Control": "private, no-cache, no-store, max-age=0, must-revalidate",
  Pragma: "no-cache",
  Expires: "0",
};

export async function GET(request: NextRequest) {
  try {
    const token = extractTokenFromRequest(request.headers, request.cookies);

    if (!token) {
      return NextResponse.json(
        {
          authenticated: false,
          user: null,
        },
        { headers: NO_CACHE_HEADERS }
      );
    }

    const authUser = await verifyAuthToken(token);

    if (!authUser || isGuest(authUser)) {
      return NextResponse.json(
        {
          authenticated: false,
          user: null,
        },
        { headers: NO_CACHE_HEADERS }
      );
    }

    // Attempt to enrich with fresh database profile if available
    const dbUser = (await UserRepository.findById(authUser.id)) ||
      (authUser.email ? await UserRepository.findByEmail(authUser.email) : null);

    const effectiveRole = dbUser?.role || authUser.role;

    const response = NextResponse.json(
      {
        authenticated: true,
        user: {
          id: authUser.id,
          name: dbUser?.name || authUser.name || "Creator",
          email: dbUser?.email || authUser.email,
          role: effectiveRole,
          image: dbUser?.image || null,
        },
      },
      { headers: NO_CACHE_HEADERS }
    );

    // If role has changed in database (e.g. Stripe checkout upgrade to PRO), refresh session token cookie immediately
    if (dbUser && dbUser.role !== authUser.role) {
      const updatedToken = await createAuthToken({
        id: dbUser.id,
        email: dbUser.email,
        name: dbUser.name,
        role: dbUser.role,
      });

      const isProduction = process.env.NODE_ENV === "production";
      response.cookies.set({
        name: "authjs.session-token",
        value: updatedToken,
        httpOnly: true,
        secure: isProduction,
        sameSite: "lax",
        path: "/",
        maxAge: 30 * 24 * 60 * 60,
      });
    }

    return response;
  } catch {
    return NextResponse.json(
      {
        authenticated: false,
        user: null,
      },
      { status: 200, headers: NO_CACHE_HEADERS }
    );
  }
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  try {
    const token = extractTokenFromRequest(request.headers, request.cookies);
    if (!token) {
      return NextResponse.json(
        { success: false, error: "Acesso não autenticado." },
        { status: 401 }
      );
    }

    const authUser = await verifyAuthToken(token);
    if (!authUser || isGuest(authUser)) {
      return NextResponse.json(
        { success: false, error: "Acesso não autorizado para exclusão." },
        { status: 401 }
      );
    }

    let body: { password?: string; confirm?: boolean } = {};
    try {
      body = await request.json();
    } catch {}

    const result = await eraseUserAccount(authUser.id, {
      password: body.password,
    });

    const response = NextResponse.json({
      success: true,
      message: "Conta e dados excluídos com sucesso em conformidade com GDPR/LGPD.",
      data: result,
    });

    response.cookies.delete("authjs.session-token");
    response.cookies.delete("__Secure-authjs.session-token");
    response.cookies.delete("next-auth.session-token");

    return response;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    const isClientAuthError =
      message.includes("Senha") || message.includes("Usuário não encontrado");
    return NextResponse.json(
      {
        success: false,
        error: isClientAuthError ? message : "Falha ao processar exclusão da conta.",
      },
      { status: isClientAuthError ? 400 : 500 }
    );
  }
}

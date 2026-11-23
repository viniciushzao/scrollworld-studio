/**
 * GET /api/internal/email-health
 *
 * Returns consolidated transactional email deliverability metrics:
 * - Sent in last 24h
 * - Delivered, opened, soft_bounce, hard_bounce, and spam counts
 * - Delivery rate %, bounce rate %, conversion rate %, and high-bounce alert (> 2%)
 * - Average account activation time in seconds
 */

import { NextRequest, NextResponse } from "next/server";
import { EmailVerificationService } from "@/services/email/verification.service";
import { authenticateUserFromRequest } from "@/lib/security/auth";

function extractInternalSecret(request: NextRequest): string | null {
  const queryToken = request.nextUrl.searchParams.get("token");
  if (queryToken && queryToken.trim().length > 0) {
    return queryToken.trim();
  }

  const authHeader = request.headers.get("authorization");
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    return authHeader.substring(7).trim();
  }

  const secretHeaders = [
    "x-internal-secret",
    "x-brevo-webhook-secret",
    "x-sib-webhook-secret",
  ];
  for (const name of secretHeaders) {
    const val = request.headers.get(name);
    if (val && val.trim().length > 0) {
      return val.trim();
    }
  }

  return null;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const providedToken = extractInternalSecret(request);
    const hasValidSecret =
      providedToken !== null &&
      EmailVerificationService.verifyWebhookToken(providedToken);

    if (!hasValidSecret) {
      const authUser = await authenticateUserFromRequest(
        request.headers,
        request.cookies
      );
      const isAdmin = authUser !== null && authUser.role === "ADMIN";

      if (!isAdmin) {
        return NextResponse.json(
          {
            success: false,
            code: "UNAUTHORIZED",
            error: "Acesso não autorizado às métricas de saúde de e-mail.",
          },
          { status: 401 }
        );
      }
    }

    const metrics = await EmailVerificationService.getEmailHealthMetrics();

    return NextResponse.json(
      {
        success: true,
        metrics,
        data: metrics,
        timestamp: new Date().toISOString(),
      },
      { status: 200 }
    );
  } catch (err: unknown) {
    const message =
      err instanceof Error
        ? err.message
        : "Falha ao calcular métricas de entregabilidade.";
    return NextResponse.json(
      {
        success: false,
        code: "INTERNAL_ERROR",
        error: "Erro interno ao consultar saúde de e-mail.",
        message,
      },
      { status: 500 }
    );
  }
}

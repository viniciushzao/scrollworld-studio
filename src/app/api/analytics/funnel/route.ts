/**
 * Product Analytics Funnel Aggregation Endpoint
 * Endpoint: GET /api/analytics/funnel
 *
 * Provides consolidated metrics on:
 * 1. Wizard Completion Rate (%) and Drop-Off Rate (%)
 * 2. Step-by-Step Funnel Metrics (Step 1 -> 2 -> 3 -> 4)
 * 3. Time To First Render (TTFR) latency statistics (Average, Median, p95 in seconds)
 * 4. Pricing & Checkout Conversion Performance
 */

import { NextRequest, NextResponse } from "next/server";
import { AnalyticsRepository } from "@/lib/db/repository";
import { calculateFunnelMetrics } from "@/lib/analytics/funnel-calculator";
import { getAuthenticatedUser } from "@/lib/security/auth";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
};

export async function GET(request: NextRequest) {
  try {
    const authUser = getAuthenticatedUser(request.headers);
    if (!authUser || authUser.role === "GUEST") {
      return NextResponse.json(
        {
          success: false,
          error: "Unauthorized",
          code: "AUTH_REQUIRED",
          message: "Autenticação necessária para consultar métricas do funil.",
        },
        { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    if (authUser.role !== "ADMIN") {
      return NextResponse.json(
        {
          success: false,
          error: "Forbidden",
          code: "ADMIN_REQUIRED",
          message: "Acesso restrito a administradores do sistema.",
        },
        { status: 403, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const { searchParams } = new URL(request.url);
    const projectId = searchParams.get("projectId") || undefined;
    const period = searchParams.get("period") || "all";
    const parsedLimit = parseInt(searchParams.get("limit") || "2000", 10);
    const limit = Number.isFinite(parsedLimit)
      ? Math.min(Math.max(parsedLimit, 10), 10000)
      : 2000;

    // Retrieve events from database or resilient in-memory store
    const rawEvents = await AnalyticsRepository.getEvents({
      projectId,
      limit,
    });

    const report = calculateFunnelMetrics(rawEvents, period);

    return NextResponse.json(
      {
        success: true,
        data: report,
      },
      {
        status: 200,
        headers: PRIVATE_NO_STORE_HEADERS,
      }
    );
  } catch (error: any) {
    console.error("[Analytics Funnel Query Error]:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Falha ao calcular métricas de funil analítico.",
        code: "FUNNEL_CALCULATION_ERROR",
      },
      { status: 500 }
    );
  }
}

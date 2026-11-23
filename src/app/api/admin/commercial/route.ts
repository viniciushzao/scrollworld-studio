/**
 * Admin Commercial Dashboard Aggregation Endpoint
 * Endpoint: /api/admin/commercial
 * 
 * RBAC Protected (ADMIN role strictly required).
 * Consolidates dashboard data:
 * 1. The 7 approved commercial metrics (TTV, Free-to-Paid, Win Rate, New MRR, ACV, CAC, LTV/CAC)
 * 2. Real-time Agent Heartbeat status (online/offline indicator, last ping, monthly spend)
 * 3. Pending approvals list requiring administrator intervention
 * 4. Recent agent execution logs with token cost attribution
 * 
 * Strictly prohibits and excludes the 8 prohibited vanity metrics.
 */

import { NextRequest, NextResponse } from "next/server";
import { CommercialRepository } from "@/lib/db/commercial-repository";
import { CommercialMetricsService } from "@/services/commercial/metrics-service";
import { authenticateUserFromRequest } from "@/lib/security/auth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const authUser = await authenticateUserFromRequest(request.headers, (request as any).cookies);

  if (!authUser || authUser.role === "GUEST") {
    return NextResponse.json(
      {
        success: false,
        error: "Unauthorized",
        code: "AUTH_REQUIRED",
        message: "Authentication required to access commercial metrics.",
      },
      { status: 401 }
    );
  }

  if (authUser.role !== "ADMIN") {
    return NextResponse.json(
      {
        success: false,
        error: "Forbidden",
        code: "ADMIN_REQUIRED",
        message: "Access restricted to administrators.",
      },
      { status: 403 }
    );
  }

  try {
    // 1. Fetch or refresh 7 approved commercial metrics
    const existingSnapshot = await CommercialRepository.getLatestSnapshot();
    const snapshot = existingSnapshot || (await CommercialMetricsService.refreshSnapshotFromDatabase());

    // Strict validation: Ensure zero prohibited metrics
    CommercialMetricsService.assertNoProhibitedKeys(snapshot as Record<string, any>);

    // 2. Fetch Heartbeat & Online Status
    const heartbeat = await CommercialRepository.getLatestHeartbeat();
    const isOnline = CommercialRepository.isHeartbeatOnline(heartbeat);
    const monthlySpendUsd = await CommercialRepository.getMonthlySpendUsd();

    // 3. Fetch Pending Approvals
    const pendingApprovals = await CommercialRepository.getPendingApprovals();

    // 4. Fetch Recent Agent Execution Logs
    const recentLogs = await CommercialRepository.listRecentLogs(50);

    return NextResponse.json({
      success: true,
      data: {
        metrics: {
          ttvMinutes: snapshot.ttvMinutes,
          freeToPaidRate: snapshot.freeToPaidRate,
          winRate: snapshot.winRate,
          newMrrUsd: snapshot.newMrrUsd,
          acvUsd: snapshot.acvUsd,
          cacUsd: snapshot.cacUsd,
          ltvCacRatio: snapshot.ltvCacRatio,
          fixedToolsCostUsd: snapshot.fixedToolsCostUsd,
          updatedAt: snapshot.updatedAt || new Date(),
        },
        heartbeat: {
          isOnline,
          machineName: heartbeat ? heartbeat.machineName : null,
          lastPingAt: heartbeat ? heartbeat.lastPingAt : null,
          monthlySpendUsd,
        },
        pendingApprovals,
        logs: recentLogs,
      },
    });
  } catch (error: any) {
    console.error("[Commercial Dashboard API Error]:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Internal Server Error",
        message: "Failed to assemble commercial dashboard telemetry.",
      },
      { status: 500 }
    );
  }
}

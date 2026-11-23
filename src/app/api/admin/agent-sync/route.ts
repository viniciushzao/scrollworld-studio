/**
 * Agent Synchronization & Daemon Ping Endpoint
 * Endpoint: /api/admin/agent-sync
 * 
 * Authenticates autonomous agents via the secure header 'x-agent-secret'.
 * Records agent heartbeats, synchronizes agent execution logs and approvals,
 * and returns pending product events and administrator decisions.
 */

import * as crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { CommercialRepository } from "@/lib/db/commercial-repository";

export const dynamic = "force-dynamic";

function verifyAgentSecret(request: NextRequest): boolean {
  const secretHeader = request.headers.get("x-agent-secret");
  const configuredSecret = process.env.AGENT_SECRET_KEY;
  if (!configuredSecret || !secretHeader) return false;
  try {
    const a = Buffer.from(secretHeader, "utf-8");
    const b = Buffer.from(configuredSecret, "utf-8");
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export async function GET(request: NextRequest) {
  if (!verifyAgentSecret(request)) {
    return NextResponse.json(
      {
        success: false,
        error: "Unauthorized",
        code: "INVALID_AGENT_SECRET",
        message: "Missing or invalid 'x-agent-secret' header.",
      },
      { status: 401 }
    );
  }

  const { searchParams } = new URL(request.url);
  const machineName = searchParams.get("machineName") || "agent-worker";
  const ipHash = searchParams.get("ipHash") || "local";

  const heartbeat = await CommercialRepository.recordHeartbeat({
    machineName,
    ipHash,
  });

  const pendingEvents = await CommercialRepository.getUnprocessedEvents(100);
  const pendingApprovals = await CommercialRepository.getPendingApprovals();
  const decisions = await CommercialRepository.getDecisions(100);

  const currentMonthlySpendUsd = await CommercialRepository.getMonthlySpendUsd();

  return NextResponse.json({
    success: true,
    data: {
      heartbeat,
      currentMonthlySpendUsd,
      pendingEvents,
      pendingApprovals,
      decisions,
      adminDecisions: decisions,
    },
  });
}

export async function POST(request: NextRequest) {
  if (!verifyAgentSecret(request)) {
    return NextResponse.json(
      {
        success: false,
        error: "Unauthorized",
        code: "INVALID_AGENT_SECRET",
        message: "Missing or invalid 'x-agent-secret' header.",
      },
      { status: 401 }
    );
  }

  try {
    let body: any = {};
    try {
      body = await request.json();
    } catch {
      body = {};
    }

    const machineName = typeof body.machineName === "string" ? body.machineName : "agent-worker";
    const ipHash = typeof body.ipHash === "string" ? body.ipHash : "local";
    const monthlySpendUsd =
      typeof body.monthlySpendUsd === "number" ? body.monthlySpendUsd : undefined;

    // 1. Record Heartbeat Ping
    const heartbeat = await CommercialRepository.recordHeartbeat({
      machineName,
      ipHash,
      monthlySpendUsd,
    });

    // 2. Mark processed events
    let processedCount = 0;
    if (Array.isArray(body.processedEventIds) && body.processedEventIds.length > 0) {
      processedCount = await CommercialRepository.markEventsProcessed(body.processedEventIds);
    }

    // 3. Record Agent Logs
    const recordedLogs = [];
    if (Array.isArray(body.logs)) {
      for (const log of body.logs) {
        if (log && typeof log === "object" && log.interactionId && log.agentName) {
          const createdLog = await CommercialRepository.createAgentLog({
            interactionId: log.interactionId,
            previousInteractionId: log.previousInteractionId,
            agentName: log.agentName,
            thinkingLevel: log.thinkingLevel,
            eventTrigger: log.eventTrigger || "manual",
            actionSummary: log.actionSummary || "",
            outputPayloadJson: log.outputPayloadJson,
            tokensInput: log.tokensInput,
            tokensOutput: log.tokensOutput,
            costUsd: log.costUsd,
            status: log.status,
          });
          recordedLogs.push(createdLog);
        }
      }
    }

    // 4. Record Agent Approvals
    const recordedApprovals = [];
    if (Array.isArray(body.approvals)) {
      for (const approval of body.approvals) {
        if (approval && typeof approval === "object" && approval.agentName && approval.actionType) {
          const createdApproval = await CommercialRepository.createApproval({
            agentName: approval.agentName,
            actionType: approval.actionType,
            title: approval.title || "Pending Agent Action",
            description: approval.description || "",
            payloadJson: approval.payloadJson || {},
          });
          recordedApprovals.push(createdApproval);
        }
      }
    }

    // 4.1 Mark executed approvals (if agent executed decisions locally)
    let executedCount = 0;
    if (Array.isArray(body.executedApprovalIds) && body.executedApprovalIds.length > 0) {
      executedCount = await CommercialRepository.markApprovalsExecuted(body.executedApprovalIds);
    }

    // 5. Fetch Unprocessed Events for the Agent
    const pendingEvents = await CommercialRepository.getUnprocessedEvents(100);

    // 6. Fetch Approvals & Administrator Decisions
    const pendingApprovals = await CommercialRepository.getPendingApprovals();
    const decisions = await CommercialRepository.getDecisions(100);

    const currentMonthlySpendUsd = await CommercialRepository.getMonthlySpendUsd();

    return NextResponse.json({
      success: true,
      data: {
        heartbeat,
        currentMonthlySpendUsd,
        pendingEvents,
        pendingApprovals,
        decisions,
        adminDecisions: decisions,
        processedCount,
        executedCount,
        recordedLogsCount: recordedLogs.length,
        recordedApprovalsCount: recordedApprovals.length,
      },
    });
  } catch (error: any) {
    console.error("[Agent Sync Handler Error]:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Internal Server Error",
        message: "Failed to synchronize agent state.",
      },
      { status: 500 }
    );
  }
}

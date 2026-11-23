import * as crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { RenderJobRequestSchema } from "@/lib/types/api";
import { orchestrator } from "@/lib/queue/orchestrator";
import { assertTenantOwnedAssetUrl } from "@/lib/queue/pipeline-stages-generation";
import { ProjectRepository, JobRepository, CreditRepository } from "@/lib/db/repository";
import { getAuthenticatedUser, authenticateUserFromRequest, verifyProjectOwnership, hasPermission } from "@/lib/security/auth";
import {
  getClientIp,
  checkRateLimitAsync,
  createRateLimitHeaders,
} from "@/lib/security/rate-limit";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const clientIp = getClientIp(request);
    const rateCheck = await checkRateLimitAsync(`render_get:${clientIp}`, {
      maxRequests: 120,
      windowSeconds: 60,
      prefix: "rl:render_get",
    });
    if (!rateCheck.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Too Many Requests",
          message: "Rate limit exceeded for render status polling.",
        },
        { status: 429, headers: createRateLimitHeaders(rateCheck) }
      );
    }

    const { id } = await context.params;
    const authUser = (await authenticateUserFromRequest(request.headers, request.cookies)) || getAuthenticatedUser(request.headers);

    // 1. Try finding job by ID
    const job = await JobRepository.findById(id);
    if (job) {
      const project = await ProjectRepository.findByIdOrSlug(job.projectId);
      if (!project && authUser?.role !== "ADMIN") {
        return NextResponse.json(
          {
            success: false,
            error: "Forbidden",
            message: "You do not have permission to access render status for this project.",
          },
          { status: 403 }
        );
      }
      if (project && !verifyProjectOwnership(project.userId, authUser?.id, authUser?.role, "READ")) {
        return NextResponse.json(
          {
            success: false,
            error: "Forbidden",
            message: "You do not have permission to access render status for this project.",
          },
          { status: 403 }
        );
      }

      return NextResponse.json({
        success: true,
        data: {
          jobId: job.id,
          projectId: job.projectId,
          status: job.status,
          stage: job.currentStage,
          progress: job.progress,
          activeSceneIndex: job.activeSceneIndex,
          totalScenes: job.totalScenes,
          estimatedCostUsd: job.estimatedCostUsd,
          previewUrl: job.previewUrl,
          error: job.error,
          logs: job.logs || [],
          updatedAt: job.updatedAt,
        },
      });
    }

    // 2. Fallback: check if project exists
    const project = await ProjectRepository.findByIdOrSlug(id);
    if (project) {
      if (!verifyProjectOwnership(project.userId, authUser?.id, authUser?.role, "READ")) {
        return NextResponse.json(
          {
            success: false,
            error: "Forbidden",
            message: "You do not have permission to access render status for this project.",
          },
          { status: 403 }
        );
      }

      return NextResponse.json({
        success: true,
        data: {
          projectId: project.id,
          status: project.status,
          stage: project.status === "READY" ? "COMPLETED" : project.status === "GENERATING" ? "DIVES_GENERATING" : "IDLE",
          progress: project.status === "READY" ? 100 : project.status === "GENERATING" ? 50 : 0,
          totalScenes: project.scenes?.length || 0,
        },
      });
    }

    return NextResponse.json(
      {
        success: false,
        error: "Not Found",
        message: `Render job or project with ID "${id}" not found`,
      },
      { status: 404 }
    );
  } catch (error: unknown) {
    console.error("[API GET /api/render/[id]] Error:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Failed to fetch render status",
        details: error instanceof Error ? error.message : String(error),
      },
      { status: 500 }
    );
  }
}

export async function POST(
  request: NextRequest,
  context: RouteContext
) {
  try {
    let id = "";
    if (context?.params) {
      const resolved = await Promise.resolve(context.params);
      id = resolved?.id || "";
    }
    if (!id) {
      const parts = request.nextUrl.pathname.split("/").filter(Boolean);
      id = parts[parts.length - 1] || "";
    }

    const authUser = (await authenticateUserFromRequest(request.headers, request.cookies)) || getAuthenticatedUser(request.headers);
    if (!authUser || authUser.role === "GUEST") {
      return NextResponse.json(
        {
          success: false,
          error: "Unauthorized",
          code: "GUEST_RENDER_NOT_ALLOWED",
          message: "Authentication required to initiate video render pipelines. Guests cannot consume AI credits.",
        },
        { status: 401 }
      );
    }

    if (authUser.status === "BLOQUEADO" || authUser.status === "PENDENTE") {
      return NextResponse.json(
        {
          success: false,
          error: "Forbidden",
          code: authUser.status === "BLOQUEADO" ? "ACCOUNT_BLOCKED" : "EMAIL_NOT_VERIFIED",
          message: "Verified active account required to initiate video render jobs.",
        },
        { status: 403 }
      );
    }

    const clientIp = getClientIp(request);
    const rateCheck = await checkRateLimitAsync(`render_post:usr:${authUser.id}:${clientIp}`, {
      maxRequests: 10,
      windowSeconds: 60,
      prefix: "rl:render_post",
    });
    if (!rateCheck.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Too Many Requests",
          message: "Rate limit exceeded for render initiation. Please try again later.",
        },
        { status: 429, headers: createRateLimitHeaders(rateCheck) }
      );
    }

    if (!hasPermission(authUser.role, "render:trigger")) {
      return NextResponse.json(
        {
          success: false,
          error: "Forbidden",
          code: "INSUFFICIENT_PERMISSIONS",
          message: "Your user role does not have permission to trigger video render jobs.",
        },
        { status: 403 }
      );
    }

    let body = {};
    try {
      body = await request.json();
    } catch {}

    const validatedData = RenderJobRequestSchema.parse(body);

    // 1. Fetch Project
    const project = await ProjectRepository.findByIdOrSlug(id);
    if (!project) {
      return NextResponse.json(
        {
          success: false,
          error: "Not Found",
          message: `Project with ID or slug "${id}" not found`,
        },
        { status: 404 }
      );
    }

    // 2. IDOR Defense (ADR-002): Validate Project Ownership
    if (!verifyProjectOwnership(project.userId, authUser.id, authUser.role, "WRITE")) {
      return NextResponse.json(
        {
          success: false,
          error: "Forbidden",
          message: "You do not have permission to trigger render jobs for this project.",
        },
        { status: 403 }
      );
    }

    // 3. Scene Precondition Check
    if (!project.scenes || project.scenes.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: "Precondition Failed",
          message: "Project has no scenes configured to render. Please add scenes or run /api/intake first.",
        },
        { status: 400 }
      );
    }

    // 3.5 Atomic Render Lock (prevents TOCTOU parallel deductions)
    const lock = await ProjectRepository.acquireRenderLock(project.id);
    if (!lock.acquired || !lock.project) {
      return NextResponse.json(
        {
          success: false,
          error: "RENDER_ALREADY_IN_PROGRESS",
          message: "A rendering pipeline is already currently active for this project.",
        },
        { status: 409 }
      );
    }

    const lockedProject = lock.project;
    let lockOwned = true;

    try {
      // 3.8 Validate tenant ownership on scene asset URLs inside lock
      try {
        for (const scene of lockedProject.scenes || []) {
          assertTenantOwnedAssetUrl(scene.stillPosterUrl, lockedProject.id, lockedProject.userId);
          assertTenantOwnedAssetUrl(scene.videoDesktopUrl, lockedProject.id, lockedProject.userId);
          assertTenantOwnedAssetUrl(scene.connectorVideoUrl, lockedProject.id, lockedProject.userId);
        }
      } catch (secErr: unknown) {
        await ProjectRepository.releaseRenderLock(lockedProject.id, lock.previousStatus).catch(() => {});
        lockOwned = false;
        return NextResponse.json(
          {
            success: false,
            error: "Forbidden",
            code: "ASSET_OWNERSHIP_VIOLATION",
            message: secErr instanceof Error ? secErr.message : "Unauthorized asset reference detected.",
          },
          { status: 403 }
        );
      }

      // 4. Calculate Unit Economics using locked project scenes
      const sceneCount = lockedProject.scenes.length;
      const settingsMode = (lockedProject as { settings?: { creationMode?: string } }).settings?.creationMode;
      const rawCreationMode =
        lockedProject.creationMode ||
        (settingsMode === "custom-images" ? "custom-images" : undefined) ||
        validatedData.creationMode ||
        "prompt";
      const creationMode: "prompt" | "custom-images" =
        rawCreationMode === "custom-images" ? "custom-images" : "prompt";
      const economics = orchestrator.calculateUnitEconomics(sceneCount, validatedData.mode, creationMode);
      const requiredCostUsd = economics.totalCostUsd;
      const effectiveUserId = authUser.id;

      // 5. Atomic Credit Deduction (ADR-003 - TOCTOU Prevention)
      const rawIdempKey = request.headers.get("x-idempotency-key")?.trim() || "";
      const validIdempKey = /^[a-zA-Z0-9_-]{8,64}$/.test(rawIdempKey) ? rawIdempKey : "";
      const renderChargeRef = validIdempKey
        ? `render_${lockedProject.id}_${validIdempKey}`
        : `render_${lockedProject.id}_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
      const deductionResult = await CreditRepository.deductCreditsAtomic(
        effectiveUserId,
        requiredCostUsd,
        `Video render pipeline (${validatedData.mode} mode, ${sceneCount} scenes)`,
        renderChargeRef
      );

      if (deductionResult.duplicate) {
        await ProjectRepository.releaseRenderLock(lockedProject.id, lock.previousStatus).catch(() => {});
        lockOwned = false;
        return NextResponse.json(
          {
            success: false,
            error: "IDEMPOTENCY_KEY_ALREADY_USED",
            message: "This idempotency key was already consumed by an earlier render request.",
          },
          { status: 409 }
        );
      }

      if (!deductionResult.success) {
        await ProjectRepository.releaseRenderLock(lockedProject.id, lock.previousStatus).catch(() => {});
        lockOwned = false;
        if (deductionResult.error === "Database unavailable") {
          return NextResponse.json(
            {
              success: false,
              error: "SERVICE_UNAVAILABLE",
              message: "Credit ledger is temporarily unavailable. Please try again shortly.",
            },
            { status: 503 }
          );
        }
        return NextResponse.json(
          {
            success: false,
            error: "INSUFFICIENT_CREDITS",
            message: "Insufficient credit balance to initiate video render pipeline.",
            details: {
              requiredCreditsUsd: requiredCostUsd,
              remainingBalanceUsd: deductionResult.remainingBalance,
              topUpRequiredUsd: Number((requiredCostUsd - deductionResult.remainingBalance).toFixed(2)),
            },
          },
          { status: 402 } // 402 Payment Required
        );
      }

      // 6. Start Render Pipeline DAG with automatic credit refund fallback
      let result: Awaited<ReturnType<typeof orchestrator.startPipeline>>;
      try {
        result = await orchestrator.startPipeline(lockedProject.id, {
          mode: validatedData.mode,
          aspectRatio: validatedData.aspectRatio,
          forceRegenerate: validatedData.forceRegenerate,
          creationMode,
          chargedUserId: effectiveUserId,
          chargedCostUsd: requiredCostUsd,
          chargeReferenceId: renderChargeRef,
          previousStatus: lock.previousStatus,
        });
        lockOwned = false;
      } catch (enqueueError: unknown) {
        await ProjectRepository.releaseRenderLock(lockedProject.id, lock.previousStatus).catch(() => {});
        lockOwned = false;
        console.error("[API POST /api/render/[id]] Failed to start render pipeline, issuing compensating refund:", enqueueError);
        let refunded = false;
        if (requiredCostUsd > 0) {
          try {
            await CreditRepository.addCredits(
              effectiveUserId,
              requiredCostUsd,
              "Automatic refund: failed to enqueue render pipeline",
              `refund_${renderChargeRef}`
            );
            refunded = true;
          } catch (refundError) {
            console.error("[API POST /api/render/[id]] Critical: Compensating credit refund failed:", refundError);
          }
        }

        return NextResponse.json(
          {
            success: false,
            error: "Failed to initiate render pipeline",
            details: enqueueError instanceof Error ? enqueueError.message : String(enqueueError),
            refunded,
            refundedAmountUsd: refunded ? requiredCostUsd : 0,
          },
          { status: 500 }
        );
      }

      return NextResponse.json(
        {
          success: true,
          message: "Video rendering pipeline orchestrated successfully",
          data: {
            jobId: result.jobId,
            projectId: result.projectId,
            status: result.status,
            stage: result.stage,
            chargedCreditsUsd: requiredCostUsd,
            remainingCreditsUsd: deductionResult.remainingBalance,
            sseUrl: `/api/sse/${result.jobId}`,
            projectUrl: `/studio/${lockedProject.slug || lockedProject.id}`,
          },
        },
        { status: 202 } // 202 Accepted
      );
    } catch (postLockErr: unknown) {
      if (lockOwned) {
        await ProjectRepository.releaseRenderLock(lockedProject.id, lock.previousStatus).catch(() => {});
      }
      throw postLockErr;
    }
  } catch (error: unknown) {
    console.error("[API POST /api/render/[id]] Error:", error);
    const errObj = error as { name?: string; errors?: unknown; message?: string };

    if (errObj?.name === "ZodError") {
      return NextResponse.json(
        {
          success: false,
          error: "Validation failed",
          details: errObj.errors,
        },
        { status: 400 }
      );
    }

    return NextResponse.json(
      {
        success: false,
        error: "Failed to initiate render pipeline",
        details: errObj?.message || String(error),
      },
      { status: 500 }
    );
  }
}

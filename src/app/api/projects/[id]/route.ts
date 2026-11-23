import { r2Client } from "@/lib/storage/r2";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ProjectRepository } from "@/lib/db/repository";
import { UpdateProjectSchema, UpdateSceneInputSchema } from "@/lib/types/api";
import { getAuthenticatedUser, authenticateUserFromRequest, verifyProjectOwnership } from "@/lib/security/auth";
import { checkRateLimit, getClientIdentifier, createRateLimitHeaders, RateLimitPresets } from "@/lib/security/rate-limit";

const UpdateScenePutSchema = UpdateSceneInputSchema.extend({
  index: z.number().int().min(0).max(50).optional(),
  stillUrl: z
    .string()
    .max(2048)
    .optional()
    .nullable()
    .transform((v) => v ?? undefined),
  firstFramePosterUrl: z
    .string()
    .max(2048)
    .optional()
    .nullable()
    .transform((v) => v ?? undefined),
  lastFramePosterUrl: z
    .string()
    .max(2048)
    .optional()
    .nullable()
    .transform((v) => v ?? undefined),
  connectorVideoUrl: z
    .string()
    .max(2048)
    .optional()
    .nullable()
    .transform((v) => v ?? undefined),
  cta: z
    .object({
      text: z.string().max(100),
      url: z.string().max(2048),
    })
    .optional()
    .nullable()
    .transform((v) => v ?? undefined),
});

const UpdateProjectPutSchema = UpdateProjectSchema.extend({
  title: z.string().min(1).max(255).optional(),
  globalPrompt: z.string().max(4000).optional(),
  scenes: z.array(UpdateScenePutSchema).max(20, "O projeto permite no máximo 20 cenas").optional(),
});

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const clientIp = getClientIdentifier(request);
    const rateCheck = await checkRateLimit(clientIp, RateLimitPresets.PUBLIC_API);
    if (!rateCheck.success) {
      return NextResponse.json(
        { success: false, error: "Too many requests", message: "Rate limit exceeded" },
        { status: 429, headers: createRateLimitHeaders(rateCheck) }
      );
    }

    const { id } = await context.params;
    const authUser = (await authenticateUserFromRequest(request.headers, request.cookies)) || getAuthenticatedUser(request.headers);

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

    // IDOR Protection (ADR-002) with public demo & embed / ready preview allowance
    const isPublic = Boolean(
      project.isPublic === true ||
      project.slug === "samsung-s26-ultra" ||
      id === "samsung-s26-ultra"
    );

    if (!isPublic) {
      if (!authUser || authUser.role === "GUEST") {
        return NextResponse.json(
          {
            success: false,
            error: "Unauthorized",
            code: "AUTH_REQUIRED",
            message: "Authentication required to access this project.",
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
            message: "Verified active account required to access private projects.",
          },
          { status: 403 }
        );
      }

      const ownerId = project.userId || "";
      if (
        ownerId !== authUser.id &&
        !verifyProjectOwnership(ownerId, authUser.id, authUser.role, "READ")
      ) {
        return NextResponse.json(
          {
            success: false,
            error: "Forbidden",
            message: "You do not have permission to access this project.",
          },
          { status: 403 }
        );
      }
    }

    return NextResponse.json({
      success: true,
      data: project,
    });
  } catch (error: any) {
    console.error("[API GET /api/projects/[id]] Error:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Failed to fetch project",
        details: error?.message,
      },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const clientIp = getClientIdentifier(request);
    const rateCheck = await checkRateLimit(clientIp, RateLimitPresets.PUBLIC_API);
    if (!rateCheck.success) {
      return NextResponse.json(
        { success: false, error: "Too many requests", message: "Rate limit exceeded" },
        { status: 429, headers: createRateLimitHeaders(rateCheck) }
      );
    }

    const { id } = await context.params;
    const authUser = (await authenticateUserFromRequest(request.headers, request.cookies)) || getAuthenticatedUser(request.headers);
    if (!authUser || authUser.role === "GUEST") {
      return NextResponse.json(
        {
          success: false,
          error: "Unauthorized",
          code: "AUTH_REQUIRED",
          message: "Authentication required to modify projects.",
        },
        { status: 401 }
      );
    }

    const existing = await ProjectRepository.findByIdOrSlug(id);
    if (!existing) {
      return NextResponse.json(
        {
          success: false,
          error: "Not Found",
          message: `Project with ID "${id}" not found`,
        },
        { status: 404 }
      );
    }

    // IDOR Protection: Validate ownership before modifying
    if (!verifyProjectOwnership(existing.userId, authUser.id, authUser.role, "WRITE")) {
      return NextResponse.json(
        {
          success: false,
          error: "Forbidden",
          message: "You do not have permission to modify this project.",
        },
        { status: 403 }
      );
    }

    const body = await request.json();
    const validatedData = UpdateProjectPutSchema.parse(body);

    const updated = await ProjectRepository.update(id, validatedData, authUser.id, {
      bypassOwnership: authUser.role === "ADMIN",
    });

    return NextResponse.json({
      success: true,
      message: "Project updated successfully",
      data: updated,
    });
  } catch (error: any) {
    console.error("[API PUT /api/projects/[id]] Error:", error);

    if (error?.name === "ZodError") {
      return NextResponse.json(
        {
          success: false,
          error: "Validation failed",
          details: error.errors,
        },
        { status: 400 }
      );
    }

    if (error?.message?.includes("Unauthorized")) {
      return NextResponse.json(
        {
          success: false,
          error: "Forbidden",
          message: error.message,
        },
        { status: 403 }
      );
    }

    return NextResponse.json(
      {
        success: false,
        error: "Failed to update project",
        details: error?.message,
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const clientIp = getClientIdentifier(request);
    const rateCheck = await checkRateLimit(clientIp, RateLimitPresets.PUBLIC_API);
    if (!rateCheck.success) {
      return NextResponse.json(
        { success: false, error: "Too many requests", message: "Rate limit exceeded" },
        { status: 429, headers: createRateLimitHeaders(rateCheck) }
      );
    }

    const { id } = await context.params;
    const authUser = (await authenticateUserFromRequest(request.headers, request.cookies)) || getAuthenticatedUser(request.headers);
    if (!authUser || authUser.role === "GUEST") {
      return NextResponse.json(
        {
          success: false,
          error: "Unauthorized",
          code: "AUTH_REQUIRED",
          message: "Authentication required to delete projects.",
        },
        { status: 401 }
      );
    }

    const existing = await ProjectRepository.findByIdOrSlug(id);
    if (!existing) {
      return NextResponse.json(
        {
          success: false,
          error: "Not Found",
          message: `Project with ID "${id}" not found`,
        },
        { status: 404 }
      );
    }

    // IDOR Protection: Validate ownership before deleting
    if (!verifyProjectOwnership(existing.userId, authUser.id, authUser.role, "DELETE")) {
      return NextResponse.json(
        {
          success: false,
          error: "Forbidden",
          message: "You do not have permission to delete this project.",
        },
        { status: 403 }
      );
    }

    const success = await ProjectRepository.delete(existing.id, authUser.id, {
      bypassOwnership: authUser.role === "ADMIN",
    });

    if (!success) {
      return NextResponse.json(
        {
          success: false,
          error: "Not Found",
          message: `Project with ID "${id}" not found`,
        },
        { status: 404 }
      );
    }

    // SEC-018: Delete associated R2 storage objects and purge CDN cache
    try {
      const projectPrefix = `projects/${existing.id}`;
      await r2Client.deletePrefix(projectPrefix);
      await r2Client.purgeCdnCache([`${projectPrefix}/*`]);
    } catch (cleanupErr) {
      console.warn(`[API DELETE /api/projects/[id]] Storage cleanup warning for project ${existing.id}:`, cleanupErr);
    }

    return NextResponse.json({
      success: true,
      message: "Project deleted successfully",
    });
  } catch (error: any) {
    console.error("[API DELETE /api/projects/[id]] Error:", error);

    if (error?.message?.includes("Unauthorized")) {
      return NextResponse.json(
        {
          success: false,
          error: "Forbidden",
          message: error.message,
        },
        { status: 403 }
      );
    }

    return NextResponse.json(
      {
        success: false,
        error: "Failed to delete project",
        details: error?.message,
      },
      { status: 500 }
    );
  }
}

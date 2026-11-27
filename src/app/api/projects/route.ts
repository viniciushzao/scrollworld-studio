import { NextRequest, NextResponse } from "next/server";
import { ProjectRepository } from "@/lib/db/repository";
import { CreateProjectSchema } from "@/lib/types/api";
import { getAuthenticatedUser, authenticateUserFromRequest, hasPermission } from "@/lib/security/auth";
import { createSafeErrorResponse } from "@/lib/security/error-sanitizer";
import { checkRateLimit, getClientIdentifier, createRateLimitHeaders, RateLimitPresets } from "@/lib/security/rate-limit";

export async function GET(request: NextRequest) {
  try {
    const clientIp = getClientIdentifier(request);
    const rateCheck = await checkRateLimit(clientIp, RateLimitPresets.PUBLIC_API);
    if (!rateCheck.success) {
      return NextResponse.json(
        { success: false, error: "Too many requests", message: "Muitas requisições. Tente novamente mais tarde." },
        { status: 429, headers: createRateLimitHeaders(rateCheck) }
      );
    }
    const authUser = (await authenticateUserFromRequest(request.headers, request.cookies)) || getAuthenticatedUser(request.headers);
    if (!authUser || authUser.role === "GUEST") {
      return NextResponse.json(
        {
          success: false,
          error: "Unauthorized",
          code: "AUTH_REQUIRED",
          message: "Authentication required to list private projects. Guests cannot access workspace projects.",
        },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status") || undefined;
    const limit = searchParams.get("limit") ? parseInt(searchParams.get("limit")!, 10) : undefined;

    // Tenant-scoped listing (ADR-002)
    const projects = await ProjectRepository.list({
      status,
      limit,
      userId: authUser.role === "ADMIN" ? undefined : authUser.id,
      includeAllForAdmin: authUser.role === "ADMIN",
    });

    return NextResponse.json({
      success: true,
      count: projects.length,
      data: projects,
    });
  } catch (error: unknown) {
    return createSafeErrorResponse(error, {
      publicError: "Failed to fetch projects",
      logPrefix: "[API GET /api/projects]",
    });
  }
}

export async function POST(request: NextRequest) {
  try {
    const clientIp = getClientIdentifier(request);
    const rateCheck = await checkRateLimit(clientIp, RateLimitPresets.PUBLIC_API);
    if (!rateCheck.success) {
      return NextResponse.json(
        { success: false, error: "Too many requests", message: "Muitas requisições. Tente novamente mais tarde." },
        { status: 429, headers: createRateLimitHeaders(rateCheck) }
      );
    }

    const authUser = (await authenticateUserFromRequest(request.headers, request.cookies)) || getAuthenticatedUser(request.headers);
    if (!authUser || authUser.role === "GUEST") {
      return NextResponse.json(
        {
          success: false,
          error: "Unauthorized",
          code: "AUTH_REQUIRED",
          message: "Authentication required to create projects. Guests cannot persist projects.",
        },
        { status: 401 }
      );
    }

    if (!hasPermission(authUser.role, "project:create")) {
      return NextResponse.json(
        {
          success: false,
          error: "Forbidden",
          code: "INSUFFICIENT_PERMISSIONS",
          message: "Your role does not have permission to create projects.",
        },
        { status: 403 }
      );
    }

    const body = await request.json();
    const validatedData = CreateProjectSchema.parse(body);

    const project = await ProjectRepository.create(validatedData, authUser.id);

    return NextResponse.json(
      {
        success: true,
        message: "Project created successfully",
        data: project,
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    return createSafeErrorResponse(error, {
      publicError: "Failed to create project",
      logPrefix: "[API POST /api/projects]",
    });
  }
}

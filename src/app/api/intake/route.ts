import { NextRequest, NextResponse } from "next/server";
import { IntakeRequestSchema } from "@/lib/types/api";
import { analyzeBrandAndGenerateScenes } from "@/lib/ai/gemini";
import { ProjectRepository, CreditRepository } from "@/lib/db/repository";
import { validateBrandUrl, isSafePublicUrl, sanitizeAiPrompt } from "@/lib/security/sanitize";
import { withRateLimit, RateLimitPresets } from "@/lib/security/rate-limit";
import { getAuthenticatedUser, authenticateUserFromRequest } from "@/lib/security/auth";

/**
 * POST /api/intake
 * Intake brand URL or prompt, synthesize brand palette, tone of voice, and 5-7 continuous scenes
 * Protected by SSRF Validation, Prompt Injection Sanitization & Rate Limiting (ADR-002)
 */
async function handleIntake(request: NextRequest) {
  try {
    const authUser = (await authenticateUserFromRequest(request.headers, request.cookies)) || getAuthenticatedUser(request.headers);
    if (!authUser || authUser.role === "GUEST") {
      return NextResponse.json(
        {
          success: false,
          error: "Unauthorized",
          code: "AUTH_REQUIRED",
          message: "Authentication is required to run brand intake and AI synthesis. Unauthenticated guests cannot consume AI compute.",
        },
        { status: 401 }
      );
    }

    const body = await request.json();
    const validatedData = IntakeRequestSchema.parse(body);

    // 1. Strict SSRF Defense: Validate URL target if provided (synchronous syntax + async DNS check)
    if (validatedData.url && validatedData.url.trim().length > 0) {
      const ssrfCheck = validateBrandUrl(validatedData.url);
      if (!ssrfCheck.valid) {
        return NextResponse.json(
          {
            success: false,
            error: "Security validation failed",
            details: ssrfCheck.error || "Invalid or blocked host (SSRF prevention).",
          },
          { status: 400 }
        );
      }

      const isSafeDns = await isSafePublicUrl(validatedData.url);
      if (!isSafeDns.safe) {
        return NextResponse.json(
          {
            success: false,
            error: "Security validation failed",
            details: isSafeDns.reason || "Target host resolves to private or loopback IP range (DNS Rebinding prevention).",
          },
          { status: 400 }
        );
      }
    }

    // 2. AI Prompt Injection & Prompt Sanitization
    if (validatedData.prompt) {
      validatedData.prompt = sanitizeAiPrompt(validatedData.prompt);
    }
    if (validatedData.brandName) {
      validatedData.brandName = sanitizeAiPrompt(validatedData.brandName, 100);
    }
    if (validatedData.niche) {
      validatedData.niche = sanitizeAiPrompt(validatedData.niche, 100);
    }
    if (validatedData.url) {
      validatedData.url = sanitizeAiPrompt(validatedData.url, 500);
    }

    // 2.5 Credit verification & atomic deduction for AI compute
    const INTAKE_CREDIT_COST = 0.20;
    const intakeRefId = `intake_${Date.now()}_${authUser.id}`;
    let creditDeducted = false;

    if (authUser.role !== "ADMIN") {
      const deductionResult = await CreditRepository.deductCreditsAtomic(
        authUser.id,
        INTAKE_CREDIT_COST,
        `Síntese de IA para Intake de Marca (${validatedData.brandName || "Projeto"})`,
        intakeRefId
      );

      if (!deductionResult.success) {
        return NextResponse.json(
          {
            success: false,
            error: "INSUFFICIENT_CREDITS",
            code: "INSUFFICIENT_CREDITS",
            message: `Saldo insuficiente para síntese de IA. Saldo atual: $${deductionResult.balanceAfter.toFixed(2)}, Necessário: $${INTAKE_CREDIT_COST.toFixed(2)}.`,
            currentBalanceUsd: deductionResult.balanceAfter,
            requiredUsd: INTAKE_CREDIT_COST,
          },
          { status: 402 }
        );
      }
      creditDeducted = true;
    }

    // 3. Run AI Synthesis (Gemini 3.8 Flash / Imagen 3 or intelligent fallback)
    let intakeResult;
    try {
      intakeResult = await analyzeBrandAndGenerateScenes(validatedData);
    } catch (aiErr) {
      if (creditDeducted) {
        await CreditRepository.addCredits(
          authUser.id,
          INTAKE_CREDIT_COST,
          "Reembolso por falha na síntese de IA (Intake)",
          `refund_${intakeRefId}`
        ).catch(() => {});
      }
      throw aiErr;
    }

    // 4. Create the project in the database / repository with tenant owner
    const title =
      validatedData.brandName ||
      intakeResult.brand.name ||
      "Interactive Spatial Journey";

    const project = await ProjectRepository.create(
      {
        title: title,
        description: `Spatial scroll experience for ${intakeResult.brand.name}. ${intakeResult.brand.toneOfVoice || ""}`,
        artStyle: validatedData.artStyle,
        cameraMotion: validatedData.cameraMotion,
        aspectRatio: validatedData.aspectRatio,
        dampingFactor: 0.18,
        lingerFactor: 0.3,
        scrollSensitivity: 1.0,
        enableAudio: false,
        brand: {
          name: intakeResult.brand.name,
          url: intakeResult.brand.url,
          logoUrl: intakeResult.brand.logoUrl,
          primaryColor: intakeResult.brand.primaryColor,
          secondaryColor: intakeResult.brand.secondaryColor,
          accentColor: intakeResult.brand.accentColor,
          typography: intakeResult.brand.typography,
          toneOfVoice: intakeResult.brand.toneOfVoice,
          keywords: intakeResult.brand.keywords,
          industry: intakeResult.brand.industry,
        },
        scenes: intakeResult.scenes.map((s) => ({
          order: s.order,
          title: s.title,
          subtitle: s.subtitle,
          description: s.description,
          prompt: s.prompt,
          cameraMovement: s.cameraMovement,
          focalPoint: s.focalPoint,
          stillPosterUrl: s.stillPosterUrl,
          videoDesktopUrl: s.videoDesktopUrl,
          videoMobileUrl: s.videoMobileUrl,
          diveScrollPx: s.diveScrollPx,
          lingerFactor: s.lingerFactor,
          duration: s.duration,
          ctaText: s.ctaText,
          ctaUrl: s.ctaUrl,
          tags: s.tags,
        })),
      },
      authUser?.id
    );

    return NextResponse.json(
      {
        success: true,
        message: "Brand intake and scene synthesis completed successfully",
        data: {
          project: project,
          intakeAnalysis: {
            brand: intakeResult.brand,
            totalTokensUsed: intakeResult.totalTokensUsed,
            estimatedCostUsd: intakeResult.estimatedCostUsd,
            executionMode: intakeResult.executionMode,
          },
        },
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error("[API POST /api/intake] Error:", error);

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

    return NextResponse.json(
      {
        success: false,
        error: "Failed to process brand intake",
        details: process.env.NODE_ENV === "production" ? "Internal server error occurred." : error?.message,
      },
      { status: 500 }
    );
  }
}

export const POST = withRateLimit(handleIntake, RateLimitPresets.BRAND_INTAKE);

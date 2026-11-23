/**
 * Ingestion Endpoint for Product Analytics Events
 * Endpoint: POST /api/analytics/events
 *
 * Capabilities:
 * 1. Strict schema validation via Zod
 * 2. Automated IP-level Rate Limiting defense (120 req / min)
 * 3. Autonomous PII Sanitization
 * 4. First-party persistence in PostgreSQL (with in-memory fallback)
 * 5. Asynchronous non-blocking dispatch to PostHog and Mixpanel (if configured)
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit, createRateLimitHeaders, RateLimitPresets, getClientIp } from "@/lib/security/rate-limit";
import { AnalyticsRepository } from "@/lib/db/repository";
import { sanitizePII, anonymizeIpAddress, hashIpIdentifier } from "@/lib/analytics/pii-sanitizer";
import { dispatchToExternalProviders } from "@/lib/analytics/server-dispatcher";

const IngestionSchema = z.object({
  eventName: z.string().trim().min(1, "Nome do evento é obrigatório").max(100),
  projectId: z.string().trim().max(100).optional().nullable(),
  userId: z.string().trim().max(100).optional().nullable(),
  sessionId: z.string().trim().max(100).optional().nullable(),
  properties: z.record(z.any()).optional().default({}),
  timestamp: z.string().optional().nullable(),
});

export async function POST(request: NextRequest) {
  try {
    const clientIp = getClientIp(request);

    // 1. Rate Limiting Protection (120 req / min per IP)
    const rateLimitCheck = await checkRateLimit(clientIp, RateLimitPresets.ANALYTICS_INGESTION);
    if (!rateLimitCheck.success) {
      const retryAfter = rateLimitCheck.retryAfterSeconds || 60;
      return NextResponse.json(
        {
          success: false,
          error: "Limite de envio de telemetria excedido. Tente novamente mais tarde.",
          code: "RATE_LIMITED",
        },
        {
          status: 429,
          headers: createRateLimitHeaders(rateLimitCheck),
        }
      );
    }

    // 2. Parse & Validate Payload
    let rawBody: any;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        {
          success: false,
          error: "Corpo da requisição deve ser um JSON válido.",
          code: "INVALID_JSON",
        },
        { status: 400 }
      );
    }

    const parseResult = IngestionSchema.safeParse(rawBody);
    if (!parseResult.success) {
      const errorMsg = parseResult.error.issues[0]?.message || "Payload inválido";
      return NextResponse.json(
        {
          success: false,
          error: errorMsg,
          code: "VALIDATION_ERROR",
          issues: parseResult.error.issues,
        },
        { status: 400 }
      );
    }

    const data = parseResult.data;
    const userAgent = request.headers.get("user-agent") || undefined;

    // 3. Automated PII Sanitization & IP Anonymization
    const sanitizedProperties = sanitizePII(data.properties || {});
    const anonymizedIp = anonymizeIpAddress(clientIp);

    // 4. Autonomous First-Party DB Persistence (Subnet-Anonymized IP)
    const savedEvent = await AnalyticsRepository.trackEvent({
      projectId: data.projectId || undefined,
      userId: data.userId || undefined,
      eventType: data.eventName,
      eventData: sanitizedProperties,
      sessionId: data.sessionId || undefined,
      ipAddress: anonymizedIp,
      userAgent,
    });

    // 5. Asynchronous Non-Blocking Dispatch to External Providers (PostHog & Mixpanel)
    // Runs in the background without holding the HTTP response
    dispatchToExternalProviders({
      eventName: data.eventName,
      distinctId: data.userId || data.sessionId || hashIpIdentifier(clientIp),
      sessionId: data.sessionId || undefined,
      projectId: data.projectId || undefined,
      properties: sanitizedProperties,
      timestamp: data.timestamp || new Date().toISOString(),
      ipAddress: anonymizedIp,
    }).catch(() => {
      // Ignored: external provider failures never fail local analytics ingestion
    });

    return NextResponse.json(
      {
        success: true,
        eventId: savedEvent.id,
        eventType: savedEvent.eventType,
      },
      {
        status: 201,
        headers: createRateLimitHeaders(rateLimitCheck),
      }
    );
  } catch (error: any) {
    console.error("[Analytics Ingestion Error]:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Falha interna ao processar evento de telemetria.",
        code: "INTERNAL_ERROR",
      },
      { status: 500 }
    );
  }
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
    },
  });
}

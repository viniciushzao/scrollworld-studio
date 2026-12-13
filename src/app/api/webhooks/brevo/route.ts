/**
 * POST /api/webhooks/brevo
 *
 * Processes asynchronous transactional email delivery events dispatched by Brevo
 * (`request`, `sent`, `delivered`, `opened`, `unique_opened`, `soft_bounce`,
 * `deferred`, `hard_bounce`, `invalid_email`, `spam`, `complaint`, `blocked`).
 * Validates webhook authenticity via constant-time token comparison (`401 Unauthorized` if invalid).
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { EmailVerificationService } from "@/services/email/verification.service";
import { BrevoWebhookPayload } from "@/types/email-verification.types";
import { WebhookRepository } from "@/lib/db/webhook-repository";
import { DomainMailRepository } from "@/lib/db/domain-mail-repository";
import { createSafeErrorResponse, redactSensitiveErrorText } from "@/lib/security/error-sanitizer";
import type { MailSuppressionReason } from "@/types/domain-mail.types";

const BrevoWebhookEventSchema = z
  .object({
    event: z.string().min(1, "O campo 'event' é obrigatório"),
    email: z.string().email("O campo 'email' deve ser válido"),
    "message-id": z.string().optional(),
    messageId: z.string().optional(),
    id: z.union([z.number(), z.string()]).optional(),
    date: z.string().optional(),
    ts: z.number().optional(),
    ts_event: z.number().optional(),
    subject: z.string().optional(),
    tag: z.string().optional(),
    tags: z.array(z.string()).optional(),
    reason: z.string().optional(),
    sending_ip: z.string().optional(),
  })
  .passthrough();

interface ExtractedSecretResult {
  token: string | null;
  fromQuery: boolean;
}

function extractWebhookSecretFromRequest(request: NextRequest): ExtractedSecretResult {
  // 1. Check HTTP Headers first (RFC 7235 / CWE-598 defense)
  const headerCandidates = [
    "x-brevo-webhook-secret",
    "x-sib-webhook-secret",
    "x-brevo-linear-token",
    "x-webhook-secret",
  ];

  for (const headerName of headerCandidates) {
    const val = request.headers.get(headerName);
    if (val && val.trim().length > 0) {
      return { token: val.trim(), fromQuery: false };
    }
  }

  const authHeader = request.headers.get("authorization");
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    return { token: authHeader.substring(7).trim(), fromQuery: false };
  }

  // 2. Fallback to query parameter (deprecated per CWE-598)
  const queryToken = request.nextUrl.searchParams.get("token");
  if (queryToken && queryToken.trim().length > 0) {
    return { token: queryToken.trim(), fromQuery: true };
  }

  return { token: null, fromQuery: false };
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const { token: providedToken, fromQuery } = extractWebhookSecretFromRequest(request);

    if (fromQuery && process.env.ENFORCE_STRICT_WEBHOOK_HEADERS === "true") {
      return NextResponse.json(
        {
          success: false,
          code: "INSECURE_QUERY_TOKEN_FORBIDDEN",
          error: "Tokens em query string são proibidos por segurança (CWE-598). Utilize o header X-Brevo-Webhook-Secret.",
        },
        { status: 401 }
      );
    }

    const isAuthorized = EmailVerificationService.verifyWebhookToken(providedToken);

    if (!isAuthorized) {
      return NextResponse.json(
        {
          success: false,
          code: "UNAUTHORIZED_WEBHOOK",
          error: "Token de autenticação do webhook Brevo inválido ou ausente.",
        },
        { status: 401 }
      );
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        {
          success: false,
          code: "INVALID_BODY",
          error: "Payload JSON inválido no webhook.",
        },
        { status: 400 }
      );
    }

    // Support both single event object and array of events from Brevo
    const eventsArray: unknown[] = Array.isArray(rawBody) ? rawBody : [rawBody];
    const processedResults: Array<{
      email: string;
      status: string;
      suppressed: boolean;
    }> = [];

    for (const item of eventsArray) {
      const parsed = BrevoWebhookEventSchema.safeParse(item);
      if (!parsed.success) {
        return NextResponse.json(
          {
            success: false,
            code: "VALIDATION_ERROR",
            error:
              parsed.error.issues[0]?.message ||
              "Estrutura de evento de webhook inválida.",
          },
          { status: 400 }
        );
      }

      const payload: BrevoWebhookPayload = parsed.data;
      const rawMessageId = payload["message-id"] || payload.messageId;
      const eventUniqueId = rawMessageId
        ? `${payload.event}_${rawMessageId}`
        : payload.id
        ? `${payload.event}_${payload.id}`
        : null;

      let claimedAttempts: number | undefined;
      if (eventUniqueId) {
        const claim = await WebhookRepository.recordEvent(
          "brevo",
          eventUniqueId,
          payload.event,
          payload as unknown as Record<string, unknown>
        );
        claimedAttempts = claim.claimedAttempts;
        if (claim.alreadyProcessed) {
          processedResults.push({
            email: payload.email,
            status: "already_processed",
            suppressed: false,
          });
          continue;
        }
        if (claim.inFlight) {
          return NextResponse.json(
            {
              success: false,
              code: "EVENT_IN_FLIGHT",
              error: "Evento em processamento concorrente. Reenvie em breve.",
            },
            { status: 409 }
          );
        }
      }

      let result: { status: string; suppressed: boolean };
      try {
        result = await EmailVerificationService.processBrevoWebhook(payload);
        const evtLower = payload.event.toLowerCase();
        const suppressionMap: Record<string, MailSuppressionReason> = {
          hard_bounce: "HARD_BOUNCE",
          invalid_email: "INVALID_EMAIL",
          spam: "SPAM_COMPLAINT",
          complaint: "SPAM_COMPLAINT",
        };
        const mappedReason = suppressionMap[evtLower];
        if (mappedReason) {
          await DomainMailRepository.upsertSuppression({
            email: payload.email,
            reason: mappedReason,
            source: `brevo_webhook:${evtLower}`,
          });
        }
      } catch (processErr: unknown) {
        if (eventUniqueId) {
          const safeErr = redactSensitiveErrorText(
            processErr instanceof Error ? processErr.message : String(processErr)
          );
          await WebhookRepository.markFailed("brevo", eventUniqueId, safeErr, claimedAttempts).catch(() => {});
        }
        throw processErr;
      }

      if (eventUniqueId) {
        try {
          await WebhookRepository.markProcessed("brevo", eventUniqueId);
        } catch {
          try {
            await WebhookRepository.markProcessed("brevo", eventUniqueId);
          } catch (retryErr: unknown) {
            console.error(
              "[POST /api/webhooks/brevo] Failed to mark event PROCESSED after retry:",
              redactSensitiveErrorText(retryErr instanceof Error ? retryErr.message : String(retryErr))
            );
            throw retryErr;
          }
        }
      }

      processedResults.push({
        email: payload.email,
        status: result.status,
        suppressed: result.suppressed,
      });
    }

    const responseHeaders: Record<string, string> = {};
    if (fromQuery) {
      responseHeaders["X-Webhook-Auth-Notice"] =
        "Token in query string is deprecated per CWE-598; please migrate to X-Brevo-Webhook-Secret header.";
    }

    return NextResponse.json(
      {
        success: true,
        processedCount: processedResults.length,
        results: processedResults,
      },
      { status: 200, headers: responseHeaders }
    );
  } catch (err: unknown) {
    return createSafeErrorResponse(err, {
      publicError: "Falha interna ao processar evento de webhook.",
      code: "INTERNAL_ERROR",
      logPrefix: "[POST /api/webhooks/brevo]",
    });
  }
}

/**
 * Zero-Overhead API Error Opacity & Credential Redaction Helper (V12.2)
 *
 * Strips database URIs, credentials, API keys, and stack frames from logs and
 * ensures HTTP 500 responses remain strictly opaque with a correlation requestId.
 */

import * as crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";

export interface SanitizedErrorPayload {
  success: false;
  error: string;
  code: string;
  requestId: string;
  details?: unknown;
  [key: string]: unknown;
}

const SENSITIVE_URI_PATTERN =
  /\b(?:postgres(?:ql)?|redis(?:s)?|mongodb(?:\+srv)?|mysql|amqps?|smtp(?:s)?|wss?|http(?:s)?):\/\/[^\s"'<>]+/gi;

const SENSITIVE_TOKEN_PATTERN =
  /\b(?:(?:sk|rk)_(?:live|test)_[a-zA-Z0-9]+|whsec_[a-zA-Z0-9]+|xkeysib-[a-zA-Z0-9-]+|AIza[0-9A-Za-z_-]{20,}|(?:Bearer|Basic)\s+[a-zA-Z0-9._+/=-]+|password\s*=\s*[^\s&;]+|"(?:apiKey|api_key|secret|password|token|authorization)"\s*:\s*"[^"]*")/gi;

const STACK_FRAME_PATTERN = /\s+at\s+[^\r\n]+/g;

export function redactSensitiveErrorText(raw: string): string {
  return raw
    .replace(SENSITIVE_URI_PATTERN, "[REDACTED_URI]")
    .replace(SENSITIVE_TOKEN_PATTERN, "[REDACTED_CREDENTIAL]")
    .replace(STACK_FRAME_PATTERN, "")
    .trim();
}

export function createSafeErrorResponse(
  error: unknown,
  options: {
    publicError: string;
    code?: string;
    requestId?: string;
    logPrefix?: string;
    extraFields?: Record<string, unknown>;
  }
): NextResponse<SanitizedErrorPayload> {
  const requestId = options.requestId || crypto.randomUUID();

  if (error instanceof z.ZodError) {
    return NextResponse.json(
      {
        success: false,
        error: "Validation failed",
        code: "VALIDATION_ERROR",
        requestId,
        details: error.issues,
      },
      { status: 400 }
    );
  }

  if (error instanceof SyntaxError && error.message.toLowerCase().includes("json")) {
    return NextResponse.json(
      {
        success: false,
        error: "Invalid JSON payload",
        code: "INVALID_JSON",
        requestId,
      },
      { status: 400 }
    );
  }

  const rawMessage = error instanceof Error ? error.message : String(error);
  const redactedForLog = redactSensitiveErrorText(rawMessage);
  if (options.logPrefix) {
    console.error(`${options.logPrefix} [req:${requestId}]:`, redactedForLog);
  }

  return NextResponse.json(
    {
      success: false,
      error: options.publicError,
      code: options.code || "INTERNAL_SERVER_ERROR",
      requestId,
      ...options.extraFields,
    },
    { status: 500 }
  );
}

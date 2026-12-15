import React from "react";
import { ImageResponse } from "next/og";
import { NextRequest, NextResponse } from "next/server";
import {
  checkRateLimit,
  createRateLimitHeaders,
  getClientIp,
} from "@/lib/security/rate-limit";
import {
  getConfiguredMailDomain,
  normalizeEmailAddress,
  validateLocalPart,
} from "@/services/mail/mail-security.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<Response> {
  const rl = await checkRateLimit(getClientIp(request), {
    maxRequests: 60,
    windowSeconds: 60,
    prefix: "mail-sig",
  });
  if (!rl.success) {
    return NextResponse.json(
      { success: false, error: "Too many requests" },
      { status: 429, headers: createRateLimitHeaders(rl) }
    );
  }

  if (request.nextUrl.search.length > 180) {
    return NextResponse.json(
      { success: false, error: "Query string too long" },
      { status: 400 }
    );
  }

  for (const key of request.nextUrl.searchParams.keys()) {
    if (key !== "email") {
      return NextResponse.json(
        { success: false, error: "Unsupported query parameter" },
        { status: 400 }
      );
    }
  }

  const domain = getConfiguredMailDomain();
  const fallbackEmail =
    process.env.OUTBOUND_FROM_EMAIL?.trim().toLowerCase() || `commercial@${domain}`;
  const rawParam = request.nextUrl.searchParams.get("email") || fallbackEmail;
  const normalized = normalizeEmailAddress(rawParam);

  const parts = normalized.split("@");
  if (parts.length !== 2 || parts[1] !== domain) {
    return NextResponse.json(
      { success: false, error: "Invalid domain email" },
      { status: 400 }
    );
  }

  const localCheck = validateLocalPart(parts[0]);
  if (!localCheck.valid) {
    return NextResponse.json(
      { success: false, error: "Invalid domain email" },
      { status: 400 }
    );
  }

  const safeAddress = `${localCheck.normalized}@${domain}`;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          backgroundColor: "#0a0a0c",
          borderRadius: "16px",
          border: "1px solid rgba(41, 151, 255, 0.35)",
          overflow: "hidden",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            width: "100%",
            height: "5px",
            background: "linear-gradient(90deg, #2997ff 0%, #00f3ff 100%)",
            display: "flex",
          }}
        />
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            padding: "16px 24px",
            gap: "18px",
          }}
        >
          <div
            style={{
              width: "76px",
              height: "76px",
              borderRadius: "18px",
              backgroundColor: "#000000",
              border: "1px solid rgba(41, 151, 255, 0.45)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <svg width="58" height="58" viewBox="0 0 100 100" fill="none">
              <ellipse
                cx="50"
                cy="50"
                rx="34"
                ry="15.5"
                transform="rotate(34 50 50)"
                stroke="#e2e2e8"
                strokeWidth="5.5"
              />
              <ellipse
                cx="50"
                cy="50"
                rx="38"
                ry="20.5"
                transform="rotate(-42 50 50)"
                stroke="#2997ff"
                strokeWidth="8"
              />
              <path
                d="M21 31C32 23 56 31 74 49"
                stroke="#e2e2e8"
                strokeWidth="5"
                strokeLinecap="round"
              />
              <path d="M44 40L62 50L44 60Z" fill="#00f3ff" />
            </svg>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              flex: 1,
            }}
          >
            <div
              style={{
                fontSize: "21px",
                fontWeight: 700,
                color: "#ffffff",
                letterSpacing: "-0.02em",
                display: "flex",
              }}
            >
              Equipe Orbit Flow Studios
            </div>
            <div
              style={{
                fontSize: "11px",
                fontWeight: 700,
                color: "#00f3ff",
                letterSpacing: "0.12em",
                marginTop: "3px",
                display: "flex",
              }}
            >
              ORBIT FLOW SPACE • 60 FPS NATIVE
            </div>
            <div
              style={{
                width: "100%",
                height: "1px",
                backgroundColor: "rgba(255, 255, 255, 0.12)",
                marginTop: "10px",
                marginBottom: "8px",
                display: "flex",
              }}
            />
            <div
              style={{
                fontSize: "13px",
                color: "#a1a1a6",
                display: "flex",
              }}
            >
              {safeAddress}  |  {domain}
            </div>
          </div>
        </div>
      </div>
    ),
    {
      width: 520,
      height: 130,
      headers: {
        "Cache-Control": "public, max-age=86400",
      },
    }
  );
}

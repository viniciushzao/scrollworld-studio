import { NextRequest, NextResponse } from "next/server";
import { extractTokenFromRequest, SESSION_COOKIES, verifyAuthToken } from "@/lib/security/auth";
import { buildPublicUrl } from "@/lib/security/public-url";
import { revokeTokenSignatureAsync } from "@/lib/security/session-revocation-store";
import "@/lib/security/session-revocation-redis";

async function revokeRequestToken(request?: Request | NextRequest): Promise<void> {
  if (!request) return;
  const cookies = "cookies" in request ? request.cookies : undefined;
  const token = extractTokenFromRequest(request.headers, cookies);
  if (!token) return;
  // Cryptographically verify token before inserting into BoundedMap to prevent unauthenticated LRU eviction DoS
  const verified = await verifyAuthToken(token);
  if (!verified) return;
  const parts = token.trim().replace(/^Bearer\s+/i, "").split(".");
  if (parts.length === 3 && parts[2]) {
    let expMs: number | undefined;
    try {
      const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as { exp?: unknown };
      if (typeof payload.exp === "number" && payload.exp > 0) {
        expMs = payload.exp * 1000;
      }
    } catch {
      expMs = undefined;
    }
    await revokeTokenSignatureAsync(parts[2], expMs);
  }
}

export async function POST(request: NextRequest) {
  await revokeRequestToken(request);

  const response = NextResponse.json({
    success: true,
    message: "Sessão encerrada com sucesso",
  });

  const isProduction = process.env.NODE_ENV === "production";

  // Invalidate and delete all known session cookie names
  for (const cookieName of SESSION_COOKIES) {
    response.cookies.set({
      name: cookieName,
      value: "",
      httpOnly: true,
      secure: isProduction,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
      expires: new Date(0),
    });
  }

  return response;
}

export async function GET(request: Request) {
  await revokeRequestToken(request);

  const url = buildPublicUrl("/", request);
  const response = NextResponse.redirect(url);

  const isProduction = process.env.NODE_ENV === "production";

  for (const cookieName of SESSION_COOKIES) {
    response.cookies.set({
      name: cookieName,
      value: "",
      httpOnly: true,
      secure: isProduction,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
      expires: new Date(0),
    });
  }

  return response;
}

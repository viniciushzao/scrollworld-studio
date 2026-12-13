import { NextRequest, NextResponse } from "next/server";
import { authenticateUserFromRequest } from "@/lib/security/auth";
import { getBotDefenseTelemetry } from "@/lib/db/bot-defense-repository";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const authUser = await authenticateUserFromRequest(
    request.headers,
    request.cookies
  );

  if (!authUser || authUser.role === "GUEST") {
    return NextResponse.json(
      { success: false, error: "Unauthorized", code: "AUTH_REQUIRED" },
      { status: 401, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  if (authUser.role !== "ADMIN") {
    return NextResponse.json(
      { success: false, error: "Forbidden", code: "ADMIN_REQUIRED" },
      { status: 403, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  const rawLimit = Number(request.nextUrl.searchParams.get("limit") || "15");
  const limit = Number.isFinite(rawLimit) ? Math.min(50, Math.max(1, rawLimit)) : 15;
  const data = await getBotDefenseTelemetry(limit);

  return NextResponse.json(
    { success: true, data },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}

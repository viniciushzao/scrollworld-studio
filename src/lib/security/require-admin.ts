import { NextRequest, NextResponse } from "next/server";
import { authenticateUserFromRequest } from "@/lib/security/auth";

export async function requireAdminRequest(request: NextRequest): Promise<NextResponse | null> {
  const user = await authenticateUserFromRequest(request.headers, request.cookies);
  if (!user || user.role === "GUEST") {
    return NextResponse.json(
      { success: false, error: "Unauthorized", code: "AUTH_REQUIRED" },
      { status: 401 }
    );
  }
  if (user.role !== "ADMIN") {
    return NextResponse.json(
      { success: false, error: "Forbidden", code: "ADMIN_REQUIRED" },
      { status: 403 }
    );
  }
  return null;
}

import { NextRequest, NextResponse } from "next/server";
import { authenticateUserFromRequest } from "@/lib/security/auth";

const DEFAULT_MAIL_HUB_OWNER_EMAIL = "vihsp14@gmail.com";

export function getMailHubOwnerEmail(): string {
  const configured = process.env.MAIL_HUB_OWNER_EMAIL?.trim().toLowerCase();
  return configured || DEFAULT_MAIL_HUB_OWNER_EMAIL;
}

export function isMailHubOwner(
  user: { role?: string; email?: string | null } | null | undefined
): boolean {
  if (!user || user.role !== "ADMIN" || !user.email) {
    return false;
  }
  return user.email.trim().toLowerCase() === getMailHubOwnerEmail();
}

export async function requireMailHubOwner(
  request: NextRequest
): Promise<NextResponse | null> {
  const user = await authenticateUserFromRequest(request.headers, request.cookies);
  if (!user || user.role === "GUEST") {
    return NextResponse.json(
      { success: false, error: "Unauthorized", code: "AUTH_REQUIRED" },
      { status: 401 }
    );
  }
  if (!isMailHubOwner(user)) {
    return NextResponse.json(
      {
        success: false,
        error: "Forbidden",
        code: "MAIL_HUB_OWNER_REQUIRED",
        message: "Acesso exclusivo ao proprietário autorizado do Mail Hub.",
      },
      { status: 403 }
    );
  }
  return null;
}

import { NextResponse } from "next/server";
import { SESSION_COOKIES } from "@/lib/security/auth";

export async function POST() {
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
  const url = new URL("/", request.url);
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

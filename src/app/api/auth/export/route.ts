/**
 * GET /api/auth/export
 * GDPR & LGPD Data Portability Endpoint
 * Returns complete user data archive in JSON format.
 */

import { NextRequest, NextResponse } from "next/server";
import {
  extractTokenFromRequest,
  verifyAuthToken,
  isGuest,
} from "@/lib/security/auth";
import { exportUserData } from "@/lib/services/user-gdpr.service";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const token = extractTokenFromRequest(request.headers, request.cookies);
    if (!token) {
      return NextResponse.json(
        { success: false, error: "Acesso não autenticado." },
        { status: 401 }
      );
    }

    const authUser = await verifyAuthToken(token);
    if (!authUser || isGuest(authUser)) {
      return NextResponse.json(
        { success: false, error: "Acesso não autorizado para exportação." },
        { status: 401 }
      );
    }

    const exportData = await exportUserData(authUser.id);

    return new NextResponse(JSON.stringify(exportData, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="orbitflow-space-data-export-${authUser.id}.json"`,
        "Cache-Control": "private, no-cache, no-store, must-revalidate",
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[GET /api/auth/export] Error:", message);
    return NextResponse.json(
      {
        success: false,
        error: "Falha interna ao gerar exportação de dados.",
        message: process.env.NODE_ENV !== "production" ? message : undefined,
      },
      { status: 500 }
    );
  }
}

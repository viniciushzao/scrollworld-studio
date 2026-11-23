import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { CreditRepository } from "@/lib/db/repository";
import { getAuthenticatedUser, authenticateUserFromRequest, hasPermission } from "@/lib/security/auth";

export async function GET(request: NextRequest) {
  try {
    const authUser = (await authenticateUserFromRequest(request.headers, request.cookies)) || getAuthenticatedUser(request.headers);
    if (!authUser || authUser.role === "GUEST") {
      return NextResponse.json(
        {
          success: false,
          error: "Unauthorized",
          code: "AUTH_REQUIRED",
          message: "Authentication is required to view credit balance. Guests have no credit account.",
        },
        { status: 401 }
      );
    }

    if (!hasPermission(authUser.role, "credits:read_own")) {
      return NextResponse.json(
        {
          success: false,
          error: "Forbidden",
          code: "INSUFFICIENT_PERMISSIONS",
          message: "Your role does not have permission to view credit balances.",
        },
        { status: 403 }
      );
    }

    const balance = await CreditRepository.getBalance(authUser.id);

    let transactions: any[] = [];
    try {
      if (typeof (CreditRepository as any).getTransactions === "function") {
        transactions = await (CreditRepository as any).getTransactions(authUser.id, 15);
      } else if (process.env.DATABASE_URL) {
        const { prisma } = await import("@/lib/db/prisma");
        transactions = await prisma.creditTransaction.findMany({
          where: { userId: authUser.id },
          orderBy: { createdAt: "desc" },
          take: 15,
        });
      }
    } catch {
      transactions = [];
    }

    return NextResponse.json({
      success: true,
      data: {
        userId: authUser.id,
        balanceUsd: balance,
        currency: "USD",
        role: authUser.role,
        transactions,
      },
      transactions,
    });
  } catch (error: any) {
    console.error("[API GET /api/credits] Error:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Failed to fetch credit balance",
        details: error?.message,
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    // 1. Check if request is an internal system operation (e.g. system seed, queue worker, or background service)
    const internalSecret = request.headers.get("x-internal-secret");
    let isInternalAuthorized = false;
    const expectedSecret = process.env.INTERNAL_API_SECRET;
    if (expectedSecret && internalSecret) {
      const a = Buffer.from(internalSecret);
      const b = Buffer.from(expectedSecret);
      if (a.length === b.length) {
        isInternalAuthorized = crypto.timingSafeEqual(a, b);
      }
    }

    const authUser = (await authenticateUserFromRequest(request.headers, request.cookies)) || getAuthenticatedUser(request.headers);

    if (!isInternalAuthorized) {
      if (!authUser || authUser.role === "GUEST") {
        return NextResponse.json(
          {
            success: false,
            error: "Unauthorized",
            code: "AUTH_REQUIRED",
            message: "Authentication is required to top up credits. Guests cannot hold or top up balances.",
          },
          { status: 401 }
        );
      }

      const isAdminAuthorized =
        authUser.role === "ADMIN" && hasPermission(authUser.role, "admin:manage_credits");

      // Regular creators and clients CANNOT top up without Stripe payment verification
      if (!isAdminAuthorized) {
        return NextResponse.json(
          {
            success: false,
            error: "Direct client top-up disabled",
            code: "USE_STRIPE_CHECKOUT",
            message:
              "Direct credit addition without payment verification is disabled for security. Please initiate a checkout session via /api/billing/checkout to purchase credits through Stripe.",
            checkoutEndpoint: "/api/billing/checkout",
          },
          { status: 403 }
        );
      }
    }

    let body: any = {};
    try {
      body = await request.json();
    } catch {}

    const amount = CreditRepository.roundCents(Number(body.amount));
    const targetUserId = body.userId || (authUser ? authUser.id : null);
    const description =
      body.description || (isInternalAuthorized ? "Internal system credit grant" : "Admin credit grant");

    if (!targetUserId) {
      return NextResponse.json(
        {
          success: false,
          error: "Missing userId",
          message: "Target userId is required for credit allocation.",
        },
        { status: 400 }
      );
    }

    if (isNaN(amount) || amount <= 0) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid amount",
          message: "Top-up amount must be a positive number",
        },
        { status: 400 }
      );
    }

    const newBalance = await CreditRepository.addCredits(targetUserId, amount, description);
    const resolvedBalanceUsd = typeof newBalance === "number" ? newBalance : newBalance.balanceAfter;

    return NextResponse.json({
      success: true,
      message: `Successfully credited $${amount.toFixed(2)} to account`,
      data: {
        userId: targetUserId,
        newBalanceUsd: resolvedBalanceUsd,
        addedAmountUsd: amount,
        currency: "USD",
        authorizedBy: isInternalAuthorized ? "system:internal" : authUser!.id,
      },
    });
  } catch (error: any) {
    console.error("[API POST /api/credits] Error:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Failed to add credits",
        details: error?.message,
      },
      { status: 500 }
    );
  }
}

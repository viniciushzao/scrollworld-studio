/**
 * Admin Approvals Management Endpoint
 * Endpoint: /api/admin/approvals
 * 
 * RBAC Protected (ADMIN role strictly required).
 * Allows administrators to list pending decisions and approve or reject actions.
 * Automatically dispatches Nodemailer email when actionType === 'EMAIL_DISPATCH' and status === 'APPROVED'.
 */

import { NextRequest, NextResponse } from "next/server";
import { CommercialRepository } from "@/lib/db/commercial-repository";
import { authenticateUserFromRequest } from "@/lib/security/auth";
import { smtpMailer } from "@/services/email/smtp-mailer";
import { DomainMailService } from "@/services/mail/domain-mail.service";
import { DomainMailRepository } from "@/lib/db/domain-mail-repository";
import { getConfiguredMailDomain } from "@/services/mail/mail-security.service";

export const dynamic = "force-dynamic";

async function verifyAdminAuth(request: NextRequest): Promise<{ authorized: boolean; response?: NextResponse }> {
  const authUser = await authenticateUserFromRequest(request.headers, (request as any).cookies);

  if (!authUser || authUser.role === "GUEST") {
    return {
      authorized: false,
      response: NextResponse.json(
        {
          success: false,
          error: "Unauthorized",
          code: "AUTH_REQUIRED",
          message: "Authentication required to access admin approvals.",
        },
        { status: 401 }
      ),
    };
  }

  if (authUser.role !== "ADMIN") {
    return {
      authorized: false,
      response: NextResponse.json(
        {
          success: false,
          error: "Forbidden",
          code: "ADMIN_REQUIRED",
          message: "Access restricted to administrators.",
        },
        { status: 403 }
      ),
    };
  }

  return { authorized: true };
}

export async function GET(request: NextRequest) {
  const authCheck = await verifyAdminAuth(request);
  if (!authCheck.authorized) {
    return authCheck.response!;
  }

  try {
    const { searchParams } = new URL(request.url);
    const filter = searchParams.get("filter") || "pending";

    const approvals = await CommercialRepository.getPendingApprovals();

    return NextResponse.json({
      success: true,
      data: approvals,
    });
  } catch (error: any) {
    console.error("[Approvals Query Error]:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Internal Server Error",
        message: "Failed to retrieve approvals.",
      },
      { status: 500 }
    );
  }
}

async function handleApprovalUpdate(request: NextRequest) {
  const authCheck = await verifyAdminAuth(request);
  if (!authCheck.authorized) {
    return authCheck.response!;
  }

  try {
    let body: any;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid JSON",
          message: "Request body must be a valid JSON object.",
        },
        { status: 400 }
      );
    }

    const approvalId = body.id || body.approvalId;
    const status = body.status;

    if (!approvalId || typeof approvalId !== "string") {
      return NextResponse.json(
        {
          success: false,
          error: "Validation Error",
          message: "Field 'id' or 'approvalId' is required.",
        },
        { status: 400 }
      );
    }

    if (status !== "APPROVED" && status !== "REJECTED") {
      return NextResponse.json(
        {
          success: false,
          error: "Validation Error",
          message: "Status must be either 'APPROVED' or 'REJECTED'.",
        },
        { status: 400 }
      );
    }

    const existingApproval = await CommercialRepository.getApprovalById(approvalId);
    if (!existingApproval) {
      return NextResponse.json(
        {
          success: false,
          error: "Not Found",
          message: `Approval with id '${approvalId}' does not exist.`,
        },
        { status: 404 }
      );
    }

    // Guard against race conditions and replay attacks (double-approval / double email send)
    if (existingApproval.status !== "PENDING") {
      return NextResponse.json(
        {
          success: false,
          error: "Conflict",
          code: "ALREADY_DECIDED",
          message: `Approval with id '${approvalId}' has already been decided (${existingApproval.status}).`,
        },
        { status: 409 }
      );
    }

    const updatedApproval = await CommercialRepository.updateApprovalStatus(
      approvalId,
      status,
      new Date()
    );

    let emailResult: any = null;

    // Disparar envio de e-mail se aprovado e ação for EMAIL_DISPATCH ou OUTBOUND_PROPOSAL
    const isEmailApproval =
      existingApproval.actionType === "EMAIL_DISPATCH" ||
      existingApproval.actionType === "OUTBOUND_PROPOSAL";

    if (status === "APPROVED" && isEmailApproval) {
      let payload = existingApproval.payloadJson || {};
      if (typeof payload === "string") {
        try {
          payload = JSON.parse(payload);
        } catch {
          payload = {};
        }
      }

      const to = payload.to || payload.recipient || payload.email || payload.emailContato;
      const subject = payload.subject || payload.assuntoProposta || existingApproval.title;
      const html = payload.html || payload.bodyHtml;
      const text = payload.text || payload.bodyText || payload.body || payload.corpoProposta;

      if (to && subject) {
        const useBrevoDomainMail =
          (process.env.NODE_ENV === "production" ||
            process.env.MAIL_FORCE_BREVO_APPROVALS === "true") &&
          Boolean(process.env.BREVO_API_KEY && !process.env.BREVO_API_KEY.startsWith("xkeysib-..."));

        if (useBrevoDomainMail) {
          await DomainMailRepository.ensureDefaultMailboxes();
          const defaultFrom =
            process.env.OUTBOUND_FROM_EMAIL || `commercial@${getConfiguredMailDomain()}`;
          emailResult = await DomainMailService.sendEmail({
            fromAddress: defaultFrom,
            toEmail: String(to),
            subject: String(subject),
            textBody: String(text || subject),
            htmlBody: typeof html === "string" ? html : undefined,
            source: "OUTBOUND_AGENT",
          });
        } else {
          emailResult = await smtpMailer.sendMail({
            to,
            subject,
            html,
            text,
          });
        }
      } else {
        emailResult = {
          success: false,
          error: "Missing recipient (to) or subject in approval payloadJson.",
        };
      }
    }

    return NextResponse.json({
      success: true,
      data: updatedApproval,
      emailDispatched: status === "APPROVED" && existingApproval.actionType === "EMAIL_DISPATCH",
      emailResult,
    });
  } catch (error: any) {
    console.error("[Approval Update Error]:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Internal Server Error",
        message: "Failed to update approval status.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  return handleApprovalUpdate(request);
}

export async function PATCH(request: NextRequest) {
  return handleApprovalUpdate(request);
}

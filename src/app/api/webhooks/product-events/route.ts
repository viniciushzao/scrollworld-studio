/**
 * Webhook Ingestion Endpoint for Product Events
 * Endpoint: POST /api/webhooks/product-events
 * 
 * Ingests user and system activity events into the autonomous product event queue.
 */

import { NextRequest, NextResponse } from "next/server";
import { CommercialRepository } from "@/lib/db/commercial-repository";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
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

    if (!body || typeof body !== "object") {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid Body",
          message: "Request body must be an object.",
        },
        { status: 400 }
      );
    }

    const { eventName, userId, userEmail, companyDomain, metadataJson, metadata } = body;

    if (!eventName || typeof eventName !== "string" || eventName.trim() === "") {
      return NextResponse.json(
        {
          success: false,
          error: "Validation Error",
          message: "Field 'eventName' is required and must be a non-empty string.",
        },
        { status: 400 }
      );
    }

    let derivedDomain = typeof companyDomain === "string" ? companyDomain.trim() : null;
    if (!derivedDomain && typeof userEmail === "string" && userEmail.includes("@")) {
      const parts = userEmail.trim().split("@");
      const domain = parts[1]?.toLowerCase();
      const genericDomains = ["gmail.com", "yahoo.com", "hotmail.com", "outlook.com", "icloud.com", "live.com", "mail.com"];
      if (domain && !genericDomains.includes(domain) && domain.includes(".")) {
        derivedDomain = domain;
      }
    }

    const event = await CommercialRepository.createProductEvent({
      eventName: eventName.trim(),
      userId: typeof userId === "string" ? userId : null,
      userEmail: typeof userEmail === "string" ? userEmail : null,
      companyDomain: derivedDomain,
      metadataJson: metadataJson !== undefined ? metadataJson : metadata !== undefined ? metadata : null,
    });

    return NextResponse.json(
      {
        success: true,
        data: event,
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error("[Product Events Webhook Error]:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Internal Server Error",
        message: "Failed to record product event in queue.",
      },
      { status: 500 }
    );
  }
}

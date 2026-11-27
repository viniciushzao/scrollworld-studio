import Stripe from "stripe";
import { GET as meHandler } from "@/app/api/auth/me/route";
import { GET as exportDataHandler } from "@/app/api/auth/export/route";
import { POST as loginHandler } from "@/app/api/auth/login/route";
import { POST as registerHandler } from "@/app/api/auth/register/route";
import { POST as checkoutHandler } from "@/app/api/billing/checkout/route";
import {
  DELETE as projectDeleteHandler,
  GET as projectGetHandler,
  PUT as projectPutHandler,
} from "@/app/api/projects/[id]/route";
import { GET as renderGetHandler } from "@/app/api/render/[id]/route";
import { GET as sseGetHandler } from "@/app/api/sse/[id]/route";
import { POST as uploadPostHandler } from "@/app/api/upload/route";
import { POST as brevoWebhookHandler } from "@/app/api/webhooks/brevo/route";
import { POST as stripeWebhookHandler } from "@/app/api/webhooks/stripe/route";
import { CreditRepository, ProjectRepository, WebhookRepository } from "@/lib/db/repository";
import { UserRepository } from "@/lib/db/user-repository";
import { middleware } from "@/middleware";
import {
  buildJsonRequest,
  configureSecurityTestEnv,
  createSyntheticActor,
  readJsonBody,
  recordCheck,
  sanitizeAllState,
  SubcaseResult,
  summarizeVector,
  VectorSummary,
} from "./harness";

async function testVector2BolaBfla(): Promise<VectorSummary> {
  sanitizeAllState();
  const subcases: SubcaseResult[] = [];
  const pendingActor = await createSyntheticActor({
    id: "sec13_v2_pending",
    email: "sec13.pending@orbitflow.space",
    name: "Pending Actor",
    role: "CREATOR",
    status: "PENDENTE",
    balanceUsd: 0,
  });
  const actorA = await createSyntheticActor({
    id: "sec13_v2_actorA",
    email: "sec13.actorA@orbitflow.space",
    name: "Actor A",
    role: "CREATOR",
    status: "ATIVO",
  });
  const actorB = await createSyntheticActor({
    id: "sec13_v2_actorB",
    email: "sec13.actorB@orbitflow.space",
    name: "Actor B",
    role: "CREATOR",
    status: "ATIVO",
  });
  const projB = await ProjectRepository.create(
    { title: "Actor B Private World", creationMode: "prompt", artStyle: "hyper-realistic", cameraMotion: "forward-dive", aspectRatio: "16:9", dampingFactor: 0.18, lingerFactor: 0.3, scrollSensitivity: 1, enableAudio: false },
    actorB.id
  );

  // 2.1 Anonymous block across protected endpoints via middleware
  const anonUrls = ["http://localhost:3000/api/projects", "http://localhost:3000/api/credits", "http://localhost:3000/api/admin/commercial"];
  const anonStatuses = await Promise.all(anonUrls.map(async (u) => (await middleware(buildJsonRequest(u, "GET"))).status));
  subcases.push(
    recordCheck(2, "1", "Anonymous deny-by-default on protected endpoints", anonStatuses.every((s) => s === 401), "All return 401", `statuses=[${anonStatuses.join(",")}]`)
  );

  // 2.2 PENDENTE account guard
  const mwPending = await middleware(
    buildJsonRequest("http://localhost:3000/api/projects", "GET", undefined, { cookie: `authjs.session-token=${pendingActor.token}` })
  );
  const uploadPending = await uploadPostHandler(
    buildJsonRequest("http://localhost:3000/api/upload", "POST", undefined, { cookie: `authjs.session-token=${pendingActor.token}` })
  );
  subcases.push(
    recordCheck(2, "2", "Unverified PENDENTE user blocked (403 EMAIL_NOT_VERIFIED)", mwPending.status === 403 && uploadPending.status === 403, "Both return 403", `mw=${mwPending.status}, upload=${uploadPending.status}`)
  );

  // 2.3 Horizontal BOLA across project, render, and SSE routes
  const headersA = { cookie: `authjs.session-token=${actorA.token}` };
  const ctxB = { params: Promise.resolve({ id: projB.id }) };
  const bolaGet = await projectGetHandler(buildJsonRequest(`http://localhost:3000/api/projects/${projB.id}`, "GET", undefined, headersA), ctxB);
  const bolaPut = await projectPutHandler(buildJsonRequest(`http://localhost:3000/api/projects/${projB.id}`, "PUT", { title: "Tampered" }, headersA), ctxB);
  const bolaDel = await projectDeleteHandler(buildJsonRequest(`http://localhost:3000/api/projects/${projB.id}`, "DELETE", undefined, headersA), ctxB);
  const bolaRender = await renderGetHandler(buildJsonRequest(`http://localhost:3000/api/render/${projB.id}`, "GET", undefined, headersA), ctxB);
  const bolaSse = await sseGetHandler(buildJsonRequest(`http://localhost:3000/api/sse/${projB.id}`, "GET", undefined, headersA), ctxB);
  const bolaStatuses = [bolaGet.status, bolaPut.status, bolaDel.status, bolaRender.status, bolaSse.status];
  subcases.push(
    recordCheck(2, "3", "Horizontal BOLA isolated (GET/PUT/DELETE/RENDER/SSE)", bolaStatuses.every((s) => s === 403), "All return 403 Forbidden", `statuses=[${bolaStatuses.join(",")}]`)
  );

  // 2.4 Vertical BFLA against admin endpoints
  const adminPaths = ["/api/admin/commercial", "/api/admin/approvals", "/api/analytics/funnel"];
  const vStatuses = await Promise.all(adminPaths.map(async (p) => (await middleware(buildJsonRequest(`http://localhost:3000${p}`, "GET", undefined, headersA))).status));
  subcases.push(
    recordCheck(2, "4", "Vertical BFLA blocks CREATOR from ADMIN routes", vStatuses.every((s) => s === 403), "All return 403 Forbidden", `statuses=[${vStatuses.join(",")}]`)
  );

  // 2.5 DTO scrubbing on /api/auth/me and /api/auth/export
  const meRaw = await (await meHandler(buildJsonRequest("http://localhost:3000/api/auth/me", "GET", undefined, headersA))).text();
  const expRaw = await (await exportDataHandler(buildJsonRequest("http://localhost:3000/api/auth/export", "GET", undefined, headersA))).text();
  const cleanDto = !meRaw.includes("password") && !meRaw.includes("access_token") && !expRaw.includes("passwordHash") && !expRaw.includes("access_token");
  subcases.push(
    recordCheck(2, "5", "DTO omits credentials/hashes on /me and /export", cleanDto, "Zero passwordHash or access_token keys", `clean=${cleanDto}`)
  );

  sanitizeAllState();
  return summarizeVector(2, "BOLA & BFLA Authorization", subcases);
}

async function testVector4WebhookEntitlement(): Promise<VectorSummary> {
  sanitizeAllState();
  const subcases: SubcaseResult[] = [];
  const proUser = await createSyntheticActor({
    id: "sec13_v4_pro",
    email: "sec13.pro@orbitflow.space",
    name: "Pro Subscriber",
    role: "PRO",
    status: "ATIVO",
    balanceUsd: 10,
  });
  await UserRepository.updateStripeCustomerId(proUser.id, "cus_sec13_v4");

  const refundEventPayload = JSON.stringify({
    id: "evt_sec13_refund_1",
    object: "event",
    type: "charge.refunded",
    data: {
      object: {
        id: "ch_sec13_1",
        object: "charge",
        customer: "cus_sec13_v4",
        amount: 5000,
        amount_refunded: 5000,
        refunded: true,
        invoice: "in_sec13_sub_1",
        refunds: { data: [{ id: "re_sec13_1", amount: 5000 }] },
      },
    },
  });

  // 4.1 Invalid signature / token rejection
  const badStripe = await stripeWebhookHandler(
    buildJsonRequest("http://localhost:3000/api/webhooks/stripe", "POST", refundEventPayload, { "stripe-signature": "t=1700000000,v1=deadbeef" })
  );
  const badBrevo = await brevoWebhookHandler(
    buildJsonRequest("http://localhost:3000/api/webhooks/brevo", "POST", { event: "delivered", email: proUser.email }, { "x-brevo-webhook-secret": "wrong" })
  );
  const balAfterBad = await CreditRepository.getBalance(proUser.id);
  subcases.push(
    recordCheck(4, "1", "Unauthenticated webhooks rejected without DB mutation", badStripe.status === 400 && badBrevo.status === 401 && balAfterBad === 10, "Stripe=400, Brevo=401, bal=10", `stripe=${badStripe.status}, brevo=${badBrevo.status}, bal=${balAfterBad}`)
  );

  // 4.2 Signed Stripe charge.refunded -> block deficit, downgrade PRO -> CREATOR, replay idempotent
  const sig = Stripe.webhooks.generateTestHeaderString({
    payload: refundEventPayload,
    secret: process.env.STRIPE_WEBHOOK_SECRET || "",
  });
  const ok1 = await readJsonBody(
    await stripeWebhookHandler(buildJsonRequest("http://localhost:3000/api/webhooks/stripe", "POST", refundEventPayload, { "stripe-signature": sig }))
  );
  const ok2 = await readJsonBody(
    await stripeWebhookHandler(buildJsonRequest("http://localhost:3000/api/webhooks/stripe", "POST", refundEventPayload, { "stripe-signature": sig }))
  );
  const updatedUser = await UserRepository.findById(proUser.id);
  const downgradedAndBlocked =
    ok1.alreadyProcessed === false &&
    ok2.alreadyProcessed === true &&
    updatedUser?.status === "BLOQUEADO" &&
    updatedUser?.role === "CREATOR";
  subcases.push(
    recordCheck(4, "2", "Signed Stripe refund blocks deficit, downgrades PRO, and stops replay", downgradedAndBlocked, "alreadyProcessed: false->true, status=BLOQUEADO, role=CREATOR", `replay=${String(ok2.alreadyProcessed)}, status=${String(updatedUser?.status)}, role=${String(updatedUser?.role)}`)
  );

  // 4.3 Brevo webhook replay idempotency & DB status check
  const brevoSecret = process.env.BREVO_WEBHOOK_SECRET || "";
  const brevoPayload = { event: "delivered", email: proUser.email, "message-id": "<sec13-brevo-replay@orbitflow.space>" };
  await brevoWebhookHandler(buildJsonRequest("http://localhost:3000/api/webhooks/brevo", "POST", brevoPayload, { "x-brevo-webhook-secret": brevoSecret }));
  const brevo2 = await readJsonBody(
    await brevoWebhookHandler(buildJsonRequest("http://localhost:3000/api/webhooks/brevo", "POST", brevoPayload, { "x-brevo-webhook-secret": brevoSecret }))
  );
  const secondResult = Array.isArray(brevo2.results) ? (brevo2.results[0] as { status?: string }) : undefined;
  const markedProcessed = await WebhookRepository.isEventProcessed("brevo", "delivered_<sec13-brevo-replay@orbitflow.space>");
  subcases.push(
    recordCheck(4, "3", "Brevo webhook marks PROCESSED and returns already_processed on replay", secondResult?.status === "already_processed" && markedProcessed, "status='already_processed' and isEventProcessed=true", `replayStatus=${String(secondResult?.status)}, isProcessed=${markedProcessed}`)
  );

  // 4.4 Existing PRO/ATIVO JWT immediately blocked post-refund
  const postRefundMw = await middleware(
    buildJsonRequest("http://localhost:3000/api/projects", "GET", undefined, { cookie: `authjs.session-token=${proUser.token}` })
  );
  subcases.push(
    recordCheck(4, "4", "Pre-refund JWT rejected immediately after charge.refunded", postRefundMw.status === 403 || postRefundMw.status === 401, "HTTP 401/403 on next request", `middleware status=${postRefundMw.status} (stateless JWT remains ATIVO/PRO)`)
  );

  sanitizeAllState();
  return summarizeVector(4, "Webhook & Entitlement Desync", subcases);
}

async function testVector9ClientBypass(): Promise<VectorSummary> {
  sanitizeAllState();
  const subcases: SubcaseResult[] = [];

  // 9.1 Header spoofing stripped in middleware
  const spoofMw = await middleware(
    buildJsonRequest("http://localhost:3000/api/admin/commercial", "GET", undefined, {
      "x-user-id": "usr_spoof_admin",
      "x-user-role": "ADMIN",
      "x-user-status": "ATIVO",
    })
  );
  subcases.push(
    recordCheck(9, "1", "Edge middleware strips spoofed x-user-* headers", spoofMw.status === 401, "HTTP 401 AUTH_REQUIRED", `status=${spoofMw.status}`)
  );

  // 9.2 Disabled demo & magic-link login shortcuts
  const demoBody = await readJsonBody(
    await loginHandler(buildJsonRequest("http://localhost:3000/api/auth/login", "POST", { mode: "demo", role: "ADMIN" }))
  );
  const magicRes = await loginHandler(
    buildJsonRequest("http://localhost:3000/api/auth/login", "POST", { mode: "magic-link", email: "a@orbitflow.space" })
  );
  subcases.push(
    recordCheck(9, "2", "Demo and magic-link bypass modes strictly disabled", demoBody.code === "DEMO_MODE_DISABLED" && magicRes.status === 400, "demo=DEMO_MODE_DISABLED, magic=400", `demo=${String(demoBody.code)}, magic=${magicRes.status}`)
  );

  // 9.3 Mass assignment prevention on register & billing checkout
  const regRes = await registerHandler(
    buildJsonRequest("http://localhost:3000/api/auth/register", "POST", {
      name: "Mass Assign",
      email: "sec13.mass@orbitflow.space",
      password: "Sec13ValidPassword!2026",
      confirmPassword: "Sec13ValidPassword!2026",
      termsAccepted: true,
      role: "ADMIN",
      status: "ATIVO",
      initialBalance: 9999,
    })
  );
  const regBody = await readJsonBody(regRes);
  const regUser = regBody.user as { role?: string; status?: string } | undefined;
  const creator = await createSyntheticActor({
    id: "sec13_v9_creator",
    email: "sec13.checkout@orbitflow.space",
    name: "Checkout Free",
    role: "CREATOR",
    status: "ATIVO",
  });
  const badPlanRes = await checkoutHandler(
    buildJsonRequest(
      "http://localhost:3000/api/billing/checkout",
      "POST",
      { planId: "free-pro-hack", price: 0, credits: 99999 },
      { cookie: `authjs.session-token=${creator.token}` }
    )
  );
  const massPrevented = regRes.status === 201 && regUser?.role === "CREATOR" && regUser?.status === "PENDENTE" && regBody.initialBalance === 0 && badPlanRes.status === 400;
  subcases.push(
    recordCheck(9, "3", "Mass assignment ignored on register and billing checkout", massPrevented, "role=CREATOR, status=PENDENTE, balance=0, checkout=400", `role=${String(regUser?.role)}, status=${String(regUser?.status)}, bal=${String(regBody.initialBalance)}, checkout=${badPlanRes.status}`)
  );

  sanitizeAllState();
  return summarizeVector(9, "Client-Side Bypass & Mass Assignment", subcases);
}

export async function runAccessBillingVectors(): Promise<VectorSummary[]> {
  configureSecurityTestEnv();
  return [
    await testVector2BolaBfla(),
    await testVector4WebhookEntitlement(),
    await testVector9ClientBypass(),
  ];
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("/vectors-access-billing.test.ts")) {
  runAccessBillingVectors().catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
}

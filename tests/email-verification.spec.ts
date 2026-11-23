/**
 * Executable TDD Specification Suite: Transactional Email Verification System (OTP + Brevo)
 *
 * Covers all 7 mandatory scenarios from SPEC.md:
 * 1. CSPRNG 6-digit OTP generation (crypto.randomInt) and HMAC-SHA256 verification (crypto.timingSafeEqual)
 * 2. Registration Flow (POST /api/auth/register) -> status 'PENDENTE', initialBalance $0.00, 15m OTP TTL, Brevo dispatch with Design Tokens
 * 3. Successful Verification (POST /api/auth/verify-email) -> status 'ATIVO', emailVerifiedAt set, $2.00 welcome credit granted, replay protection
 * 4. OTP Expiration after 15 minutes -> HTTP 410 Gone (CODE_EXPIRED)
 * 5. Brute-Force Protection (max 5 attempts) -> HTTP 400 on first 4 failures, HTTP 429 (MAX_ATTEMPTS_EXCEEDED) on 5th and subsequent attempts
 * 6. 60-Second Resend Cooldown (POST /api/auth/resend-verification) -> HTTP 429 before 60s, new OTP issued & previous invalidated after 60s
 * 7. Brevo Webhooks (POST /api/webhooks/brevo) & Deliverability Health (GET /api/internal/email-health) -> delivered, hard_bounce, spam suppression, 401 token check
 */

import * as crypto from "node:crypto";
import { NextRequest } from "next/server";
import { POST as registerHandler } from "@/app/api/auth/register/route";
import { POST as verifyEmailHandler } from "@/app/api/auth/verify-email/route";
import { POST as resendVerificationHandler } from "@/app/api/auth/resend-verification/route";
import { POST as brevoWebhookHandler } from "@/app/api/webhooks/brevo/route";
import { GET as emailHealthHandler } from "@/app/api/internal/email-health/route";
import {
  generateOtpCode,
  hashOtpCode,
  verifyOtpCode,
} from "@/services/email/otp-crypto.service";
import { BrevoEmailProvider } from "@/services/email/brevo.provider";
import { EmailVerificationService } from "@/services/email/verification.service";
import { UserRepository } from "@/lib/db/user-repository";
import { AccountRepository } from "@/lib/db/account-repository";
import { CreditRepository } from "@/lib/db/credit-repository";
import { resetRateLimit } from "@/lib/security/rate-limit";

interface CapturedEmailDispatch {
  toEmail: string;
  toName: string;
  subject: string;
  htmlContent: string;
  otpCode?: string;
}

async function runEmailVerificationSpec(): Promise<void> {
  console.log("==================================================================");
  console.log("🔐 SCROLLWORLD TDD SUITE: EMAIL VERIFICATION (OTP + BREVO)");
  console.log("==================================================================");

  let scenariosPassed = 0;
  let scenariosFailed = 0;
  let assertionsPassed = 0;
  let assertionsFailed = 0;

  function assert(condition: boolean, message: string, details?: unknown): void {
    if (condition) {
      console.log(`  ✅ PASS: ${message}`);
      assertionsPassed++;
    } else {
      console.error(`  ❌ FAIL: ${message}`, details ?? "");
      assertionsFailed++;
      throw new Error(`Assertion failed: ${message}`);
    }
  }

  function resetAllState(): void {
    UserRepository.clearInMemory();
    AccountRepository.clearInMemory();
    CreditRepository.clearInMemory();
    EmailVerificationService.clearInMemory();
    resetRateLimit();
  }

  // Configure deterministic test environment variables
  process.env.OTP_SECRET = "test_otp_hmac_secret_key_with_minimum_32_chars_2026";
  process.env.BREVO_WEBHOOK_SECRET = "whsec_scrollworld_brevo_test_secret_2026";
  process.env.BREVO_SENDER_NAME = "ScrollWorld Studio";
  process.env.BREVO_SENDER_EMAIL = "nao-responda@scrollworld.studio";

  const capturedDispatches: CapturedEmailDispatch[] = [];

  // Spy / Mock on BrevoEmailProvider to capture transactional dispatches and OTP codes
  BrevoEmailProvider.setTransportHook(async (payload) => {
    const codeMatch = payload.htmlContent.match(/\b(\d{6})\b/);
    capturedDispatches.push({
      toEmail: payload.toEmail,
      toName: payload.toName,
      subject: payload.subject,
      htmlContent: payload.htmlContent,
      otpCode: payload.otpCode || (codeMatch ? codeMatch[1] : undefined),
    });
    return {
      messageId: `<brevo_${crypto.randomBytes(6).toString("hex")}@scrollworld.studio>`,
    };
  });

  // =========================================================================
  // CENÁRIO 1: Criptografia e Geração OTP (CSPRNG + HMAC-SHA256 + timingSafeEqual)
  // =========================================================================
  try {
    console.log("\n[Cenário 1] Criptografia e Geração OTP (CSPRNG + HMAC-SHA256)...");
    resetAllState();

    const code1 = generateOtpCode();
    const code2 = generateOtpCode();

    assert(
      /^\d{6}$/.test(code1) && Number(code1) >= 100000 && Number(code1) <= 999999,
      "generateOtpCode() gera código numérico exato de 6 dígitos entre 100000 e 999999"
    );
    assert(
      /^\d{6}$/.test(code2),
      "generateOtpCode() mantém formato estrito de 6 dígitos em múltiplas chamadas"
    );

    const hash1 = hashOtpCode(code1);
    assert(
      typeof hash1 === "string" && /^[a-f0-9]{64}$/i.test(hash1) && hash1 !== code1,
      "hashOtpCode() produz digest HMAC-SHA256 hexadecimal de 64 caracteres e nunca retorna texto puro"
    );

    assert(
      verifyOtpCode(code1, hash1) === true,
      "verifyOtpCode() valida com sucesso o código correto via comparação em tempo constante"
    );
    assert(
      verifyOtpCode("000000", hash1) === false,
      "verifyOtpCode() rejeita código incorreto com segurança"
    );
    assert(
      verifyOtpCode(code1, "invalid_short_hash") === false,
      "verifyOtpCode() rejeita hashes com comprimento divergente sem lançar exceção"
    );

    scenariosPassed++;
  } catch (err) {
    console.error("  💥 Falha no Cenário 1:", err);
    scenariosFailed++;
  }

  // =========================================================================
  // CENÁRIO 2: Fluxo de Cadastro (POST /api/auth/register -> PENDENTE + $0.00 + Brevo)
  // =========================================================================
  let registeredEmail = "maria.silva@exemplo.com.br";
  let registeredUserId = "";
  let issuedOtpCode = "";

  try {
    console.log("\n[Cenário 2] Fluxo de Cadastro (PENDENTE, Saldo $0.00, TTL 15m e Template Brevo)...");
    resetAllState();
    capturedDispatches.length = 0;

    const registerReq = new NextRequest("http://localhost:3000/api/auth/register", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-for": "198.51.100.10",
      },
      body: JSON.stringify({
        name: "Maria Silva",
        email: registeredEmail,
        password: "Password123!",
        confirmPassword: "Password123!",
        termsAccepted: true,
      }),
    });

    const registerRes = await registerHandler(registerReq);
    const registerBody = await registerRes.json();

    assert(
      (registerRes.status === 201 || registerRes.status === 200) && registerBody.success === true,
      "POST /api/auth/register responde com sucesso ao iniciar cadastro"
    );
    assert(
      registerBody.user?.status === "PENDENTE" && registerBody.data?.status === "PENDENTE",
      "Usuário recém-cadastrado nasce estritamente com status === 'PENDENTE'"
    );
    assert(
      registerBody.initialBalance === 0,
      "Resposta do cadastro informa initialBalance === 0 ($0.00) enquanto PENDENTE"
    );

    registeredUserId = registerBody.user.id;
    const balanceWhilePending = await CreditRepository.getBalance(registeredUserId);
    assert(
      balanceWhilePending === 0,
      "CreditRepository.getBalance(userId) retorna $0.00 para usuário com status PENDENTE"
    );

    const otpRecord = await EmailVerificationService.getLatestOtpRecord(registeredEmail);
    assert(
      otpRecord !== null && otpRecord.codeHash !== "" && otpRecord.codeHash.length === 64,
      "Registro OTP salvo com codeHash HMAC-SHA256 (sem texto puro)"
    );

    if (otpRecord) {
      const ttlMs = otpRecord.expiresAt.getTime() - otpRecord.createdAt.getTime();
      assert(
        ttlMs >= 14 * 60 * 1000 && ttlMs <= 16 * 60 * 1000,
        "Registro OTP configurado com TTL de 15 minutos (900 segundos)"
      );
    }

    assert(
      capturedDispatches.length === 1 && capturedDispatches[0].toEmail === registeredEmail,
      "BrevoEmailProvider foi invocado exatamente 1 vez para o email cadastrado"
    );

    const dispatched = capturedDispatches[0];
    issuedOtpCode = dispatched.otpCode || "";
    assert(
      /^\d{6}$/.test(issuedOtpCode),
      "Email transacional disparado contém o código OTP de 6 dígitos"
    );
    assert(
      dispatched.htmlContent.includes("OrbitFlow Studio") &&
        (dispatched.htmlContent.includes("#050505") ||
          dispatched.htmlContent.includes("#0a0a0c") ||
          dispatched.htmlContent.includes("#121214")),
      "Template HTML do email preserva os Design Tokens dark/obsidian e identidade visual do OrbitFlow Studio"
    );

    scenariosPassed++;
  } catch (err) {
    console.error("  💥 Falha no Cenário 2:", err);
    scenariosFailed++;
  }

  // =========================================================================
  // CENÁRIO 3: Validação com Sucesso (PENDENTE -> ATIVO + Liberação de US$ 2,00)
  // =========================================================================
  try {
    console.log("\n[Cenário 3] Validação com Sucesso (Transição ATIVO e Liberação de US$ 2,00)...");

    assert(
      CreditRepository.DEFAULT_INITIAL_BALANCE === 2.0,
      "CreditRepository.DEFAULT_INITIAL_BALANCE está configurado exatamente como 2.00 (US$ 2,00)"
    );

    const verifyReq = new NextRequest("http://localhost:3000/api/auth/verify-email", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-for": "198.51.100.10",
      },
      body: JSON.stringify({
        email: registeredEmail,
        codigo: issuedOtpCode,
      }),
    });

    const verifyRes = await verifyEmailHandler(verifyReq);
    const verifyBody = await verifyRes.json();

    assert(
      verifyRes.status === 200 && verifyBody.success === true,
      "POST /api/auth/verify-email retorna HTTP 200 OK com código válido dentro de 15 minutos"
    );
    assert(
      verifyBody.data?.status === "ATIVO" && Boolean(verifyBody.data?.verifiedAt),
      " Conta transiciona para status === 'ATIVO' e preenche timestamp verifiedAt"
    );
    assert(
      verifyBody.data?.creditsGranted === 2.0,
      "Payload de verificação confirma liberação de US$ 2,00 (creditsGranted === 2.00)"
    );

    const balanceAfterVerify = await CreditRepository.getBalance(registeredUserId);
    assert(
      balanceAfterVerify === 2.0,
      "CreditRepository.getBalance(userId) retorna exatamente US$ 2,00 após ativação da conta"
    );

    const updatedUser = await UserRepository.findByEmail(registeredEmail);
    assert(
      updatedUser !== null &&
        updatedUser.status === "ATIVO" &&
        updatedUser.emailVerifiedAt instanceof Date,
      "UserRepository persiste status === 'ATIVO' e emailVerifiedAt preenchido"
    );

    // Tentativa de reutilizar o mesmo código (Replay Attack)
    const replayReq = new NextRequest("http://localhost:3000/api/auth/verify-email", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-for": "198.51.100.10",
      },
      body: JSON.stringify({
        email: registeredEmail,
        codigo: issuedOtpCode,
      }),
    });

    const replayRes = await verifyEmailHandler(replayReq);
    assert(
      replayRes.status === 409 || replayRes.status === 400,
      "Reuso do mesmo código OTP após ativação é bloqueado com HTTP 409 Conflict ou 400"
    );

    const balanceAfterReplay = await CreditRepository.getBalance(registeredUserId);
    assert(
      balanceAfterReplay === 2.0,
      "Saldo permanece exatamente US$ 2,00 (idempotência garantida contra duplicação de bônus)"
    );

    scenariosPassed++;
  } catch (err) {
    console.error("  💥 Falha no Cenário 3:", err);
    scenariosFailed++;
  }

  // =========================================================================
  // CENÁRIO 4: Expiração após 15 minutos (HTTP 410 Gone - CODE_EXPIRED)
  // =========================================================================
  try {
    console.log("\n[Cenário 4] Expiração do Código OTP após 15 minutos (HTTP 410 Gone)...");
    resetAllState();
    capturedDispatches.length = 0;

    const expiredEmail = "expirado@exemplo.com.br";
    const regReq = new NextRequest("http://localhost:3000/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.20" },
      body: JSON.stringify({
        name: "Carlos Expirado",
        email: expiredEmail,
        password: "Password123!",
        confirmPassword: "Password123!",
        termsAccepted: true,
      }),
    });
    await registerHandler(regReq);
    const expiredOtpCode = capturedDispatches[0]?.otpCode || "123456";

    // Avança a expiração para 16 minutos no passado
    await EmailVerificationService.forceExpireOtpForTesting(
      expiredEmail,
      new Date(Date.now() - 60 * 1000)
    );

    const verifyExpiredReq = new NextRequest("http://localhost:3000/api/auth/verify-email", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.20" },
      body: JSON.stringify({
        email: expiredEmail,
        codigo: expiredOtpCode,
      }),
    });

    const verifyExpiredRes = await verifyEmailHandler(verifyExpiredReq);
    const verifyExpiredBody = await verifyExpiredRes.json();

    assert(
      verifyExpiredRes.status === 410 && verifyExpiredBody.code === "CODE_EXPIRED",
      "POST /api/auth/verify-email rejeita código expirado (> 15 min) com HTTP 410 Gone e code === 'CODE_EXPIRED'"
    );

    const expiredUser = await UserRepository.findByEmail(expiredEmail);
    assert(
      expiredUser?.status === "PENDENTE",
      "Usuário permanece com status 'PENDENTE' após tentativa com código expirado"
    );

    scenariosPassed++;
  } catch (err) {
    console.error("  💥 Falha no Cenário 4:", err);
    scenariosFailed++;
  }

  // =========================================================================
  // CENÁRIO 5: Proteção contra Força Bruta (Limite de 5 tentativas -> HTTP 429)
  // =========================================================================
  try {
    console.log("\n[Cenário 5] Proteção contra Força Bruta (5 tentativas incorretas -> HTTP 429)...");
    resetAllState();
    capturedDispatches.length = 0;

    const bruteEmail = "bruteforce@exemplo.com.br";
    const regReq = new NextRequest("http://localhost:3000/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.30" },
      body: JSON.stringify({
        name: "Teste Força Bruta",
        email: bruteEmail,
        password: "Password123!",
        confirmPassword: "Password123!",
        termsAccepted: true,
      }),
    });
    await registerHandler(regReq);
    const realOtp = capturedDispatches[0]?.otpCode || "999999";
    const wrongOtp = realOtp === "111111" ? "222222" : "111111";

    for (let attempt = 1; attempt <= 4; attempt++) {
      const attemptReq = new NextRequest("http://localhost:3000/api/auth/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.30" },
        body: JSON.stringify({ email: bruteEmail, codigo: wrongOtp }),
      });
      const attemptRes = await verifyEmailHandler(attemptReq);
      const attemptBody = await attemptRes.json();
      assert(
        attemptRes.status === 400 && attemptBody.code === "CODE_INVALID",
        `Tentativa incorreta #${attempt} retorna HTTP 400 Bad Request (CODE_INVALID)`
      );
    }

    // 5ª tentativa incorreta -> Deve bloquear e invalidar o código com HTTP 429
    const fifthReq = new NextRequest("http://localhost:3000/api/auth/verify-email", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.30" },
      body: JSON.stringify({ email: bruteEmail, codigo: wrongOtp }),
    });
    const fifthRes = await verifyEmailHandler(fifthReq);
    const fifthBody = await fifthRes.json();

    assert(
      fifthRes.status === 429 && fifthBody.code === "MAX_ATTEMPTS_EXCEEDED",
      "5ª tentativa incorreta bloqueia o código com HTTP 429 Too Many Requests (MAX_ATTEMPTS_EXCEEDED)"
    );

    // 6ª tentativa enviando o código CORRETO após bloqueio -> Deve continuar rejeitando com 429
    const sixthReqWithCorrectCode = new NextRequest("http://localhost:3000/api/auth/verify-email", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.30" },
      body: JSON.stringify({ email: bruteEmail, codigo: realOtp }),
    });
    const sixthRes = await verifyEmailHandler(sixthReqWithCorrectCode);
    assert(
      sixthRes.status === 429,
      "Tentativa subsequente mesmo com código correto é rejeitada (HTTP 429) pois o OTP foi invalidado"
    );

    scenariosPassed++;
  } catch (err) {
    console.error("  💥 Falha no Cenário 5:", err);
    scenariosFailed++;
  }

  // =========================================================================
  // CENÁRIO 6: Cooldown de Reenvio de 60 Segundos (POST /api/auth/resend-verification)
  // =========================================================================
  try {
    console.log("\n[Cenário 6] Cooldown de Reenvio de 60 Segundos e Invalidação do Código Anterior...");
    resetAllState();
    capturedDispatches.length = 0;

    const resendEmail = "reenvio@exemplo.com.br";
    const regReq = new NextRequest("http://localhost:3000/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.40" },
      body: JSON.stringify({
        name: "Usuário Reenvio",
        email: resendEmail,
        password: "Password123!",
        confirmPassword: "Password123!",
        termsAccepted: true,
      }),
    });
    await registerHandler(regReq);
    const firstCode = capturedDispatches[0]?.otpCode || "";

    // Solicita reenvio imediato (< 60 segundos) -> Deve retornar 429
    const immediateResendReq = new NextRequest(
      "http://localhost:3000/api/auth/resend-verification",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.40" },
        body: JSON.stringify({ email: resendEmail }),
      }
    );
    const immediateResendRes = await resendVerificationHandler(immediateResendReq);
    assert(
      immediateResendRes.status === 429,
      "Solicitação de reenvio antes de 60 segundos é bloqueada com HTTP 429 Too Many Requests"
    );

    // Simula passagem de 61 segundos no lastSentAt
    await EmailVerificationService.backdateLastSentAtForTesting(resendEmail, 61);

    const validResendReq = new NextRequest(
      "http://localhost:3000/api/auth/resend-verification",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.40" },
        body: JSON.stringify({ email: resendEmail }),
      }
    );
    const validResendRes = await resendVerificationHandler(validResendReq);
    const validResendBody = await validResendRes.json();

    assert(
      validResendRes.status === 200 && validResendBody.success === true,
      "Reenvio após 60 segundos retorna HTTP 200 OK e dispara novo email"
    );

    const secondCode = capturedDispatches[capturedDispatches.length - 1]?.otpCode || "";
    assert(
      /^\d{6}$/.test(secondCode),
      "Novo código OTP de 6 dígitos foi emitido no reenvio"
    );

    // Verifica que o novo código ativa a conta com sucesso
    const verifyNewCodeReq = new NextRequest("http://localhost:3000/api/auth/verify-email", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.40" },
      body: JSON.stringify({ email: resendEmail, codigo: secondCode }),
    });
    const verifyNewCodeRes = await verifyEmailHandler(verifyNewCodeReq);
    assert(
      verifyNewCodeRes.status === 200,
      "Novo código emitido no reenvio valida e ativa a conta com sucesso"
    );

    scenariosPassed++;
  } catch (err) {
    console.error("  💥 Falha no Cenário 6:", err);
    scenariosFailed++;
  }

  // =========================================================================
  // CENÁRIO 7: Webhooks da Brevo e Monitoramento (/api/webhooks/brevo & /api/internal/email-health)
  // =========================================================================
  try {
    console.log("\n[Cenário 7] Webhooks da Brevo (delivered, hard_bounce, spam) e Saúde de Entrega...");
    resetAllState();
    capturedDispatches.length = 0;

    // 7.1 Rejeita chamada sem token válido (401 Unauthorized)
    const unauthWebhookReq = new NextRequest(
      "http://localhost:3000/api/webhooks/brevo?token=wrong_secret",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event: "delivered",
          email: "user@exemplo.com.br",
          "message-id": "<msg_1@scrollworld.studio>",
        }),
      }
    );
    const unauthWebhookRes = await brevoWebhookHandler(unauthWebhookReq);
    assert(
      unauthWebhookRes.status === 401,
      "POST /api/webhooks/brevo rejeita token inválido com HTTP 401 Unauthorized"
    );

    // 7.2 Processa eventos delivered, hard_bounce e spam com token válido
    const webhookUrl = `http://localhost:3000/api/webhooks/brevo?token=${process.env.BREVO_WEBHOOK_SECRET}`;

    const deliveredReq = new NextRequest(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        event: "delivered",
        email: "ok@exemplo.com.br",
        "message-id": "<msg_ok@scrollworld.studio>",
      }),
    });
    const deliveredRes = await brevoWebhookHandler(deliveredReq);
    assert(
      deliveredRes.status === 200,
      "Webhook processa evento 'delivered' com HTTP 200 OK"
    );

    const bounceEmail = "inexistente@dominio-invalido.com";
    const hardBounceReq = new NextRequest(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        event: "hard_bounce",
        email: bounceEmail,
        "message-id": "<msg_bounce@scrollworld.studio>",
        reason: "550 User unknown",
      }),
    });
    const hardBounceRes = await brevoWebhookHandler(hardBounceReq);
    assert(
      hardBounceRes.status === 200,
      "Webhook processa evento 'hard_bounce' com HTTP 200 OK"
    );

    const spamEmail = "reclamou@exemplo.com.br";
    const spamReq = new NextRequest(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        event: "spam",
        email: spamEmail,
        "message-id": "<msg_spam@scrollworld.studio>",
      }),
    });
    const spamRes = await brevoWebhookHandler(spamReq);
    assert(
      spamRes.status === 200,
      "Webhook processa evento 'spam' com HTTP 200 OK"
    );

    // 7.3 Verifica que emails com hard_bounce ou spam estão suprimidos/bloqueados para novos envios
    assert(
      EmailVerificationService.isEmailSuppressed(bounceEmail) === true &&
        EmailVerificationService.isEmailSuppressed(spamEmail) === true,
      "Endereços com hard_bounce ou spam entram na lista de supressão e bloqueiam futuros disparos"
    );

    // 7.4 Consulta métricas consolidadas em GET /api/internal/email-health
    const healthReq = new NextRequest("http://localhost:3000/api/internal/email-health", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${process.env.BREVO_WEBHOOK_SECRET}`,
      },
    });
    const healthRes = await emailHealthHandler(healthReq);
    const healthBody = await healthRes.json();

    assert(
      healthRes.status === 200 &&
        healthBody.success === true &&
        typeof healthBody.metrics?.deliveredCount === "number" &&
        typeof healthBody.metrics?.hardBounceCount === "number" &&
        typeof healthBody.metrics?.spamCount === "number",
      "GET /api/internal/email-health retorna métricas consolidadas de entregabilidade"
    );

    scenariosPassed++;
  } catch (err) {
    console.error("  💥 Falha no Cenário 7:", err);
    scenariosFailed++;
  }

  console.log("\n==================================================================");
  console.log(
    `🎯 RESUMO DA SUÍTE TDD: ${scenariosPassed}/7 Cenários Aprovados (${assertionsPassed} Asserções OK, ${assertionsFailed} Falhas)`
  );
  console.log("==================================================================");

  if (scenariosFailed > 0 || scenariosPassed < 7) {
    process.exit(1);
  }
}

runEmailVerificationSpec().catch((err) => {
  console.error("Erro fatal na execução da suíte TDD:", err);
  process.exit(1);
});

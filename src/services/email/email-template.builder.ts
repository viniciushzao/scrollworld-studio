/**
 * Transactional Email HTML Template Builder for OrbitFlow Studio
 *
 * Strictly inherits Design Tokens from `.agents/artifacts/design-context.json`:
 * - Midnight & Obsidian Palette: `#000000` (midnightBlack), `#050505` (backgroundObsidian), `#0a0a0c` (backgroundDeep), `#121214` (cardSolid), `#e2e2e8` (titaniumGrey), `#f5f5f7` (textPrimary), `#86868b` (textSecondary)
 * - Accents: `#2997ff` (deepBlue), `#00f3ff` (neonCyan), `#f59e0b` (amberGold), `#30d158` (emeraldSuccess)
 * - Typography: Inter, Plus Jakarta Sans, Syne, JetBrains Mono
 * - Brand Identity: OrbitFlow Studio
 */

export interface VerificationEmailTemplateParams {
  recipientName: string;
  recipientEmail: string;
  otpCode: string;
  ttlMinutes?: number;
  verifyUrl?: string;
}

export interface RenderedEmailTemplate {
  subject: string;
  htmlContent: string;
  textContent: string;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildVerificationEmailTemplate(
  params: VerificationEmailTemplateParams
): RenderedEmailTemplate {
  const safeName = escapeHtml(params.recipientName || "Creator");
  const safeEmail = escapeHtml(params.recipientEmail);
  const safeCode = escapeHtml(params.otpCode.trim());
  const ttlMinutes = params.ttlMinutes ?? 15;
  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.APP_URL ||
    "http://localhost:3000";
  const verifyUrl =
    params.verifyUrl ||
    `${appUrl.replace(/\/$/, "")}/verify-email?email=${encodeURIComponent(params.recipientEmail)}`;

  const subject = `${safeCode} é o seu código de verificação — Orbit Flow Space`;

  const textContent = [
    `Orbit Flow Space — 60 FPS Native • Free-Roaming Camera`,
    ``,
    `Olá, ${params.recipientName || "Creator"}!`,
    ``,
    `Confirme seu endereço de email (${params.recipientEmail}) para ativar sua conta no Orbit Flow Space e liberar seus US$ 2,00 em créditos de boas-vindas.`,
    ``,
    `Seu código de verificação de 6 dígitos é: ${params.otpCode}`,
    ``,
    `Este código expira em ${ttlMinutes} minutos.`,
    `Acesse diretamente: ${verifyUrl}`,
    ``,
    `Se você não solicitou este cadastro, ignore este email com segurança.`,
  ].join("\n");

  const htmlContent = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <!-- OrbitFlow Studio -->
  <title>Verifique seu email — Orbit Flow Space</title>
</head>
<body style="margin: 0; padding: 0; background-color: #050505; color: #f5f5f7; font-family: 'Plus Jakarta Sans', 'Inter', -apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Segoe UI', Roboto, sans-serif; -webkit-font-smoothing: antialiased;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #050505; padding: 40px 16px;">
    <tr>
      <td align="center">
        <!-- Main Container Card (#121214 / #0a0a0c) -->
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width: 540px; background-color: #121214; border: 1px solid rgba(255, 255, 255, 0.1); border-radius: 24px; overflow: hidden; box-shadow: 0 20px 48px rgba(0, 0, 0, 0.7);">
          
          <!-- Top Accent Gradient Bar (#2997ff -> #00f3ff) -->
          <tr>
            <td style="height: 4px; background: linear-gradient(90deg, #2997ff 0%, #00f3ff 100%);"></td>
          </tr>

          <!-- Header & Brand Identity -->
          <tr>
            <td align="center" style="padding: 36px 32px 16px 32px; background-color: #0a0a0c;">
              <div style="display: inline-block; width: 46px; height: 46px; line-height: 46px; border-radius: 14px; background-color: #000000; border: 1px solid rgba(0, 243, 255, 0.45); text-align: center; font-size: 18px; color: #00f3ff; font-weight: 700; box-shadow: 0 0 20px rgba(0, 243, 255, 0.25);">
                &#9654;
              </div>
              <h1 style="margin: 16px 0 4px 0; font-family: 'Plus Jakarta Sans', 'Inter', sans-serif; font-size: 22px; font-weight: 800; letter-spacing: -0.02em; color: #ffffff;">
                Orbit Flow <span style="color: #00f3ff; font-weight: 600; font-size: 18px; letter-spacing: 0.08em;">SPACE</span>
              </h1>
              <p style="margin: 0; font-size: 11px; color: #e2e2e8; letter-spacing: 0.08em; text-transform: uppercase;">
                60 FPS NATIVE • FREE-ROAMING CAMERA
              </p>
            </td>
          </tr>

          <!-- Body Content -->
          <tr>
            <td style="padding: 28px 32px 32px 32px; background-color: #121214;">
              <p style="margin: 0 0 12px 0; font-size: 16px; font-weight: 600; color: #f5f5f7;">
                Olá, ${safeName}!
              </p>
              <p style="margin: 0 0 24px 0; font-size: 14px; line-height: 1.6; color: #86868b;">
                Use o código de verificação abaixo para confirmar o endereço <strong style="color: #f5f5f7;">${safeEmail}</strong>, ativar sua conta no <strong style="color: #f5f5f7;">Orbit Flow Space</strong> e desbloquear seu bônus de boas-vindas de <strong style="color: #00f3ff;">US$ 2,00</strong> em créditos de geração.
              </p>

              <!-- OTP Code Display Box (JetBrains Mono) -->
              <div style="margin: 0 0 24px 0; padding: 24px 16px; background-color: #050505; border: 1px solid rgba(0, 243, 255, 0.35); border-radius: 16px; text-align: center;">
                <span style="display: block; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.12em; color: #00f3ff; margin-bottom: 10px;">
                  Código Único de Verificação (OTP)
                </span>
                <div style="font-family: 'JetBrains Mono', 'SF Mono', Menlo, Monaco, Consolas, monospace; font-size: 36px; font-weight: 700; letter-spacing: 0.25em; color: #f5f5f7; padding-left: 0.25em;">
                  ${safeCode}
                </div>
              </div>

              <!-- Security & Expiration Notice -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-bottom: 24px; background-color: rgba(255, 255, 255, 0.03); border: 1px solid rgba(255, 255, 255, 0.06); border-radius: 12px;">
                <tr>
                  <td style="padding: 14px 16px; font-size: 12px; line-height: 1.5; color: #86868b;">
                    ⏱️ Este código é válido por <strong style="color: #f5f5f7;">${ttlMinutes} minutos</strong> e permite no máximo 5 tentativas.<br />
                    🔒 Nunca compartilhe este código com terceiros.
                  </td>
                </tr>
              </table>

              <!-- CTA Button -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td align="center">
                    <a href="${verifyUrl}" style="display: inline-block; padding: 13px 28px; background: linear-gradient(90deg, #2997ff 0%, #00f3ff 100%); color: #000000; text-decoration: none; font-size: 13px; font-weight: 700; border-radius: 12px; box-shadow: 0 4px 18px rgba(0, 243, 255, 0.3);">
                      Verificar Email e Ativar Conta
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding: 20px 32px; background-color: #0a0a0c; border-top: 1px solid rgba(255, 255, 255, 0.06); text-align: center;">
              <p style="margin: 0 0 6px 0; font-size: 11px; color: #6e6e73;">
                Se você não criou uma conta no Orbit Flow Space, ignore esta mensagem.
              </p>
              <p style="margin: 0; font-size: 11px; color: #6e6e73;">
                © ${new Date().getFullYear()} Orbit Flow Space. 60 FPS NATIVE • ZERO BUFFERING • SCROLL LIVRE.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return {
    subject,
    htmlContent,
    textContent,
  };
}

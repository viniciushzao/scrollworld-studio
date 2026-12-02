# Discovery Técnico Reverso — Orbit Flow Space (`lgpd-legacy-retrofit`)

## 1. Modelos de Dados (`prisma/schema.prisma`)
- `User`, `Account`, `Session`, `OtpVerification`, `EmailDeliveryLog`: identidade, autenticação `scrypt` / OAuth 2.0, OTP `HMAC-SHA256` e rastreamento de entregas Brevo.
- `CreditBalance`, `CreditTransaction`: saldo financeiro USD e ledger de débitos/estornos Stripe.
- `Project`, `Scene`, `Clip`, `Job`: metadados de geração 60 FPS e referências no Cloudflare R2.
- `AnalyticsEvent`, `ProductEventQueue`: telemetria com sanitização via `src/lib/analytics/pii-sanitizer.ts`.
- Novos modelos adicionados: `PolicyVersion`, `ConsentEvent`, `Guardian`, `MinorLink`, `AgeAssurance`, `AuditLogEntry`, `DsarRequest`, `OperatorPropagationOutbox`, `ContentSafetyReport`.

## 2. Cookies, SDKs e Armazenamento Local
- Sessão HTTP-only: `authjs.session-token`, `__Secure-authjs.session-token`, `next-auth.session-token`, `__Secure-next-auth.session-token`.
- Anti-CSRF OAuth: `oauth_state`, `oauth_state_google`, `oauth_state_github`.
- Preferências locais: `orbitflow_theme`, `orbitflow_locale`, `orbitflow_ad_consent`, `orbitflow_age_band`.
- Ad-Tech (`src/components/analytics/TrackingScripts.tsx`): Meta Pixel e Google Tag agora bloqueados por padrão até aceite explícito e verificação de maioridade (`ADULT`).

## 3. Fluxos Críticos Auditados
- Cadastro e Login: `/register`, `/login`, `/api/auth/oauth/[provider]`, `/api/auth/callback/[provider]`, `/verify-email`.
- Studio 60 FPS: `POST /api/upload` (validação magic bytes + remoção EXIF/GPS + R2 isolado por tenant).
- Direitos LGPD & ECA Digital: `/api/auth/export`, `DELETE /api/auth/me`, `PATCH /api/me/profile`, `/api/dsar/*`, `/api/consent*`, `/api/eca/report`.

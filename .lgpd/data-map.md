# Inventário de Dados e Fluxos (`lgpd-data-mapping`) — Orbit Flow Space

| Atividade | Categorias de Dados | Origem | Destinatários / Terceiros | Papel do Terceiro |
|---|---|---|---|---|
| 1. Cadastro, OTP e Login | Nome, e-mail, hash `scrypt`, hash OTP `HMAC-SHA256`, IP, User-Agent | Titular / OAuth (Google, GitHub) | Brevo (OTP), PostgreSQL local | Brevo: Operador; Google/GitHub OAuth: Controlador Independente |
| 2. Geração Studio 60 FPS | Imagens enviadas (EXIF/GPS removidos), prompts, projetos, URLs R2 | Titular | Cloudflare R2, Google Gemini, Monid AI | Operadores |
| 3. Cobrança e Assinaturas | `stripeCustomerId`, faturas, status de assinatura, transações USD | Titular / Stripe Webhooks | Stripe | Controlador Independente / Operador financeiro |
| 4. Analytics e Ad-Tech | Eventos sanitizados (`pii-sanitizer`), pixels opcionais (`fbq`, `gtag`) | Navegador (após aceite + `ADULT`) | Meta, Google Tag | Controladores Conjuntos / Independentes |
| 5. DSAR, Consentimento e ECA | `ConsentEvent`, `AgeAssurance`, `DsarRequest`, `ContentSafetyReport` | Titular / Denunciante | PostgreSQL local, Polícia Federal (Art. 27 ECA se aplicável) | Controlador (Orbit Flow Space) |

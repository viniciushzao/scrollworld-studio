# Registro das Operações de Tratamento (ROPA — Art. 37 LGPD)

**Controlador**: Orbit Flow Space (`https://orbitflow.space`)
**Contato / Encarregado**: `support_@orbitflow.space` (`[CHECKPOINT: validar representante nominal]`)
**Versão**: `v1.1` (2026-12-01)

| ID | Operação | Finalidade | Base Legal | Categorias de Dados | Titulares | Compartilhamento / País | Retenção | Segurança |
|---|---|---|---|---|---|---|---|---|
| OP-01 | Autenticação e Conta | Acesso, OTP e prevenção a fraude | Art. 7º, V e IX | Nome, e-mail, hash `scrypt`, hash OTP | Usuários | Brevo (UE — Res. 32/2026); Google/GitHub (EUA — Res. 19/2024) | Vigência da conta; OTP 24h | TLS, scrypt, HMAC-SHA256 |
| OP-02 | Geração Studio 60 FPS | Síntese visual a partir de fotos e prompts | Art. 7º, V | Imagens (sem EXIF/GPS), prompts, URLs R2 | Usuários | Cloudflare R2, Gemini, Monid AI (EUA — Res. 19/2024) | Até exclusão (`DELETE /api/auth/me`) | Magic bytes, EXIF strip, ACL por tenant |
| OP-03 | Cobrança e Assinaturas | Checkout, faturas e estornos | Art. 7º, V e II | `stripeCustomerId`, transações | Clientes | Stripe (EUA — Res. 19/2024) | Obrigação fiscal / contábil | Webhook HMAC, sem cartão local |
| OP-04 | Analytics e Pixels Opcionais | Medição e campanhas (adultos consentidos) | Art. 7º, I | Eventos sanitizados, IDs de cookie | Adultos consentidos | Meta, Google Tag (EUA — Res. 19/2024) | 90 dias (analytics); revogação imediata | Dual-lock (`ConsentBanner` + `ADULT`), `pii-sanitizer` |
| OP-05 | Direitos DSAR, ECA Digital e Auditoria | Atendimento Art. 18, Art. 27–30 ECA e Art. 6º X | Art. 7º, II | `DsarRequest`, `AgeAssurance`, `ContentSafetyReport`, `AuditLogEntry` | Titulares / Menores / Denunciantes | Autoridades (PF se Art. 27 ECA) | ECA Art. 27: 6 meses+; DSAR/Auditoria: 3–5 anos | `pg_advisory_xact_lock`, hash-chain, triggers append-only |

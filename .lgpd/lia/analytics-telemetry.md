# Legitimate Interest Assessment (LIA — Art. 7º, IX e Art. 10 LGPD)

- **Atividade**: Telemetria interna sanitizada, prevenção a abuso de bônus e segurança anti-fraude.
- **Finalidade legítima**: Prevenir criação de contas descartáveis/aliases para abuso de crédito inicial e proteger estabilidade do serviço.
- **Necessidade e Minimização**: Dados de eventos passam por `src/lib/analytics/pii-sanitizer.ts` antes da persistência; senhas usam `scrypt` e OTP usa `HMAC-SHA256`.
- **Balanceamento**: Nenhum dado de perfilamento publicitário é tratado sob legítimo interesse; Meta Pixel e Google Tag exigem consentimento (`Art. 7º, I`) e maioridade (`ADULT`).
- **Direito de Oposição**: Titular pode exercer oposição ou exclusão via `/api/dsar/tickets` e `DELETE /api/auth/me`.

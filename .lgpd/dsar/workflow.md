# Workflow DSAR (`lgpd-dsar`) — Orbit Flow Space

- **Regime Padrão (`STANDARD`)**: Confirmação/acesso simplificado imediato (`Art. 19, I`); declaração completa e demais solicitações até **15 dias corridos** (`Art. 19, II`).
- **Regime ATPP (`LGPD_CONTROLLER_REGIME=ATPP`)**: Simplificado até **15 dias** (`Res. 2/2022, Art. 14, I`); declaração completa até **30 dias** (`Art. 14, caput`).
- **Rotas Ativas**:
  - `GET /api/auth/export` — Portabilidade e acesso completo em JSON (`Art. 18, II e V`).
  - `PATCH /api/me/profile` — Correção cadastral + propagação `OperatorPropagationOutbox` (`Art. 18, III e § 6º`).
  - `DELETE /api/auth/me` — Exclusão definitiva + revogação de sessão + cancelamento Stripe + limpeza R2 (`Art. 18, VI`).
  - `POST /api/consent` & `POST /api/consent/revoke` — Concessão e revogação gratuita (`Art. 18, IX`).
  - `POST /api/dsar/tickets` — Protocolo para bloqueio, anonimização e canais formais (`Art. 18, IV`).
  - `POST /api/dsar/automated-review` — Revisão e critérios de decisão automatizada IA (`Art. 20`).
- **Canais Informais e Representantes**: Solicitações enviadas para `support_@orbitflow.space` devem ser protocoladas em `/api/dsar/tickets` na data de recebimento, com verificação proporcional de identidade ou vínculo `Guardian`/`MinorLink` (`Art. 18, § 3º`).

# Matriz de Gaps Priorizada (`P0` / `P1` / `P2`) — Orbit Flow Space

## Resumo de Status por Dimensão

| Dimensão | Status Atual | Tipo de Pendência |
|---|---|---|
| Inventário de dados, cookies e SDKs | `OK (no código)` | Técnica + Governança (`.lgpd/data-map.md`) |
| Gate de Ad-Tech & ECA Digital `< 18` | `OK (no código)` | Técnica + Produto (ativar coleta de `ageBand` no onboarding) |
| Canal de denúncia / retirada ECA Digital | `OK (no código)` | Técnica (`/api/eca/report`) + Operacional (fila humana) |
| Canal do Encarregado (Res. 18/2024) | `PARCIAL` | Organizacional (definir pessoa física/jurídica nominal) |
| Endpoints DSAR (Arts. 18–20) | `OK (no código)` | Técnica + Operacional |
| Ledger append-only + triggers SQL | `OK (no código)` | Infra (aplicar `prisma migrate` + `append-only-triggers.sql`) |
| Trilha de auditoria hash-chain | `OK (no código)` | Infra (configurar âncora externa WORM/SIEM diária) |
| Criptografia AES-256-GCM + blind index | `OK (no código)` | Infra (provisionar `PRIVACY_FIELD_KEY_V1` em produção) |
| Retenção, bloqueio e outbox Art. 18 § 6º | `OK (no código)` | Técnica + Jurídica |
| DPAs e SCCs com fornecedores | `VALIDAÇÃO EXTERNA NECESSÁRIA` | Contratual (Stripe, Brevo, R2, Gemini, Monid, Meta, Google) |
| Runbook e registro de incidentes (5 anos) | `OK (governança)` | Operacional (tabletop semestral) |

## Pendências Externas Obrigatórias (Fora do Git)
1. **P0 — Produção DB:** Aplicar `prisma migrate deploy` e `prisma/sql/append-only-triggers.sql` no PostgreSQL da VM Oracle.
2. **P0 — Chaves:** Definir `PRIVACY_FIELD_KEY_V1` (64 hex chars) e `LGPD_CONTROLLER_REGIME` no ambiente de produção.
3. **P1 — Contratos:** Validar/arquivar DPAs e Cláusulas-Padrão (Res. 19/2024) para fornecedores nos EUA.
4. **P1 — Jurídico:** Revisar `.lgpd/ROPA.md`, `.lgpd/RIPD/ripd-orbitflow-ia.md` e designar formalmente o Encarregado.

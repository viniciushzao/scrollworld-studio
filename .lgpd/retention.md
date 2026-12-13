# Matriz de Retenção, Eliminação e Propagação (`lgpd-retention-erasure`)

| Categoria / Modelo | Prazo de Retenção | Marco Inicial | Fundamento Legal | Mecanismo Técnico |
|---|---|---|---|---|
| `OtpVerification` expirado/usado | 24 horas | Expiração/uso | Minimização (`Art. 6º, III`) | `purge-service.ts` |
| `ProductEventQueue` processado | 7 dias | Processamento | Minimização (`Art. 6º, III`) | `purge-service.ts` |
| Logs técnicos de pipeline | 14 dias | Criação | Segurança (`Art. 46`) | `purge-service.ts` |
| `WebhookEvent` processado | 30 dias | Processamento | Auditoria de integração | `purge-service.ts` |
| `BotIncidentLog` | 30 dias | Criação | Segurança (`Art. 6º, III` e `Art. 46`) | `purge-service.ts` |
| `EmailDeliveryLog` | 60 dias | Envio | Entregabilidade / anti-bounce | `purge-service.ts` |
| `AnalyticsEvent` sanitizado | 90 dias | Criação | Métricas de produto (`pii-sanitizer`) | `purge-service.ts` |
| `ContentSafetyReport` (ECA Art. 27 § 2º) | 6 meses (extensível) | Registro da denúncia | Marco Civil Art. 15 + ECA Art. 27 § 2º | `retainUntil` + `planErasureDisposition` |
| `AuditLogEntry` & `DsarRequest` | 3 a 5 anos | Atendimento | Prestação de contas (`Art. 6º, X`) e Res. 4/2023 | Append-only + hash chain |
| Registro de incidentes (`incidents/log.md`) | Mínimo 5 anos | Ciência `T+0` | Res. CD/ANPD nº 15/2024, Art. 10 | Versionamento interno |
| Exclusão de conta (`DELETE /api/auth/me`) | Imediata | Solicitação verificada | LGPD Art. 18, VI e § 6º | `user-gdpr.service.ts` + `OperatorPropagationOutbox` |

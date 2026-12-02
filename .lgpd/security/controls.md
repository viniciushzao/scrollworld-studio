# Controles Técnicos de Segurança, Criptografia e Auditoria

1. **Criptografia de Campos (`src/lib/privacy/field-encryption.ts`)**: AES-256-GCM com prefixo versionado (`enc:v{N}:...`), AAD por contexto de coluna e `computeBlindIndex` HMAC-SHA256 com chave segregada.
2. **Trilha de Auditoria (`src/lib/privacy/audit-log.ts`)**: `AuditLogEntry` encadeada por SHA-256 (`prevHash` + `selfHash`), serializada via `pg_advisory_xact_lock`, sem PII em claro no `payloadHash`.
3. **Imutabilidade no Banco (`prisma/sql/append-only-triggers.sql`)**: Triggers bloqueando `UPDATE`, `DELETE` e `TRUNCATE` em `"consent_events"` e `"audit_log_entries"`.
4. **Sanitização e Anonimização (`src/lib/analytics/pii-sanitizer.ts`)**: Remoção de e-mail/IP bruto/tokens antes de persistir telemetria e remoção de EXIF/GPS antes do R2.

-- Append-only PostgreSQL protection for ConsentEvent, AuditLogEntry, PolicyVersion, and AgeAssurance
-- Apply via Prisma Migrate or directly after schema creation.

CREATE OR REPLACE FUNCTION prevent_privacy_ledger_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Append-only violation: operation % is prohibited on table %', TG_OP, TG_TABLE_NAME
    USING ERRCODE = '55000';
END;
$$;

DROP TRIGGER IF EXISTS trg_consent_event_no_update_delete ON "consent_events";
CREATE TRIGGER trg_consent_event_no_update_delete
BEFORE UPDATE OR DELETE ON "consent_events"
FOR EACH ROW
EXECUTE FUNCTION prevent_privacy_ledger_mutation();

DROP TRIGGER IF EXISTS trg_consent_event_no_truncate ON "consent_events";
CREATE TRIGGER trg_consent_event_no_truncate
BEFORE TRUNCATE ON "consent_events"
FOR EACH STATEMENT
EXECUTE FUNCTION prevent_privacy_ledger_mutation();

DROP TRIGGER IF EXISTS trg_audit_log_no_update_delete ON "audit_log_entries";
CREATE TRIGGER trg_audit_log_no_update_delete
BEFORE UPDATE OR DELETE ON "audit_log_entries"
FOR EACH ROW
EXECUTE FUNCTION prevent_privacy_ledger_mutation();

DROP TRIGGER IF EXISTS trg_audit_log_no_truncate ON "audit_log_entries";
CREATE TRIGGER trg_audit_log_no_truncate
BEFORE TRUNCATE ON "audit_log_entries"
FOR EACH STATEMENT
EXECUTE FUNCTION prevent_privacy_ledger_mutation();

DROP TRIGGER IF EXISTS trg_policy_versions_no_update_delete ON "policy_versions";
CREATE TRIGGER trg_policy_versions_no_update_delete
BEFORE UPDATE OR DELETE ON "policy_versions"
FOR EACH ROW
EXECUTE FUNCTION prevent_privacy_ledger_mutation();

DROP TRIGGER IF EXISTS trg_policy_versions_no_truncate ON "policy_versions";
CREATE TRIGGER trg_policy_versions_no_truncate
BEFORE TRUNCATE ON "policy_versions"
FOR EACH STATEMENT
EXECUTE FUNCTION prevent_privacy_ledger_mutation();

DROP TRIGGER IF EXISTS trg_age_assurances_no_update_delete ON "age_assurances";
CREATE TRIGGER trg_age_assurances_no_update_delete
BEFORE UPDATE OR DELETE ON "age_assurances"
FOR EACH ROW
EXECUTE FUNCTION prevent_privacy_ledger_mutation();

DROP TRIGGER IF EXISTS trg_age_assurances_no_truncate ON "age_assurances";
CREATE TRIGGER trg_age_assurances_no_truncate
BEFORE TRUNCATE ON "age_assurances"
FOR EACH STATEMENT
EXECUTE FUNCTION prevent_privacy_ledger_mutation();

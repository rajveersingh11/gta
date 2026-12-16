-- Wave B: User deactivation fields, append-only audit triggers, and defensive ACL re-assertion.

ALTER TABLE portal_users
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS disabled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS disabled_reason TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_portal_users_active_role
  ON portal_users(role, is_active);

CREATE OR REPLACE FUNCTION prevent_audit_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Audit table % is append-only; % is not permitted.', TG_TABLE_NAME, TG_OP;
END;
$$;

DROP TRIGGER IF EXISTS trg_auth_audit_events_immutable ON auth_audit_events;
CREATE TRIGGER trg_auth_audit_events_immutable
  BEFORE UPDATE OR DELETE ON auth_audit_events
  FOR EACH ROW
  EXECUTE FUNCTION prevent_audit_mutation();

DROP TRIGGER IF EXISTS trg_operational_audit_events_immutable ON operational_audit_events;
CREATE TRIGGER trg_operational_audit_events_immutable
  BEFORE UPDATE OR DELETE ON operational_audit_events
  FOR EACH ROW
  EXECUTE FUNCTION prevent_audit_mutation();

-- Re-assert least-privilege execute ACL after CREATE OR REPLACE in migration 008.
REVOKE ALL ON FUNCTION purge_expired_driver_locations() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION purge_expired_driver_locations() TO service_role;

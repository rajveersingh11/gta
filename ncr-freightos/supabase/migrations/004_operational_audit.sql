CREATE TABLE IF NOT EXISTS operational_audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id TEXT NOT NULL,
  actor_role VARCHAR(20) NOT NULL
    CHECK (actor_role IN ('admin', 'client', 'partner', 'driver')),
  tenant_id_hash VARCHAR(64),
  action VARCHAR(60) NOT NULL,
  entity_type VARCHAR(40) NOT NULL,
  entity_id TEXT,
  request_id VARCHAR(128) NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(details) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_operational_audit_created
  ON operational_audit_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_operational_audit_entity
  ON operational_audit_events(entity_type, entity_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_operational_audit_tenant
  ON operational_audit_events(tenant_id_hash, created_at DESC)
  WHERE tenant_id_hash IS NOT NULL;

ALTER TABLE operational_audit_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON operational_audit_events FROM anon, authenticated;

-- Wave C: Client invoice dispute workflow (one OPEN dispute per trip).

CREATE TABLE IF NOT EXISTS invoice_disputes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 10 AND 500),
  status VARCHAR(16) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'RESOLVED', 'DISMISSED')),
  resolution_note TEXT CHECK (resolution_note IS NULL OR char_length(resolution_note) <= 500),
  created_by TEXT NOT NULL,
  resolved_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ,
  CHECK (
    (status = 'OPEN' AND resolved_by IS NULL AND resolved_at IS NULL)
    OR (status <> 'OPEN' AND resolved_by IS NOT NULL AND resolved_at IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_invoice_disputes_one_open_per_trip
  ON invoice_disputes(trip_id)
  WHERE status = 'OPEN';

CREATE INDEX IF NOT EXISTS idx_invoice_disputes_client_status
  ON invoice_disputes(client_id, status, created_at DESC);

ALTER TABLE invoice_disputes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON invoice_disputes FROM anon, authenticated;

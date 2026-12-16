-- Wave B: Private halting-evidence bucket, split halting approval metadata, and trip cost approval workflow.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'halting-evidence',
  'halting-evidence',
  FALSE,
  5242880,
  ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET
  public = FALSE,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

ALTER TABLE halting_claims
  ADD COLUMN IF NOT EXISTS evidence_ref TEXT,
  ADD COLUMN IF NOT EXISTS client_amount NUMERIC(12, 2) CHECK (client_amount IS NULL OR client_amount >= 0),
  ADD COLUMN IF NOT EXISTS truck_amount NUMERIC(12, 2) CHECK (truck_amount IS NULL OR truck_amount >= 0),
  ADD COLUMN IF NOT EXISTS review_note TEXT,
  ADD COLUMN IF NOT EXISTS reviewed_by TEXT,
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;

ALTER TABLE trip_costs
  ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  ADD COLUMN IF NOT EXISTS approved_by TEXT,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS review_note TEXT;

ALTER TABLE trip_costs
  DROP CONSTRAINT IF EXISTS trip_costs_status_check;
ALTER TABLE trip_costs
  ADD CONSTRAINT trip_costs_status_check
  CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'VOID'));

CREATE INDEX IF NOT EXISTS idx_trip_costs_status_created
  ON trip_costs(status, created_at DESC);

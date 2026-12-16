ALTER TABLE trips
  ADD COLUMN IF NOT EXISTS expected_delivery_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS trip_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  channel VARCHAR(20) NOT NULL,
  recipient TEXT NOT NULL,
  event_type VARCHAR(30) NOT NULL,
  message TEXT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'SENT', 'FAILED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE trips
  ADD COLUMN IF NOT EXISTS departed_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS trip_costs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  category VARCHAR(20) NOT NULL
    CHECK (category IN ('FUEL', 'TOLL', 'DETENTION', 'MAINTENANCE', 'OTHER')),
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  description TEXT NOT NULL CHECK (char_length(description) BETWEEN 3 AND 500),
  evidence_ref TEXT,
  recorded_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trip_costs_trip_date
  ON trip_costs(trip_id, created_at DESC);

CREATE TABLE IF NOT EXISTS vehicle_downtime (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ,
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 3 AND 300),
  recorded_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (ends_at IS NULL OR ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS idx_vehicle_downtime_vehicle_time
  ON vehicle_downtime(vehicle_id, starts_at, ends_at);

ALTER TABLE trip_costs ENABLE ROW LEVEL SECURITY;
ALTER TABLE vehicle_downtime ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON trip_costs, vehicle_downtime FROM anon, authenticated;

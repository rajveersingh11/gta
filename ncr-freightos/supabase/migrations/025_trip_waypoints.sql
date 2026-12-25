-- P3.3: Multi-stop / multi-drop consignment waypoints.

CREATE TABLE IF NOT EXISTS trip_waypoints (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  seq_order SMALLINT NOT NULL CHECK (seq_order >= 1 AND seq_order <= 20),
  stop_type VARCHAR(10) NOT NULL CHECK (stop_type IN ('PICKUP', 'DROP')),
  location_name TEXT NOT NULL CHECK (char_length(location_name) BETWEEN 2 AND 160),
  address TEXT,
  city TEXT,
  contact_name TEXT,
  contact_phone TEXT,
  arrived_at TIMESTAMPTZ,
  departed_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (trip_id, seq_order)
);

CREATE INDEX IF NOT EXISTS idx_trip_waypoints_trip_seq
  ON trip_waypoints(trip_id, seq_order ASC);

ALTER TABLE trip_waypoints ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON trip_waypoints FROM anon, authenticated;
GRANT ALL ON trip_waypoints TO service_role;

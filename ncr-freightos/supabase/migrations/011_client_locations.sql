CREATE TABLE IF NOT EXISTS client_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 2 AND 100),
  address TEXT NOT NULL CHECK (char_length(address) BETWEEN 5 AND 500),
  city TEXT NOT NULL CHECK (char_length(city) BETWEEN 2 AND 100),
  contact_name TEXT CHECK (contact_name IS NULL OR char_length(contact_name) <= 100),
  contact_phone VARCHAR(20),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_client_locations_client_created
  ON client_locations(client_id, created_at);

ALTER TABLE trips
  ADD COLUMN IF NOT EXISTS shipper_location_id UUID
  REFERENCES client_locations(id) ON DELETE SET NULL;

ALTER TABLE client_locations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON client_locations FROM anon, authenticated;

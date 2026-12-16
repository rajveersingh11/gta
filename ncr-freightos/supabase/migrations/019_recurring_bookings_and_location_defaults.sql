-- Wave C: Recurring booking templates with duplicate-run prevention and shipper location defaults/archiving.

ALTER TABLE client_locations
  ADD COLUMN IF NOT EXISTS is_default BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_client_locations_one_default
  ON client_locations(client_id)
  WHERE is_default = TRUE AND is_archived = FALSE;

CREATE TABLE IF NOT EXISTS recurring_booking_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  shipper_location_id UUID REFERENCES client_locations(id) ON DELETE SET NULL,
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 2 AND 120),
  vehicle_type VARCHAR(30) NOT NULL
    CHECK (vehicle_type IN ('14ft Closed', '17ft Closed', '20ft Closed', '32ft SXL', '32ft MXL')),
  origin_hub TEXT NOT NULL CHECK (char_length(origin_hub) BETWEEN 2 AND 160),
  destination_hub TEXT NOT NULL CHECK (char_length(destination_hub) BETWEEN 2 AND 160),
  consignee_name TEXT,
  goods_description TEXT,
  charged_weight_kg NUMERIC(10, 2) CHECK (charged_weight_kg IS NULL OR charged_weight_kg >= 0),
  client_freight NUMERIC(12, 2) NOT NULL CHECK (client_freight > 0),
  truck_hire NUMERIC(12, 2) NOT NULL CHECK (truck_hire > 0),
  frequency VARCHAR(16) NOT NULL CHECK (frequency IN ('DAILY', 'WEEKLY', 'BIWEEKLY', 'MONTHLY')),
  day_of_week SMALLINT CHECK (day_of_week IS NULL OR day_of_week BETWEEN 0 AND 6),
  day_of_month SMALLINT CHECK (day_of_month IS NULL OR day_of_month BETWEEN 1 AND 28),
  next_run_date DATE NOT NULL,
  last_run_date DATE,
  status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'PAUSED', 'CANCELLED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_recurring_bookings_client_status
  ON recurring_booking_templates(client_id, status, next_run_date);

ALTER TABLE recurring_booking_templates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON recurring_booking_templates FROM anon, authenticated;

ALTER TABLE trips
  ADD COLUMN IF NOT EXISTS recurring_template_id UUID
  REFERENCES recurring_booking_templates(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_trips_recurring_template_date
  ON trips(recurring_template_id, trip_date)
  WHERE recurring_template_id IS NOT NULL;

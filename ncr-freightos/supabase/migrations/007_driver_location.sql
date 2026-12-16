CREATE TABLE IF NOT EXISTS trip_driver_location_consents (
  trip_id UUID PRIMARY KEY REFERENCES trips(id) ON DELETE CASCADE,
  consented_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS trip_driver_locations (
  trip_id UUID PRIMARY KEY REFERENCES trips(id) ON DELETE CASCADE,
  latitude NUMERIC(8, 4) NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude NUMERIC(8, 4) NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  accuracy_m NUMERIC(8, 2) NOT NULL CHECK (accuracy_m > 0 AND accuracy_m <= 1000),
  recorded_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_trip_driver_locations_expiry
  ON trip_driver_locations(expires_at);

ALTER TABLE trip_driver_location_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE trip_driver_locations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON trip_driver_location_consents, trip_driver_locations
  FROM anon, authenticated;

CREATE OR REPLACE FUNCTION purge_expired_driver_locations()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  removed_count INTEGER;
BEGIN
  DELETE FROM trip_driver_locations AS location
  WHERE location.expires_at <= NOW()
     OR NOT EXISTS (
       SELECT 1
       FROM trips AS trip
       WHERE trip.id = location.trip_id
         AND trip.pod_status = 'In Transit'
     );
  GET DIAGNOSTICS removed_count = ROW_COUNT;

  UPDATE trip_driver_location_consents AS consent
  SET revoked_at = COALESCE(consent.revoked_at, NOW())
  WHERE consent.expires_at <= NOW()
     OR NOT EXISTS (
       SELECT 1
       FROM trips AS trip
       WHERE trip.id = consent.trip_id
         AND trip.pod_status = 'In Transit'
     );
  RETURN removed_count;
END;
$$;

REVOKE ALL ON FUNCTION purge_expired_driver_locations() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION purge_expired_driver_locations() TO service_role;

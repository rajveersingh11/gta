ALTER TABLE trips
  ADD COLUMN IF NOT EXISTS cancellation_status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancelled_by TEXT,
  ADD COLUMN IF NOT EXISTS cancellation_reason TEXT;

ALTER TABLE trips
  DROP CONSTRAINT IF EXISTS trips_cancellation_status_check;
ALTER TABLE trips
  ADD CONSTRAINT trips_cancellation_status_check
  CHECK (cancellation_status IN ('ACTIVE', 'PENDING', 'CANCELLED'));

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
         AND trip.cancellation_status = 'ACTIVE'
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
         AND trip.cancellation_status = 'ACTIVE'
     );
  RETURN removed_count;
END;
$$;

CREATE TABLE IF NOT EXISTS trip_cancellation_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  requester_id TEXT NOT NULL,
  requester_role VARCHAR(20) NOT NULL
    CHECK (requester_role IN ('client', 'partner')),
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 10 AND 500),
  financial_review_required BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  decision_by TEXT,
  decision_note TEXT,
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_trip_cancellation_one_pending
  ON trip_cancellation_requests(trip_id)
  WHERE status = 'PENDING';
CREATE INDEX IF NOT EXISTS idx_trip_cancellation_recent
  ON trip_cancellation_requests(status, created_at DESC);

ALTER TABLE trip_cancellation_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON trip_cancellation_requests FROM anon, authenticated;

CREATE OR REPLACE FUNCTION request_trip_cancellation(
  requested_trip_id UUID,
  requester_user_id TEXT,
  requester_user_role VARCHAR,
  request_reason TEXT,
  requires_financial_review BOOLEAN
)
RETURNS SETOF trip_cancellation_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_status VARCHAR(20);
  current_pod_status VARCHAR(25);
BEGIN
  SELECT cancellation_status, pod_status
  INTO current_status, current_pod_status
  FROM trips
  WHERE id = requested_trip_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trip not found';
  END IF;
  IF current_status <> 'ACTIVE' THEN
    RAISE EXCEPTION 'Trip already has a cancellation request or is cancelled';
  END IF;
  IF current_pod_status IN ('Digital POD', 'Hard Copy POD', 'Settled') THEN
    RAISE EXCEPTION 'A delivered or settled trip cannot be cancelled';
  END IF;

  INSERT INTO trip_cancellation_requests (
    trip_id, requester_id, requester_role, reason, financial_review_required
  )
  VALUES (
    requested_trip_id, requester_user_id, requester_user_role,
    trim(request_reason), requires_financial_review
  );
  UPDATE trips SET cancellation_status = 'PENDING' WHERE id = requested_trip_id;

  RETURN QUERY
  SELECT * FROM trip_cancellation_requests
  WHERE trip_id = requested_trip_id AND status = 'PENDING';
END;
$$;

CREATE OR REPLACE FUNCTION resolve_trip_cancellation(
  cancellation_request_id UUID,
  approving_user_id TEXT,
  approved BOOLEAN,
  resolution_note TEXT
)
RETURNS SETOF trip_cancellation_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  request_row trip_cancellation_requests%ROWTYPE;
  current_pod_status VARCHAR(25);
BEGIN
  SELECT * INTO request_row
  FROM trip_cancellation_requests
  WHERE id = cancellation_request_id
  FOR UPDATE;

  IF NOT FOUND OR request_row.status <> 'PENDING' THEN
    RAISE EXCEPTION 'Pending cancellation request not found';
  END IF;
  SELECT pod_status INTO current_pod_status
  FROM trips
  WHERE id = request_row.trip_id
  FOR UPDATE;
  IF approved AND current_pod_status IN ('Digital POD', 'Hard Copy POD', 'Settled') THEN
    RAISE EXCEPTION 'A delivered or settled trip cannot be cancelled';
  END IF;

  UPDATE trip_cancellation_requests
  SET status = CASE WHEN approved THEN 'APPROVED' ELSE 'REJECTED' END,
      decision_by = approving_user_id,
      decision_note = NULLIF(trim(resolution_note), ''),
      decided_at = NOW()
  WHERE id = cancellation_request_id;

  IF approved THEN
    UPDATE trips
    SET cancellation_status = 'CANCELLED',
        cancelled_at = NOW(),
        cancelled_by = approving_user_id,
        cancellation_reason = request_row.reason
    WHERE id = request_row.trip_id;
  ELSE
    UPDATE trips SET cancellation_status = 'ACTIVE'
    WHERE id = request_row.trip_id AND cancellation_status = 'PENDING';
  END IF;

  RETURN QUERY
  SELECT * FROM trip_cancellation_requests
  WHERE id = cancellation_request_id;
END;
$$;

REVOKE ALL ON FUNCTION request_trip_cancellation(UUID, TEXT, VARCHAR, TEXT, BOOLEAN)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION resolve_trip_cancellation(UUID, TEXT, BOOLEAN, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION request_trip_cancellation(UUID, TEXT, VARCHAR, TEXT, BOOLEAN)
  TO service_role;
GRANT EXECUTE ON FUNCTION resolve_trip_cancellation(UUID, TEXT, BOOLEAN, TEXT)
  TO service_role;

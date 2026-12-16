ALTER TABLE trip_notifications
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
  ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS last_attempt_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_error TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

UPDATE trip_notifications
SET idempotency_key = 'legacy:' || id::TEXT
WHERE idempotency_key IS NULL;
ALTER TABLE trip_notifications
  ALTER COLUMN idempotency_key SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_trip_notifications_idempotency
  ON trip_notifications(idempotency_key);
CREATE INDEX IF NOT EXISTS idx_trip_notifications_pending
  ON trip_notifications(next_attempt_at, created_at)
  WHERE status = 'PENDING';
CREATE INDEX IF NOT EXISTS idx_trip_notifications_processing
  ON trip_notifications(last_attempt_at)
  WHERE status = 'PROCESSING';

ALTER TABLE trip_notifications
  DROP CONSTRAINT IF EXISTS trip_notifications_status_check;
ALTER TABLE trip_notifications
  ADD CONSTRAINT trip_notifications_status_check
  CHECK (status IN ('PENDING', 'PROCESSING', 'SENT', 'FAILED'));

ALTER TABLE trip_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON trip_notifications FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS notification_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  event_type VARCHAR(30) NOT NULL
    CHECK (event_type IN ('ETA_UPDATE', 'POD_REMINDER', 'TRIP_EXCEPTION')),
  channel VARCHAR(20) NOT NULL
    CHECK (channel IN ('EMAIL', 'WHATSAPP')),
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (client_id, event_type, channel)
);

ALTER TABLE notification_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON notification_preferences FROM anon, authenticated;

CREATE OR REPLACE FUNCTION claim_trip_notifications(batch_size INTEGER)
RETURNS SETOF trip_notifications
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  UPDATE trip_notifications AS notification
  SET status = 'PROCESSING',
      attempts = notification.attempts + 1,
      last_attempt_at = NOW(),
      updated_at = NOW()
  WHERE notification.id IN (
    SELECT pending.id
    FROM trip_notifications AS pending
    WHERE (
        (pending.status = 'PENDING' AND pending.next_attempt_at <= NOW())
        OR (
          pending.status = 'PROCESSING'
          AND pending.last_attempt_at < NOW() - INTERVAL '15 minutes'
        )
      )
      AND pending.attempts < 5
    ORDER BY pending.next_attempt_at, pending.created_at
    FOR UPDATE SKIP LOCKED
    LIMIT LEAST(GREATEST(batch_size, 1), 50)
  )
  RETURNING notification.*;
END;
$$;

REVOKE ALL ON FUNCTION claim_trip_notifications(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION claim_trip_notifications(INTEGER) TO service_role;

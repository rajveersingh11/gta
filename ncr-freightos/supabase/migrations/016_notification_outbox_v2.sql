-- Wave B: Notification outbox v2 (attempt history, provider receipt fields, expanded opt-in event types).

ALTER TABLE notification_preferences
  DROP CONSTRAINT IF EXISTS notification_preferences_event_type_check;
ALTER TABLE notification_preferences
  ADD CONSTRAINT notification_preferences_event_type_check
  CHECK (
    event_type IN (
      'ETA_UPDATE',
      'POD_REMINDER',
      'TRIP_EXCEPTION',
      'DRIVER_ASSIGNED',
      'TRIP_CANCELLATION',
      'CLIENT_CHANGE',
      'HALTING_CLAIM'
    )
  );

ALTER TABLE trip_notifications
  ADD COLUMN IF NOT EXISTS provider_message_id TEXT,
  ADD COLUMN IF NOT EXISTS provider_status_code INTEGER;

ALTER TABLE trip_notifications
  DROP CONSTRAINT IF EXISTS trip_notifications_event_type_check;
ALTER TABLE trip_notifications
  ADD CONSTRAINT trip_notifications_event_type_check
  CHECK (
    event_type IN (
      'ETA_UPDATE',
      'POD_REMINDER',
      'TRIP_EXCEPTION',
      'DRIVER_ASSIGNED',
      'TRIP_CANCELLATION',
      'CLIENT_CHANGE',
      'HALTING_CLAIM'
    )
  );

CREATE TABLE IF NOT EXISTS trip_notification_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id UUID NOT NULL REFERENCES trip_notifications(id) ON DELETE CASCADE,
  attempt_no INTEGER NOT NULL CHECK (attempt_no >= 1),
  http_status INTEGER,
  provider_message_id TEXT,
  response_snippet TEXT,
  error_message TEXT,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trip_notification_attempts_notification
  ON trip_notification_attempts(notification_id, attempted_at DESC);

ALTER TABLE trip_notification_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON trip_notification_attempts FROM anon, authenticated;

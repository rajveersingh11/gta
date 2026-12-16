CREATE TABLE IF NOT EXISTS auth_sessions (
  id UUID PRIMARY KEY,
  user_id TEXT NOT NULL,
  role VARCHAR(20) NOT NULL CHECK (role IN ('admin', 'client', 'partner', 'driver')),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_auth_sessions_user_active
  ON auth_sessions(user_id, expires_at DESC)
  WHERE revoked_at IS NULL;

ALTER TABLE auth_sessions ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS auth_audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type VARCHAR(40) NOT NULL,
  outcome VARCHAR(12) NOT NULL CHECK (outcome IN ('SUCCESS', 'FAILURE', 'THROTTLED')),
  actor_id TEXT,
  actor_role VARCHAR(20),
  identifier_hash VARCHAR(64) NOT NULL,
  address_hash VARCHAR(64) NOT NULL,
  user_agent VARCHAR(300),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_auth_audit_events_created
  ON auth_audit_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_auth_audit_events_actor
  ON auth_audit_events(actor_id, created_at DESC)
  WHERE actor_id IS NOT NULL;

ALTER TABLE auth_audit_events ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS auth_rate_limits (
  bucket_key VARCHAR(64) PRIMARY KEY,
  window_started_at TIMESTAMPTZ NOT NULL,
  request_count INTEGER NOT NULL CHECK (request_count > 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE auth_rate_limits ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION consume_auth_rate_limit(
  p_bucket_key VARCHAR,
  p_limit INTEGER,
  p_window_seconds INTEGER
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  current_window TIMESTAMPTZ;
  current_count INTEGER;
BEGIN
  IF p_limit < 1 OR p_window_seconds < 1 OR length(p_bucket_key) <> 64 THEN
    RAISE EXCEPTION 'Invalid rate limit parameters';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_bucket_key, 0));

  SELECT window_started_at, request_count
    INTO current_window, current_count
    FROM auth_rate_limits
    WHERE bucket_key = p_bucket_key
    FOR UPDATE;

  IF NOT FOUND OR current_window <= NOW() - make_interval(secs => p_window_seconds) THEN
    INSERT INTO auth_rate_limits (bucket_key, window_started_at, request_count, updated_at)
    VALUES (p_bucket_key, NOW(), 1, NOW())
    ON CONFLICT (bucket_key) DO UPDATE
      SET window_started_at = EXCLUDED.window_started_at,
          request_count = 1,
          updated_at = NOW();
    RETURN TRUE;
  END IF;

  UPDATE auth_rate_limits
    SET request_count = request_count + 1,
        updated_at = NOW()
    WHERE bucket_key = p_bucket_key
    RETURNING request_count INTO current_count;

  RETURN current_count <= p_limit;
END;
$$;

REVOKE ALL ON FUNCTION consume_auth_rate_limit(VARCHAR, INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION consume_auth_rate_limit(VARCHAR, INTEGER, INTEGER) TO service_role;

REVOKE ALL ON auth_sessions FROM anon, authenticated;
REVOKE ALL ON auth_audit_events FROM anon, authenticated;
REVOKE ALL ON auth_rate_limits FROM anon, authenticated;

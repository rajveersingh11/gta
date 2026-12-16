CREATE INDEX IF NOT EXISTS idx_auth_rate_limits_updated_at
  ON auth_rate_limits(updated_at);

CREATE OR REPLACE FUNCTION purge_expired_auth_rate_limits()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  deleted_count INTEGER;
BEGIN
  DELETE FROM auth_rate_limits
  WHERE updated_at < NOW() - INTERVAL '1 day';

  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$;

REVOKE ALL ON FUNCTION purge_expired_auth_rate_limits() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION purge_expired_auth_rate_limits() TO service_role;

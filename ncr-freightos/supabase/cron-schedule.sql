-- NCR FreightOS — Supabase pg_cron Schedule Reference
-- Run manually in the Supabase SQL Editor AFTER applying migrations 001–020
-- and enabling the pg_cron (and optionally pg_net) extensions.

-- 1. Hourly purge of expired/completed trip driver locations and consents
SELECT cron.schedule(
  'ncr-freightos-purge-driver-locations',
  '0 * * * *',
  $$SELECT purge_expired_driver_locations();$$
);

-- 2. Daily purge of expired rate-limit buckets
SELECT cron.schedule(
  'ncr-freightos-purge-rate-limits',
  '15 2 * * *',
  $$SELECT purge_expired_auth_rate_limits();$$
);

-- 3. Optional: Hourly notification dispatcher via pg_net
-- Replace <APP_ORIGIN> and <NOTIFICATION_CRON_SECRET> before uncommenting,
-- or trigger POST https://<APP_ORIGIN>/api/notifications/dispatch from your hosting cron.
--
-- SELECT cron.schedule(
--   'ncr-freightos-dispatch-notifications',
--   '5 * * * *',
--   $$
--   SELECT net.http_post(
--     url := 'https://<APP_ORIGIN>/api/notifications/dispatch',
--     headers := jsonb_build_object(
--       'Authorization', 'Bearer <NOTIFICATION_CRON_SECRET>',
--       'Content-Type', 'application/json'
--     ),
--     body := '{}'::jsonb
--   );
--   $$
-- );

-- 4. Optional: Recurring booking templates are triggered manually via "Create Trip Now"
--    in /client/recurring (duplicate-run guarded by UNIQUE (recurring_template_id, trip_date)).
--    If you later add a cron trigger endpoint, schedule it here using pg_net with a dedicated secret.

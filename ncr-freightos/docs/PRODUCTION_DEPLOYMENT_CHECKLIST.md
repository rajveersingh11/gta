# Production Deployment Checklist

## Authentication

- Run `npm run check:production-env` before starting the production server; it validates the session secret, HTTPS origin, Supabase URL, and service-role key without printing secret values.
- Set a unique high-entropy `SESSION_SECRET`.
- Set `ENABLE_DEMO_AUTH=false`.
- Set `APP_ORIGIN` to the canonical HTTPS origin; all mutating `/api/*` requests are origin-checked, except signed webhooks.
- Apply the auth-controls migration before deploying routes that issue sessions or enforce distributed login limits.
- Configure Firebase production credentials or disable password fallback.
- Set a unique `ADMIN_INVITE_CODE` or disable public admin signup and provision the first administrator through a controlled process.
- Remove default demo credentials before user-facing deployment.
- Verify production rejects sandbox OTP, cross-origin writes, and invalidated sessions.
- Confirm authentication audit events and rate-limit buckets are being written to Supabase.
- Verify cross-role API access and portal redirects.

## Database

- Apply `supabase/migrations/001_init.sql`.
- Apply `supabase/migrations/002_eta_and_notifications.sql`.
- Apply `supabase/migrations/003_auth_controls.sql`.
- Apply `supabase/migrations/004_operational_audit.sql`.
- Apply `supabase/migrations/005_notification_delivery.sql`.
- Apply `supabase/migrations/006_restrict_direct_table_access.sql`.
- Apply `supabase/migrations/007_driver_location.sql`.
- Apply `supabase/migrations/008_trip_cancellations.sql`.
- Apply `supabase/migrations/009_bank_reconciliation.sql`. Resolve any duplicate successful UTRs before migration 009; it intentionally fails closed if historical duplicates exist.
- Apply `supabase/migrations/010_trip_costs_utilization.sql`.
- Apply `supabase/migrations/011_client_locations.sql`.
- Apply `supabase/migrations/012_trip_cost_evidence.sql`.
- Apply `supabase/migrations/013_client_account_change_requests.sql`.
- Apply `supabase/migrations/014_rate_limit_cleanup.sql`.
- Verify client account and invoice changes remain pending until an administrator approves them; invoice changes must update only the selected client-owned trip and reject duplicate invoice numbers.
- Confirm Supabase storage buckets and signed URL policies.
- Enable row-level security and review every table policy.
- Confirm anon/authenticated database roles cannot access private operational tables; application APIs must continue to apply their explicit tenant scoping before using service-role queries.
- Confirm operational audit events are searchable and define retention/access review.
- Review the configured limits for trip creation, uploads, reconciliation, fleet writes, cancellation, and client correction requests against observed production traffic.
- Configure database backups and restore testing.
- Schedule `SELECT purge_expired_driver_locations();` at least hourly using the deployed Supabase scheduler. Verify that locations are deleted after trip completion or consent expiry.
- Schedule `SELECT purge_expired_auth_rate_limits();` daily and verify expired limiter buckets are removed.

## Integrations

- Set Cashfree production client credentials and webhook secret.
- Configure the Cashfree webhook endpoint and verify signatures.
- Configure Firebase ID token verification.
- To enable ETA, overdue-trip, and POD reminders, configure an HTTPS provider endpoint, its bearer token, and a high-entropy `NOTIFICATION_CRON_SECRET`.
- Schedule authenticated `POST /api/notifications/dispatch` calls at least hourly. It queues opt-in overdue-trip alerts and daily POD reminders before dispatching. The provider endpoint must accept the channel, recipient, message, event type, and idempotency key payload.
- Test client opt-in and opt-out, provider failures, retry limits, and duplicate delivery behavior before enabling production notifications.
- Bank statement reconciliation accepts CSV headers `utr,amount,date,direction` with ISO dates and `CREDIT`/`DEBIT` direction values. Review exact and ambiguous matches before posting; validate duplicate UTR cleanup before the unique index migration.
- Set `NEXT_PUBLIC_MEDIA_BASE_URL` only when the CDN or public bucket is ready.
- Replace placeholder firm GSTIN, PAN, bank, address, and document values.

## Media

- Verify all MP4 assets under `public/videos/` exist.
- Confirm posters and captions under `public/images/` and `public/captions/`.
- Run `npm run verify:media` against the deployed build.
- Test reduced-motion fallback and mobile playback.

## Validation

- Run `npm run lint`.
- Run `npm run build`.
- Run `npm run verify:app`.
- Run `npm run verify:media`.
- Run `npm run smoke:browser` against the deployed URL.
- Require the `.github/workflows/ci.yml` checks to pass before merging.
- Configure repository branch protection to require the `CI / verify` job; the workflow alone does not enforce merge protection.
- Verify public tracking does not expose financial or private owner data.
- Verify client invoice/payment history displays only client-owned balances and successful client receipts; test both downloadable CSV statements for spreadsheet-formula injection and private payout/UTR leakage.

## Release

- Use HTTPS and production-only environment variables.
- Set appropriate cache and security headers.
- Confirm logs do not contain secrets or full session tokens.
- Record a rollback commit and database migration rollback plan.
- Monitor authentication, 5xx errors, payment webhooks, uploads, and media 404s.

# Production Deployment Checklist

## Authentication

- Run `npm run check:production-env` before starting the production server; it validates `SESSION_SECRET`, HTTPS `APP_ORIGIN`, HTTPS `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, rejects `ENABLE_DEMO_AUTH=true` and weak/default `ADMIN_INVITE_CODE`, and enforces all-or-nothing Cashfree and notification groups whenever any variable in those groups is set (without printing secret values).
- Provision the first production administrator via `node scripts/bootstrap-admin.mjs` (set `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_NAME`, `BOOTSTRAP_ADMIN_PASSWORD` temporarily; run `--dry-run` first to verify). Clear `BOOTSTRAP_ADMIN_PASSWORD` afterwards and disable/rotate `ADMIN_INVITE_CODE` if public admin signup is not needed.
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
- Apply `supabase/migrations/015_user_deactivation_and_audit_immutability.sql`.
- Apply `supabase/migrations/016_notification_outbox_v2.sql`.
- Apply `supabase/migrations/017_halting_evidence_and_cost_approvals.sql`.
- Apply `supabase/migrations/018_eta_metadata_and_account_change_fixes.sql`.
- Apply `supabase/migrations/019_recurring_bookings_and_location_defaults.sql`.
- Apply `supabase/migrations/020_invoice_disputes.sql`.
- Apply `supabase/migrations/021_fleets_and_members.sql` (normalized `fleets` + `fleet_members` tables with idempotent backfill).
- Apply `supabase/migrations/022_compliance_enhancements.sql` (vehicle `emission_class`/`puc_expiry`, `trips.eway_bill_valid_until`, `firm_settings.grap_stage`).
- Run `npm run verify:migrations` before applying SQL changes to verify sequential numbering, RLS, and `anon`/`authenticated` revokes.
- Review and schedule jobs from `supabase/cron-schedule.sql` (`pg_cron`, optional `pg_net`).
- Verify client account and invoice changes remain pending until an administrator approves them; invoice changes must update only the selected client-owned trip and reject duplicate invoice numbers.
- Confirm Supabase storage buckets and signed URL policies.
- Enable row-level security and review every table policy.
- Confirm anon/authenticated database roles cannot access private operational tables; application APIs must continue to apply their explicit tenant scoping before using service-role queries.
- Confirm operational audit events are searchable and define retention/access review.
- Review the configured limits for trip creation, uploads, reconciliation, fleet writes, cancellation, and client correction requests against observed production traffic.
- Configure database backups and restore testing per [`docs/BACKUP_AND_RESTORE_RUNBOOK.md`](./BACKUP_AND_RESTORE_RUNBOOK.md).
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

- Run `npm run verify:migrations`.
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
- Verify security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`, and `Content-Security-Policy-Report-Only`) are returned by the deployed origin; promote CSP from `Report-Only` to enforcing after verifying PDF, Firebase Auth, and media playback logs.
- Confirm logs do not contain secrets or full session tokens, and verify `x-request-id` echoes on API responses for correlation with `operational_audit_events`.
- Monitor authentication, 5xx errors, payment webhooks, uploads, and media 404s.

### Rollout Gates (Go / No-Go)

- [ ] `CI / verify` green on release commit and branch protection enabled on `main`.
- [ ] Migrations `001`–`022` applied and verified in staging Supabase (confirm `pgcrypto` enabled for migration `013` and `claim_trip_notifications` / `purge_*` RPC permissions).
- [ ] `npm run check:production-env` passes against production environment values.
- [ ] Owner sign-off on backup/restore drill below and alert routing owner assigned.

### Rollback Procedure

- **App rollback:** Redeploy the recorded previous known-good commit SHA and rerun post-deploy checks below.
- **Database rollback:** Take a pre-migration Supabase snapshot before applying migrations. Prefer forward-fix migrations for additive schema changes (`002`–`022`); only restore from snapshot when a breaking migration fails before accepting new writes.
- **Emergency payout halt:** Disable `CASHFREE_PAYOUT_CLIENT_ID`/`SECRET` or halt writes; payouts fail closed (`503`) in production without simulating UTRs.

### Backup, Recovery & Ownership Sign-Off

| Field | Target / Owner | Verification Evidence |
| --- | --- | --- |
| RPO (max data loss) | _TBD (e.g., <= 1 hour)_ | _Supabase backup tier / PITR config link_ |
| RTO (max restore time) | _TBD (e.g., <= 2 hours)_ | _Latest restore drill date & log link_ |
| On-call / Release Owner | _TBD_ | _Alert channel / escalation contact_ |
| Last Restore Drill | _Pending_ | _Verified staging table counts & login check_ |

### Post-Deploy Verification

- Confirm `GET /api/health` returns `200` with `"mode": "SUPABASE"` and `"status": "healthy"`.
- Confirm unauthenticated `GET /api/firm-settings` returns `401` and `GET /api/trips` returns `401`.
- Confirm `GET /api/track?lr=GTA/26-27/0001` (or live LR) returns no financial/owner PII.
- Confirm `PATCH /api/firm-settings` writes a `FIRM_SETTINGS_UPDATED` row with redacted details in `/admin/audit`.
- Confirm `POST /api/webhooks/autocollect` rejects stale timestamps / invalid signatures (`401`).
- Run `npm run smoke:browser` and `npm run verify:media` against the deployed HTTPS origin.

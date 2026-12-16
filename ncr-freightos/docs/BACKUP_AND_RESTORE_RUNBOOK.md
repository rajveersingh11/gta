# Backup, Recovery & Restore Drill Runbook

This runbook defines repeatable backup, recovery, and ownership procedures for **NCR FreightOS** once connected to a live Supabase PostgreSQL project.

## 1. Recovery Objectives & Retention Matrix

| Objective | Target (Confirm Before Go-Live) | Backing Mechanism | Evidence / Status |
| --- | --- | --- | --- |
| **RPO** (max acceptable data loss) | `<= 1 hour` (or `<= 24 hours` on daily backups) | Supabase Point-in-Time Recovery (PITR) or scheduled daily backups | _Pending live Supabase tier selection_ |
| **RTO** (max time to restore service) | `<= 2 hours` | Supabase PITR restore to new project + redeploy / DNS switch | _Pending first timed restore drill_ |
| **DB Backup Retention** | Daily: 30 days; Monthly snapshots: 12 months (7 yrs for GST ledger exports) | Supabase automated backups + encrypted offsite `pg_dump` archives | _Pending offsite storage setup_ |
| **Encryption** | AES-256 at rest; TLS 1.2+ in transit | Supabase managed encryption + `gpg`/KMS on manual exports | _Pending verification_ |
| **Private Storage Buckets** | `pod-photos`, `kyc-docs`, `trip-cost-evidence`, `halting-evidence` | Export bucket inventory separately (DB backups do **not** include object bytes) | _Pending object-sync job_ |

## 2. Manual Encrypted Logical Backup (`pg_dump`)

Run from an ops workstation with `pg_dump` installed (never commit dumps to Git):

```bash
# Replace <DIRECT_DB_URI> with the direct Postgres SSL URI from Supabase settings.
pg_dump "<DIRECT_DB_URI>" \
  --format=custom \
  --no-owner \
  --no-acl \
  --schema=public \
  --file="ncr-freightos-$(date -u +%Y%m%dT%H%M%SZ).dump"
```

Verify archive integrity immediately without modifying production:

```bash
pg_restore --list "ncr-freightos-<TIMESTAMP>.dump" | head -n 40
```

Encrypt offsite copies before uploading to cold object storage (example with `gpg` or your cloud KMS).

## 3. Restore Drill Procedure (Staging Project Only)

Run **before production launch** and **quarterly** thereafter:

1. Provision an isolated staging Supabase project (never restore onto production directly).
2. Restore the dump (or trigger Supabase PITR into the staging branch):
   ```bash
   pg_restore --clean --if-exists --no-owner --no-acl \
     --dbname="<STAGING_DB_URI>" "ncr-freightos-<TIMESTAMP>.dump"
   ```
3. Run the verification queries below against staging:
   ```sql
   SELECT table_name,
          (xpath('/row/cnt/text()', query_to_xml(format('SELECT count(*) AS cnt FROM %I.%I', table_schema, table_name), false, true, '')))[1]::text::int AS row_count
   FROM information_schema.tables
   WHERE table_schema = 'public'
   ORDER BY table_name;

   -- Confirm append-only audit triggers exist
   SELECT tgname, tgrelid::regclass
   FROM pg_trigger
   WHERE tgname LIKE '%audit%' AND NOT tgisinternal;

   -- Confirm pg_cron jobs are scheduled (when pg_cron is enabled)
   SELECT jobname, schedule, active FROM cron.job ORDER BY jobname;
   ```
4. Point a temporary app instance at staging and confirm:
   - `GET /api/health` returns `200` with `"mode": "SUPABASE"` and `"status": "healthy"`.
   - Admin login works and `/admin/audit`, `/admin/dispatch`, and `/client/invoices` render expected row counts.
   - Run `npm run smoke:browser` with `TEST_BASE_URL=<STAGING_URL>`.
5. Record the drill outcome in the table below and destroy/clean temporary dump files.

## 4. Drill & Ownership Sign-Off Log

| Date | Performed By | Backup Source | Restored To | Measured RTO | Row Counts Verified | Result / Notes |
| --- | --- | --- | --- | --- | --- | --- |
| _Pending_ | _TBD_ | _TBD_ | _Staging_ | _TBD_ | _Pending_ | _Required before go-live_ |

-- Migration 023: P1 Operational Guardrails
-- Adds OTP-verified consignee e-POD columns, detention clock free-hours config,
-- and client credit-limit / credit-hold controls. Strictly additive & idempotent.

ALTER TABLE trips
  ADD COLUMN IF NOT EXISTS pod_otp_code TEXT,
  ADD COLUMN IF NOT EXISTS pod_otp_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS pod_otp_attempts INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS detention_free_hours INTEGER NOT NULL DEFAULT 24;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'trips_detention_free_hours_check'
  ) THEN
    ALTER TABLE trips
      ADD CONSTRAINT trips_detention_free_hours_check
      CHECK (detention_free_hours BETWEEN 1 AND 168);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'trips_pod_otp_attempts_check'
  ) THEN
    ALTER TABLE trips
      ADD CONSTRAINT trips_pod_otp_attempts_check
      CHECK (pod_otp_attempts >= 0);
  END IF;
END $$;

ALTER TABLE clients
  ADD COLUMN IF NOT EXISTS credit_limit_inr NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS credit_hold BOOLEAN NOT NULL DEFAULT FALSE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'clients_credit_limit_nonneg_check'
  ) THEN
    ALTER TABLE clients
      ADD CONSTRAINT clients_credit_limit_nonneg_check
      CHECK (credit_limit_inr IS NULL OR credit_limit_inr >= 0);
  END IF;
END $$;

ALTER TABLE firm_settings
  ADD COLUMN IF NOT EXISTS detention_free_hours_default INTEGER NOT NULL DEFAULT 24;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'firm_settings_detention_free_hours_check'
  ) THEN
    ALTER TABLE firm_settings
      ADD CONSTRAINT firm_settings_detention_free_hours_check
      CHECK (detention_free_hours_default BETWEEN 1 AND 168);
  END IF;
END $$;

COMMENT ON COLUMN trips.pod_otp_code IS '6-digit consignee delivery OTP (never returned in driver/partner/public projections).';
COMMENT ON COLUMN trips.pod_otp_verified_at IS 'Timestamp when consignee OTP matched on delivery closure.';
COMMENT ON COLUMN trips.pod_otp_attempts IS 'Failed delivery OTP attempts (capped at 5 before admin reset).';
COMMENT ON COLUMN trips.detention_free_hours IS 'Free gate waiting hours before halting/detention accrues.';
COMMENT ON COLUMN clients.credit_limit_inr IS 'Optional credit ceiling in INR; NULL means unlimited.';
COMMENT ON COLUMN clients.credit_hold IS 'When true, blocks new client self-bookings and requires admin override.';

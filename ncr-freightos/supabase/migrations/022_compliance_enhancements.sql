-- Wave E (P0 Compliance): Delhi NCR CAQM BS-IV/PUC emission tracking,
-- E-Way Bill validity expiry, and GRAP stage advisory setting.

ALTER TABLE vehicles
  ADD COLUMN IF NOT EXISTS emission_class VARCHAR(24)
    CHECK (emission_class IS NULL OR emission_class IN ('DIESEL_BS6', 'CNG', 'LNG', 'ELECTRIC', 'DIESEL_BS4_OR_OLDER')),
  ADD COLUMN IF NOT EXISTS puc_expiry DATE;

ALTER TABLE trips
  ADD COLUMN IF NOT EXISTS eway_bill_valid_until TIMESTAMPTZ;

ALTER TABLE firm_settings
  ADD COLUMN IF NOT EXISTS grap_stage VARCHAR(12) NOT NULL DEFAULT 'NONE'
    CHECK (grap_stage IN ('NONE', 'STAGE_1', 'STAGE_2', 'STAGE_3', 'STAGE_4'));

UPDATE vehicles
SET emission_class = CASE
  WHEN bs6_ncr_compliant = TRUE THEN 'DIESEL_BS6'
  ELSE 'DIESEL_BS4_OR_OLDER'
END
WHERE emission_class IS NULL;

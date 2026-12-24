-- ============================================================================
-- NCR FREIGHTOS — PRODUCTION POSTGRESQL SCHEMA (SUPABASE)
-- Asset-Light GTA (5% GST RCM SAC 996511 | 0% TDS Sec 393(4) | 80/20 Cashflow)
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- 0. FIRM SETTINGS (Editable GTA Entity, Statutory & Bank Details)
CREATE TABLE IF NOT EXISTS firm_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  trade_name TEXT NOT NULL DEFAULT 'M/s NCR Rapid Containers (GTA)',
  proprietor_name TEXT NOT NULL DEFAULT '[Proprietor Full Name]',
  registered_address TEXT NOT NULL DEFAULT 'Sector 63, Noida, Gautam Buddha Nagar, UP - 201301',
  gstin VARCHAR(15) NOT NULL DEFAULT '09ABCDE1234F1Z5',
  pan VARCHAR(10) NOT NULL DEFAULT 'ABCDE1234F',
  udyam_no TEXT NOT NULL DEFAULT 'UDYAM-UP-XX-XXXXXXX',
  sac_code VARCHAR(10) NOT NULL DEFAULT '996511',
  ops_phone VARCHAR(20) NOT NULL DEFAULT '+91-9876543210',
  accounts_email TEXT NOT NULL DEFAULT 'accounts@ncrfreightos.in',
  ops_email TEXT NOT NULL DEFAULT 'ops@ncrfreightos.in',
  bank_account_name TEXT NOT NULL DEFAULT 'NCR Rapid Containers',
  bank_name_branch TEXT NOT NULL DEFAULT 'HDFC Bank, Sector 63 Noida',
  bank_account_no TEXT NOT NULL DEFAULT 'XXXXXXXXXXXX',
  bank_ifsc VARCHAR(11) NOT NULL DEFAULT 'HDFC0000001',
  doc_gst_reg06_url TEXT,
  doc_pan_card_url TEXT,
  doc_cancelled_cheque_url TEXT,
  doc_udyam_cert_url TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO firm_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- 1. CLIENTS (SME Factories & Shippers)
CREATE TABLE IF NOT EXISTS clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_uid TEXT UNIQUE,
  company_name TEXT NOT NULL,
  gstin VARCHAR(15) UNIQUE NOT NULL,
  state_code VARCHAR(2) NOT NULL DEFAULT '09',
  industrial_hub TEXT,
  billing_address TEXT NOT NULL,
  dispatch_contact TEXT,
  dispatch_whatsapp VARCHAR(15) NOT NULL,
  accounts_email TEXT,
  virtual_account_no VARCHAR(30) UNIQUE, -- Cashfree AutoCollect VA
  payment_terms TEXT NOT NULL DEFAULT '80% Advance / 20% POD',
  credit_days INT NOT NULL DEFAULT 7,
  is_rcm_applicable BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. VEHICLES (Verified Market Trucks & RC-Matched Owner KYC)
CREATE TABLE IF NOT EXISTS vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_auth_uid TEXT,
  vehicle_number VARCHAR(20) UNIQUE NOT NULL,
  vehicle_type VARCHAR(30) NOT NULL, -- 14ft Closed, 17ft Closed, 20ft Closed, 32ft SXL, 32ft MXL
  owner_name TEXT NOT NULL,
  owner_pan VARCHAR(10) NOT NULL,
  owner_phone VARCHAR(15) NOT NULL,
  bank_account_no TEXT NOT NULL,
  bank_ifsc VARCHAR(11) NOT NULL,
  cashfree_bene_id VARCHAR(50),
  tds_declaration_signed BOOLEAN NOT NULL DEFAULT FALSE, -- Sec 393(4) <= 10 trucks
  rc_verified_mparivahan BOOLEAN NOT NULL DEFAULT FALSE,
  bs6_ncr_compliant BOOLEAN NOT NULL DEFAULT TRUE,
  insurance_expiry DATE,
  fitness_expiry DATE,
  is_blacklisted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. TRIPS (Core Dispatch, 10-Point KYC, Bolt Seal & POD Lifecycle)
CREATE TABLE IF NOT EXISTS trips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lr_number VARCHAR(30) UNIQUE NOT NULL,
  trip_date DATE NOT NULL DEFAULT CURRENT_DATE,
  client_id UUID NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
  vehicle_id UUID REFERENCES vehicles(id) ON DELETE RESTRICT,
  driver_name TEXT NOT NULL,
  driver_phone VARCHAR(15) NOT NULL,
  driver_dl_no VARCHAR(30),
  driver_token TEXT NOT NULL DEFAULT encode(extensions.gen_random_bytes(16), 'hex'),
  origin_hub TEXT NOT NULL,
  destination_hub TEXT NOT NULL,
  consignee_name TEXT,
  consignee_address TEXT,
  consignee_gstin VARCHAR(15),
  no_of_pkgs INT DEFAULT 0,
  goods_description TEXT,
  actual_weight_kg NUMERIC(10,2),
  charged_weight_kg NUMERIC(10,2),
  party_invoice_no TEXT,
  party_invoice_date DATE,
  party_invoice_value NUMERIC(12,2),
  eway_bill_no VARCHAR(20),
  bolt_seal_number VARCHAR(30),
  freight_basis VARCHAR(20) NOT NULL DEFAULT 'TBB', -- TBB | Paid | To Pay
  gst_payable_by VARCHAR(20) NOT NULL DEFAULT 'Consignor', -- Consignor | Consignee
  kyc_checklist JSONB NOT NULL DEFAULT '{}'::jsonb,
  kyc_complete BOOLEAN NOT NULL DEFAULT FALSE,
  empty_photo_url TEXT,
  loading_50_photo_url TEXT,
  loading_100_photo_url TEXT,
  seal_photo_url TEXT,
  pod_photo_url TEXT,
  reported_at TIMESTAMPTZ,
  unloaded_at TIMESTAMPTZ,
  pod_status VARCHAR(25) NOT NULL DEFAULT 'Booked', -- Booked | Gate KYC | In Transit | Digital POD | Hard Copy POD | Settled
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. FINANCIALS (80/20 Margin & Working Capital Ledger)
CREATE TABLE IF NOT EXISTS financials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID UNIQUE NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  invoice_no VARCHAR(30) UNIQUE,
  invoice_date DATE,
  due_date DATE,
  client_freight NUMERIC(12,2) NOT NULL DEFAULT 0,
  client_halting NUMERIC(12,2) NOT NULL DEFAULT 0,
  extra_charges NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_client_bill NUMERIC(12,2) GENERATED ALWAYS AS (client_freight + client_halting + extra_charges) STORED,
  truck_hire NUMERIC(12,2) NOT NULL DEFAULT 0,
  truck_halting NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_truck_pay NUMERIC(12,2) GENERATED ALWAYS AS (truck_hire + truck_halting) STORED,
  gross_profit NUMERIC(12,2) GENERATED ALWAYS AS ((client_freight + client_halting + extra_charges) - (truck_hire + truck_halting)) STORED,
  margin_pct NUMERIC(6,2) GENERATED ALWAYS AS (
    CASE WHEN (client_freight + client_halting + extra_charges) > 0
      THEN ROUND((((client_freight + client_halting + extra_charges) - (truck_hire + truck_halting)) / (client_freight + client_halting + extra_charges)) * 100, 2)
      ELSE 0
    END
  ) STORED,
  client_adv_recd NUMERIC(12,2) NOT NULL DEFAULT 0,
  client_bal_recd NUMERIC(12,2) NOT NULL DEFAULT 0,
  client_pending NUMERIC(12,2) GENERATED ALWAYS AS ((client_freight + client_halting + extra_charges) - (client_adv_recd + client_bal_recd)) STORED,
  truck_adv_paid NUMERIC(12,2) NOT NULL DEFAULT 0,
  truck_bal_paid NUMERIC(12,2) NOT NULL DEFAULT 0,
  truck_pending NUMERIC(12,2) GENERATED ALWAYS AS ((truck_hire + truck_halting) - (truck_adv_paid + truck_bal_paid)) STORED,
  trip_cash_flow NUMERIC(12,2) GENERATED ALWAYS AS ((client_adv_recd + client_bal_recd) - (truck_adv_paid + truck_bal_paid)) STORED,
  admin_credit_override BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. PAYMENT EVENTS (UTR & Cashfree Audit Trail)
CREATE TABLE IF NOT EXISTS payment_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  event_type VARCHAR(30) NOT NULL, -- CLIENT_ADV_IN | CLIENT_BAL_IN | TRUCK_ADV_OUT | TRUCK_BAL_OUT
  rail VARCHAR(30) NOT NULL, -- CASHFREE_VA | CASHFREE_IMPS | MANUAL_NEFT_IMPS | MANUAL_UPI
  amount NUMERIC(12,2) NOT NULL,
  utr_number VARCHAR(64),
  transfer_id VARCHAR(64) UNIQUE,
  status VARCHAR(20) NOT NULL DEFAULT 'SUCCESS', -- PENDING | SUCCESS | FAILED
  raw_payload JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. PORTAL USERS (Admin, Client & Truck Owner Accounts)
CREATE TABLE IF NOT EXISTS portal_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  phone VARCHAR(15),
  password_hash TEXT,
  firebase_uid TEXT UNIQUE,
  role VARCHAR(20) NOT NULL CHECK (role IN ('admin', 'client', 'partner')),
  display_name TEXT NOT NULL,
  client_id UUID REFERENCES clients(id) ON DELETE SET NULL,
  owner_pan VARCHAR(10),
  owner_phone VARCHAR(15),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. PARTNER DRIVERS (Truck Owner Driver Directory & Sarathi KYC)
CREATE TABLE IF NOT EXISTS drivers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_pan VARCHAR(10) NOT NULL,
  owner_phone VARCHAR(15),
  driver_name TEXT NOT NULL,
  driver_phone VARCHAR(15) NOT NULL,
  driver_dl_no VARCHAR(30) NOT NULL,
  dl_verified_sarathi BOOLEAN NOT NULL DEFAULT FALSE,
  aadhaar_last4 VARCHAR(4),
  assigned_vehicle_id UUID REFERENCES vehicles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. HALTING CLAIMS (Partner Detention Requests & Admin Approval)
CREATE TABLE IF NOT EXISTS halting_claims (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  lr_number VARCHAR(30) NOT NULL,
  owner_pan VARCHAR(10) NOT NULL,
  days INT NOT NULL CHECK (days > 0),
  rate_per_day NUMERIC(10,2) NOT NULL,
  amount NUMERIC(12,2) NOT NULL,
  reason TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. QUOTE LEADS (Public Website Spot Quote & Vendor Packet Inquiries)
CREATE TABLE IF NOT EXISTS quote_leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_name TEXT NOT NULL,
  company_name TEXT NOT NULL,
  phone_whatsapp VARCHAR(15) NOT NULL,
  origin_hub TEXT NOT NULL,
  destination_hub TEXT NOT NULL,
  vehicle_type VARCHAR(30) NOT NULL,
  request_type VARCHAR(25) NOT NULL DEFAULT 'SPOT_QUOTE' CHECK (request_type IN ('SPOT_QUOTE', 'VENDOR_PACKET')),
  notes TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW', 'QUOTED', 'CONVERTED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- PERFORMANCE INDEXES
CREATE INDEX IF NOT EXISTS idx_quote_leads_created ON quote_leads(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_halting_claims_trip_id ON halting_claims(trip_id);
CREATE INDEX IF NOT EXISTS idx_drivers_owner_pan ON drivers(owner_pan);
CREATE INDEX IF NOT EXISTS idx_portal_users_email ON portal_users(email);
CREATE INDEX IF NOT EXISTS idx_trips_client_id ON trips(client_id);
CREATE INDEX IF NOT EXISTS idx_trips_vehicle_id ON trips(vehicle_id);
CREATE INDEX IF NOT EXISTS idx_trips_trip_date ON trips(trip_date DESC);
CREATE INDEX IF NOT EXISTS idx_trips_pod_status ON trips(pod_status);
CREATE INDEX IF NOT EXISTS idx_payment_events_trip_id ON payment_events(trip_id);
CREATE INDEX IF NOT EXISTS idx_vehicles_owner_pan ON vehicles(owner_pan);

-- ENABLE ROW-LEVEL SECURITY (RLS)
ALTER TABLE firm_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE portal_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE drivers ENABLE ROW LEVEL SECURITY;
ALTER TABLE halting_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE quote_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE financials ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_events ENABLE ROW LEVEL SECURITY;

-- Note: Option A hybrid auth verifies Firebase JWTs in Next.js server routes
-- and accesses Supabase via Service Role with strict tenant/role scoping.
-- Direct anon access is denied by default when RLS is enabled without public policies.

-- PRIVATE STORAGE BUCKETS (serve only via short-lived Signed URLs)
INSERT INTO storage.buckets (id, name, public)
VALUES ('kyc-docs', 'kyc-docs', FALSE), ('pod-photos', 'pod-photos', FALSE)
ON CONFLICT (id) DO NOTHING;

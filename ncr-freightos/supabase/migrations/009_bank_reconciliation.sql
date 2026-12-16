CREATE TABLE IF NOT EXISTS bank_reconciliation_imports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  uploaded_by TEXT NOT NULL,
  filename TEXT NOT NULL,
  row_count INTEGER NOT NULL CHECK (row_count BETWEEN 1 AND 2000),
  status VARCHAR(20) NOT NULL DEFAULT 'PREVIEWED'
    CHECK (status IN ('PREVIEWED', 'PARTIAL', 'COMPLETED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bank_reconciliation_rows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  import_id UUID NOT NULL REFERENCES bank_reconciliation_imports(id) ON DELETE CASCADE,
  row_number INTEGER NOT NULL,
  utr_number VARCHAR(64) NOT NULL,
  transaction_date DATE NOT NULL,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  direction VARCHAR(10) NOT NULL CHECK (direction IN ('CREDIT', 'DEBIT')),
  status VARCHAR(20) NOT NULL
    CHECK (status IN ('MATCHED', 'REVIEW', 'DUPLICATE', 'POSTED', 'REJECTED')),
  match_type VARCHAR(10) CHECK (match_type IN ('EXACT', 'MANUAL')),
  trip_id UUID REFERENCES trips(id) ON DELETE RESTRICT,
  event_type VARCHAR(30),
  candidates JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(candidates) = 'array'),
  review_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (import_id, row_number)
);

CREATE INDEX IF NOT EXISTS idx_bank_reconciliation_rows_batch
  ON bank_reconciliation_rows(import_id, status, row_number);

ALTER TABLE bank_reconciliation_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE bank_reconciliation_rows ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON bank_reconciliation_imports, bank_reconciliation_rows
  FROM anon, authenticated;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM payment_events
    WHERE status = 'SUCCESS'
      AND utr_number IS NOT NULL
      AND btrim(utr_number) <> ''
    GROUP BY upper(btrim(utr_number))
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate successful UTRs exist; review payment_events before applying migration 009';
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_events_success_utr
  ON payment_events(upper(btrim(utr_number)))
  WHERE status = 'SUCCESS' AND utr_number IS NOT NULL AND btrim(utr_number) <> '';

CREATE OR REPLACE FUNCTION find_successful_payment_utrs(utr_numbers TEXT[])
RETURNS TABLE(normalized_utr TEXT)
LANGUAGE SQL
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT DISTINCT upper(btrim(event.utr_number))
  FROM payment_events AS event
  WHERE event.status = 'SUCCESS'
    AND upper(btrim(event.utr_number)) = ANY(utr_numbers);
$$;

CREATE OR REPLACE FUNCTION commit_bank_reconciliation_row(
  reconciliation_row_id UUID,
  administrator_id TEXT
)
RETURNS SETOF bank_reconciliation_rows
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  import_row bank_reconciliation_rows%ROWTYPE;
  financial_row financials%ROWTYPE;
  current_pod_status VARCHAR(25);
  advance_target NUMERIC(12, 2);
BEGIN
  SELECT * INTO import_row
  FROM bank_reconciliation_rows
  WHERE id = reconciliation_row_id
  FOR UPDATE;

  IF NOT FOUND OR import_row.status <> 'MATCHED' OR import_row.trip_id IS NULL THEN
    RAISE EXCEPTION 'Only matched reconciliation rows can be posted';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(upper(btrim(import_row.utr_number)), 0));
  IF EXISTS (
    SELECT 1 FROM payment_events
    WHERE status = 'SUCCESS'
      AND upper(btrim(utr_number)) = upper(btrim(import_row.utr_number))
  ) THEN
    UPDATE bank_reconciliation_rows SET status = 'DUPLICATE'
    WHERE id = reconciliation_row_id;
    RETURN QUERY SELECT * FROM bank_reconciliation_rows
      WHERE id = reconciliation_row_id;
    RETURN;
  END IF;

  SELECT * INTO financial_row
  FROM financials
  WHERE trip_id = import_row.trip_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trip financial record not found';
  END IF;

  SELECT pod_status INTO current_pod_status
  FROM trips
  WHERE id = import_row.trip_id
    AND cancellation_status = 'ACTIVE'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Trip is missing or not active';
  END IF;

  IF import_row.event_type IN ('CLIENT_ADV_IN', 'TRUCK_ADV_OUT') THEN
    IF import_row.event_type = 'CLIENT_ADV_IN' THEN
      advance_target := round(financial_row.client_freight * 0.8);
      IF import_row.direction <> 'CREDIT'
        OR import_row.amount > advance_target - financial_row.client_adv_recd
        OR import_row.amount <= 0
        OR (import_row.match_type = 'EXACT'
            AND import_row.amount <> advance_target - financial_row.client_adv_recd) THEN
        RAISE EXCEPTION 'Client advance no longer matches the current outstanding amount';
      END IF;
    ELSE
      advance_target := round(financial_row.truck_hire * 0.8);
      IF import_row.direction <> 'DEBIT'
        OR import_row.amount > advance_target - financial_row.truck_adv_paid
        OR import_row.amount <= 0
        OR (import_row.match_type = 'EXACT'
            AND import_row.amount <> advance_target - financial_row.truck_adv_paid) THEN
        RAISE EXCEPTION 'Truck advance no longer matches the current outstanding amount';
      END IF;
    END IF;
  ELSIF import_row.event_type = 'CLIENT_BAL_IN' THEN
    advance_target := round(financial_row.client_freight * 0.8);
    IF import_row.direction <> 'CREDIT'
      OR financial_row.client_adv_recd < advance_target
      OR import_row.amount > financial_row.client_pending
      OR import_row.amount <= 0
      OR (import_row.match_type = 'EXACT'
          AND import_row.amount <> financial_row.client_pending) THEN
      RAISE EXCEPTION 'Client balance no longer matches the current outstanding amount';
    END IF;
  ELSIF import_row.event_type = 'TRUCK_BAL_OUT' THEN
    advance_target := round(financial_row.truck_hire * 0.8);
    IF import_row.direction <> 'DEBIT'
      OR financial_row.truck_adv_paid < advance_target
      OR import_row.amount > financial_row.truck_pending
      OR import_row.amount <= 0
      OR (import_row.match_type = 'EXACT'
          AND import_row.amount <> financial_row.truck_pending) THEN
      RAISE EXCEPTION 'Truck balance no longer matches the current outstanding amount';
    END IF;
  ELSE
    RAISE EXCEPTION 'Unsupported reconciliation event type';
  END IF;

  INSERT INTO payment_events (
    trip_id, event_type, rail, amount, utr_number, transfer_id, status, raw_payload
  )
  VALUES (
    import_row.trip_id,
    import_row.event_type,
    'MANUAL_NEFT_IMPS',
    import_row.amount,
    upper(btrim(import_row.utr_number)),
    'BANK_RECON:' || import_row.id::TEXT,
    'SUCCESS',
    jsonb_build_object(
      'source', 'bank_reconciliation',
      'rowId', import_row.id,
      'importId', import_row.import_id,
      'recordedBy', administrator_id,
      'transactionDate', import_row.transaction_date
    )
  );

  IF import_row.event_type = 'CLIENT_ADV_IN' THEN
    UPDATE financials SET client_adv_recd = client_adv_recd + import_row.amount
    WHERE trip_id = import_row.trip_id;
  ELSIF import_row.event_type = 'CLIENT_BAL_IN' THEN
    UPDATE financials SET client_bal_recd = client_bal_recd + import_row.amount
    WHERE trip_id = import_row.trip_id;
  ELSIF import_row.event_type = 'TRUCK_ADV_OUT' THEN
    UPDATE financials SET truck_adv_paid = truck_adv_paid + import_row.amount
    WHERE trip_id = import_row.trip_id;
  ELSE
    UPDATE financials SET truck_bal_paid = truck_bal_paid + import_row.amount
    WHERE trip_id = import_row.trip_id;
  END IF;

  SELECT * INTO financial_row FROM financials WHERE trip_id = import_row.trip_id;
  IF financial_row.client_pending <= 0 AND financial_row.truck_pending <= 0 THEN
    UPDATE trips SET pod_status = 'Settled' WHERE id = import_row.trip_id;
  ELSIF import_row.event_type = 'TRUCK_ADV_OUT' AND current_pod_status = 'Gate KYC' THEN
    UPDATE trips SET pod_status = 'In Transit' WHERE id = import_row.trip_id;
  END IF;

  UPDATE bank_reconciliation_rows
  SET status = 'POSTED', review_note = NULL
  WHERE id = reconciliation_row_id;
  UPDATE bank_reconciliation_imports AS batch
  SET status = CASE
    WHEN NOT EXISTS (
      SELECT 1 FROM bank_reconciliation_rows
      WHERE import_id = batch.id AND status IN ('MATCHED', 'REVIEW')
    ) THEN 'COMPLETED'
    ELSE 'PARTIAL'
  END
  WHERE batch.id = import_row.import_id;

  RETURN QUERY SELECT * FROM bank_reconciliation_rows
    WHERE id = reconciliation_row_id;
END;
$$;

REVOKE ALL ON FUNCTION commit_bank_reconciliation_row(UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION find_successful_payment_utrs(TEXT[])
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION commit_bank_reconciliation_row(UUID, TEXT)
  TO service_role;
GRANT EXECUTE ON FUNCTION find_successful_payment_utrs(TEXT[])
  TO service_role;

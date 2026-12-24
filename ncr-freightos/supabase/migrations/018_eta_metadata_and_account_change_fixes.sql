-- Wave B: ETA source metadata, scoped pending account/invoice requests, and RPC correlation/HMAC audit fields.

ALTER TABLE trips
  ADD COLUMN IF NOT EXISTS eta_source VARCHAR(20),
  ADD COLUMN IF NOT EXISTS eta_updated_at TIMESTAMPTZ;

ALTER TABLE trips
  DROP CONSTRAINT IF EXISTS trips_eta_source_check;
ALTER TABLE trips
  ADD CONSTRAINT trips_eta_source_check
  CHECK (eta_source IS NULL OR eta_source IN ('MANUAL', 'GPS_ESTIMATE'));

DROP INDEX IF EXISTS idx_client_account_change_requests_one_pending_per_client;
CREATE UNIQUE INDEX IF NOT EXISTS idx_client_account_change_requests_one_pending_scope
  ON client_account_change_requests(
    client_id,
    request_type,
    COALESCE(trip_id, '00000000-0000-0000-0000-000000000000'::uuid)
  )
  WHERE status = 'PENDING';

-- Replace the 4-argument function so PostgREST sees a single unambiguous RPC signature.
DROP FUNCTION IF EXISTS resolve_client_account_change(UUID, TEXT, BOOLEAN, TEXT);

CREATE OR REPLACE FUNCTION resolve_client_account_change(
  p_request_id UUID,
  p_reviewer_id TEXT,
  p_approved BOOLEAN,
  p_review_note TEXT,
  p_correlation_id TEXT DEFAULT NULL,
  p_tenant_id_hash TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  change_request client_account_change_requests%ROWTYPE;
  resulting_request client_account_change_requests%ROWTYPE;
  requested_fields JSONB;
  target_type TEXT;
  target_id TEXT;
  audit_request_id TEXT;
  audit_tenant_hash TEXT;
BEGIN
  SELECT * INTO change_request
  FROM client_account_change_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND OR change_request.status <> 'PENDING' THEN
    RAISE EXCEPTION 'Pending account change request not found.';
  END IF;

  requested_fields := (
    SELECT jsonb_agg(field ORDER BY field)
    FROM jsonb_object_keys(change_request.requested_changes) AS fields(field)
  );

  target_type := CASE
    WHEN change_request.request_type = 'ACCOUNT_UPDATE' THEN 'client'
    ELSE 'trip'
  END;
  target_id := CASE
    WHEN change_request.request_type = 'ACCOUNT_UPDATE' THEN change_request.client_id::TEXT
    ELSE change_request.trip_id::TEXT
  END;

  IF p_approved AND change_request.request_type = 'ACCOUNT_UPDATE' THEN
    UPDATE clients
    SET
      company_name = COALESCE(change_request.requested_changes->>'company_name', company_name),
      billing_address = COALESCE(change_request.requested_changes->>'billing_address', billing_address),
      dispatch_contact = COALESCE(change_request.requested_changes->>'dispatch_contact', dispatch_contact),
      dispatch_whatsapp = COALESCE(change_request.requested_changes->>'dispatch_whatsapp', dispatch_whatsapp),
      accounts_email = COALESCE(change_request.requested_changes->>'accounts_email', accounts_email)
    WHERE id = change_request.client_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Client account for request was not found.';
    END IF;
  ELSIF p_approved THEN
    UPDATE financials AS f
    SET
      invoice_no = COALESCE(change_request.requested_changes->>'invoice_no', f.invoice_no),
      invoice_date = COALESCE((change_request.requested_changes->>'invoice_date')::DATE, f.invoice_date),
      due_date = COALESCE((change_request.requested_changes->>'due_date')::DATE, f.due_date)
    FROM trips AS t
    WHERE f.trip_id = change_request.trip_id
      AND t.id = f.trip_id
      AND t.client_id = change_request.client_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Client invoice for request was not found.';
    END IF;
  END IF;

  UPDATE client_account_change_requests
  SET
    status = CASE WHEN p_approved THEN 'APPROVED' ELSE 'REJECTED' END,
    review_note = NULLIF(LEFT(COALESCE(p_review_note, ''), 500), ''),
    reviewed_by = p_reviewer_id,
    reviewed_at = NOW()
  WHERE id = p_request_id
  RETURNING * INTO resulting_request;

  audit_request_id := COALESCE(NULLIF(LEFT(trim(COALESCE(p_correlation_id, '')), 128), ''), gen_random_uuid()::TEXT);
  audit_tenant_hash := COALESCE(
    NULLIF(trim(COALESCE(p_tenant_id_hash, '')), ''),
    encode(extensions.digest(change_request.client_id::TEXT, 'sha256'), 'hex')
  );

  INSERT INTO operational_audit_events (
    actor_id,
    actor_role,
    tenant_id_hash,
    action,
    entity_type,
    entity_id,
    request_id,
    details
  ) VALUES (
    p_reviewer_id,
    'admin',
    audit_tenant_hash,
    CASE
      WHEN change_request.request_type = 'ACCOUNT_UPDATE' AND p_approved THEN 'CLIENT_ACCOUNT_CHANGE_APPROVED'
      WHEN change_request.request_type = 'ACCOUNT_UPDATE' THEN 'CLIENT_ACCOUNT_CHANGE_REJECTED'
      WHEN p_approved THEN 'CLIENT_INVOICE_CHANGE_APPROVED'
      ELSE 'CLIENT_INVOICE_CHANGE_REJECTED'
    END,
    target_type,
    target_id,
    audit_request_id,
    jsonb_build_object(
      'changeRequestId', p_request_id,
      'requestType', change_request.request_type,
      'requestedFields', COALESCE(requested_fields, '[]'::jsonb),
      'decision', CASE WHEN p_approved THEN 'APPROVED' ELSE 'REJECTED' END
    )
  );

  RETURN to_jsonb(resulting_request);
END;
$$;

REVOKE ALL ON FUNCTION resolve_client_account_change(UUID, TEXT, BOOLEAN, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION resolve_client_account_change(UUID, TEXT, BOOLEAN, TEXT, TEXT, TEXT) TO service_role;

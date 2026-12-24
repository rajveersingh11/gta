CREATE TABLE IF NOT EXISTS client_account_change_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  trip_id UUID REFERENCES trips(id) ON DELETE CASCADE,
  request_type TEXT NOT NULL CHECK (request_type IN ('ACCOUNT_UPDATE', 'INVOICE_UPDATE')),
  created_by TEXT NOT NULL,
  requested_changes JSONB NOT NULL
    CHECK (jsonb_typeof(requested_changes) = 'object')
    CHECK (requested_changes <> '{}'::jsonb)
    CHECK (
      (
        request_type = 'ACCOUNT_UPDATE'
        AND trip_id IS NULL
        AND requested_changes - ARRAY[
          'company_name',
          'billing_address',
          'dispatch_contact',
          'dispatch_whatsapp',
          'accounts_email'
        ]::TEXT[] = '{}'::jsonb
      )
      OR (
        request_type = 'INVOICE_UPDATE'
        AND trip_id IS NOT NULL
        AND requested_changes - ARRAY[
          'invoice_no',
          'invoice_date',
          'due_date'
        ]::TEXT[] = '{}'::jsonb
      )
    ),
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 3 AND 500),
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  review_note TEXT,
  reviewed_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ,
  CHECK (
    (status = 'PENDING' AND reviewed_by IS NULL AND reviewed_at IS NULL)
    OR (status <> 'PENDING' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_client_account_change_requests_client_created
  ON client_account_change_requests(client_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_client_account_change_requests_pending
  ON client_account_change_requests(created_at DESC)
  WHERE status = 'PENDING';
CREATE UNIQUE INDEX IF NOT EXISTS idx_client_account_change_requests_one_pending_per_client
  ON client_account_change_requests(client_id)
  WHERE status = 'PENDING';

ALTER TABLE client_account_change_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON client_account_change_requests FROM anon, authenticated;
GRANT SELECT, INSERT ON client_account_change_requests TO service_role;

CREATE OR REPLACE FUNCTION resolve_client_account_change(
  p_request_id UUID,
  p_reviewer_id TEXT,
  p_approved BOOLEAN,
  p_review_note TEXT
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
    encode(extensions.digest(change_request.client_id::TEXT, 'sha256'), 'hex'),
    CASE
      WHEN change_request.request_type = 'ACCOUNT_UPDATE' AND p_approved THEN 'CLIENT_ACCOUNT_CHANGE_APPROVED'
      WHEN change_request.request_type = 'ACCOUNT_UPDATE' THEN 'CLIENT_ACCOUNT_CHANGE_REJECTED'
      WHEN p_approved THEN 'CLIENT_INVOICE_CHANGE_APPROVED'
      ELSE 'CLIENT_INVOICE_CHANGE_REJECTED'
    END,
    target_type,
    target_id,
    gen_random_uuid()::TEXT,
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

REVOKE ALL ON FUNCTION resolve_client_account_change(UUID, TEXT, BOOLEAN, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION resolve_client_account_change(UUID, TEXT, BOOLEAN, TEXT) TO service_role;

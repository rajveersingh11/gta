-- Wave D2: Normalized fleets and fleet_members tenant model with idempotent backfill.
-- Keeps legacy owner_pan/owner_phone columns for GST/TDS reporting and zero-downtime rollout.

CREATE TABLE IF NOT EXISTS fleets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 2 AND 160),
  owner_pan VARCHAR(10) NOT NULL UNIQUE,
  owner_phone VARCHAR(15),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS fleet_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fleet_id UUID NOT NULL REFERENCES fleets(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES portal_users(id) ON DELETE CASCADE,
  member_role VARCHAR(16) NOT NULL DEFAULT 'OWNER'
    CHECK (member_role IN ('OWNER', 'DISPATCHER', 'VIEWER')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (fleet_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_fleet_members_user_active
  ON fleet_members(user_id, is_active);

ALTER TABLE fleets ENABLE ROW LEVEL SECURITY;
ALTER TABLE fleet_members ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON fleets, fleet_members FROM anon, authenticated;

ALTER TABLE vehicles
  ADD COLUMN IF NOT EXISTS fleet_id UUID REFERENCES fleets(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_vehicles_fleet_id ON vehicles(fleet_id);

ALTER TABLE drivers
  ADD COLUMN IF NOT EXISTS fleet_id UUID REFERENCES fleets(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_drivers_fleet_id ON drivers(fleet_id);

ALTER TABLE halting_claims
  ADD COLUMN IF NOT EXISTS fleet_id UUID REFERENCES fleets(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_halting_claims_fleet_id ON halting_claims(fleet_id);

ALTER TABLE portal_users
  ADD COLUMN IF NOT EXISTS fleet_id UUID REFERENCES fleets(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_portal_users_fleet_id ON portal_users(fleet_id);

-- Idempotent backfill: create one fleet per normalized owner_pan across legacy tables.
INSERT INTO fleets (name, owner_pan, owner_phone)
SELECT
  COALESCE(NULLIF(MAX(src.fleet_name), ''), 'Fleet ' || src.pan),
  src.pan,
  MAX(src.phone)
FROM (
  SELECT upper(btrim(owner_pan)) AS pan, owner_name AS fleet_name, owner_phone AS phone
  FROM vehicles
  WHERE owner_pan IS NOT NULL AND char_length(btrim(owner_pan)) = 10
  UNION ALL
  SELECT upper(btrim(owner_pan)) AS pan, NULL AS fleet_name, owner_phone AS phone
  FROM drivers
  WHERE owner_pan IS NOT NULL AND char_length(btrim(owner_pan)) = 10
  UNION ALL
  SELECT upper(btrim(owner_pan)) AS pan, NULL AS fleet_name, NULL AS phone
  FROM halting_claims
  WHERE owner_pan IS NOT NULL AND char_length(btrim(owner_pan)) = 10
  UNION ALL
  SELECT upper(btrim(owner_pan)) AS pan, display_name AS fleet_name, COALESCE(owner_phone, phone) AS phone
  FROM portal_users
  WHERE role = 'partner' AND owner_pan IS NOT NULL AND char_length(btrim(owner_pan)) = 10
) AS src
GROUP BY src.pan
ON CONFLICT (owner_pan) DO NOTHING;

UPDATE vehicles AS v
SET fleet_id = f.id
FROM fleets AS f
WHERE v.fleet_id IS NULL
  AND v.owner_pan IS NOT NULL
  AND upper(btrim(v.owner_pan)) = f.owner_pan;

UPDATE drivers AS d
SET fleet_id = f.id
FROM fleets AS f
WHERE d.fleet_id IS NULL
  AND d.owner_pan IS NOT NULL
  AND upper(btrim(d.owner_pan)) = f.owner_pan;

UPDATE halting_claims AS h
SET fleet_id = f.id
FROM fleets AS f
WHERE h.fleet_id IS NULL
  AND h.owner_pan IS NOT NULL
  AND upper(btrim(h.owner_pan)) = f.owner_pan;

UPDATE portal_users AS u
SET fleet_id = f.id
FROM fleets AS f
WHERE u.role = 'partner'
  AND u.fleet_id IS NULL
  AND u.owner_pan IS NOT NULL
  AND upper(btrim(u.owner_pan)) = f.owner_pan;

INSERT INTO fleet_members (fleet_id, user_id, member_role, is_active)
SELECT u.fleet_id, u.id, 'OWNER', COALESCE(u.is_active, TRUE)
FROM portal_users AS u
WHERE u.role = 'partner'
  AND u.fleet_id IS NOT NULL
ON CONFLICT (fleet_id, user_id) DO NOTHING;

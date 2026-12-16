import crypto from 'crypto';
import { createSupabaseAdminClient, isSupabaseAdminConfigured } from '@/lib/supabase/server';
import { SessionContext } from '@/types/freight';

const DEV_SECRET = 'ncr-freightos-local-sandbox-only';

type AuditValue = string | number | boolean | null;
type AuditDetails = Record<string, AuditValue>;

interface OperationalAuditRow {
  id: string;
  actor_id: string;
  actor_role: string;
  tenant_id_hash: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  request_id: string;
  details: AuditDetails;
  created_at: string;
}

const localAuditEvents: OperationalAuditRow[] = [];

function hashValue(value: string): string {
  const secret = process.env.SESSION_SECRET?.trim();
  if (
    process.env.NODE_ENV === 'production' &&
    (!secret || secret === DEV_SECRET || secret.length < 32)
  ) {
    throw new Error('SESSION_SECRET must be configured in production.');
  }
  return crypto
    .createHmac('sha256', secret || DEV_SECRET)
    .update(value)
    .digest('hex');
}

const REDACTED_KEY_PATTERN =
  /(password|secret|token|otp|cookie|authorization|invitecode|pan|aadhaar|bankaccount|accountno|ifsc|utr|privatekey)/i;

function sanitizeDetails(details: AuditDetails): AuditDetails {
  return Object.fromEntries(
    Object.entries(details)
      .slice(0, 20)
      .map(([key, value]) => {
        const cleanKey = key.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 60);
        if (REDACTED_KEY_PATTERN.test(cleanKey)) {
          return [cleanKey, '[REDACTED]'];
        }
        return [
          cleanKey,
          typeof value === 'string' ? value.slice(0, 200) : value,
        ];
      })
  );
}

export function hashAuditIdentifier(value: string): string {
  return hashValue(value);
}

export function getAuditRequestId(req: Request): string {
  return getRequestId(req);
}

function getRequestId(req: Request): string {
  const supplied = req.headers.get('x-request-id')?.trim();
  if (supplied && /^[a-zA-Z0-9._:-]{1,128}$/.test(supplied)) return supplied;
  return crypto.randomUUID();
}

export async function recordOperationalAudit(
  req: Request,
  session: SessionContext | null,
  event: {
    action: string;
    entityType: string;
    entityId?: string | null;
    details?: AuditDetails;
  }
): Promise<void> {
  const tenantIdentifier =
    session?.clientId ||
    session?.ownerPan ||
    session?.ownerPhone ||
    (session?.role === 'client' || session?.role === 'partner'
      ? session.uid
      : null);
  const row: OperationalAuditRow = {
    id: crypto.randomUUID(),
    actor_id: session?.uid || 'driver-link',
    actor_role: session?.role || 'driver',
    tenant_id_hash: tenantIdentifier ? hashValue(tenantIdentifier) : null,
    action: event.action.slice(0, 60),
    entity_type: event.entityType.slice(0, 40),
    entity_id: event.entityId?.slice(0, 128) || null,
    request_id: getRequestId(req),
    details: sanitizeDetails(event.details || {}),
    created_at: new Date().toISOString(),
  };

  if (isSupabaseAdminConfigured()) {
    const { error } = await createSupabaseAdminClient()
      .from('operational_audit_events')
      .insert(row);
    if (error) throw new Error(`Unable to record operational audit event: ${error.message}`);
    return;
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('Persistent operational audit storage must be configured in production.');
  }
  localAuditEvents.unshift(row);
  if (localAuditEvents.length > 5000) localAuditEvents.pop();
  console.info('operational_audit', row);
}

export function getLocalOperationalAuditEvents(filters: {
  action?: string;
  entityType?: string;
  entityId?: string;
  actorId?: string;
  actorRole?: string;
  tenantIdHash?: string;
  requestId?: string;
  since?: string;
  until?: string;
  offset?: number;
  limit: number;
}): { events: OperationalAuditRow[]; total: number } {
  const matched = localAuditEvents.filter(
    (event) =>
      (!filters.action || event.action === filters.action) &&
      (!filters.entityType || event.entity_type === filters.entityType) &&
      (!filters.entityId || event.entity_id === filters.entityId) &&
      (!filters.actorId || event.actor_id === filters.actorId) &&
      (!filters.actorRole || event.actor_role === filters.actorRole) &&
      (!filters.tenantIdHash || event.tenant_id_hash === filters.tenantIdHash) &&
      (!filters.requestId || event.request_id === filters.requestId) &&
      (!filters.since || event.created_at >= filters.since) &&
      (!filters.until || event.created_at <= filters.until)
  );
  const start = Math.max(filters.offset || 0, 0);
  return {
    events: matched.slice(start, start + filters.limit),
    total: matched.length,
  };
}

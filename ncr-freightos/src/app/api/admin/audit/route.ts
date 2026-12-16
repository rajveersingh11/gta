import { NextResponse } from 'next/server';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import {
  getLocalOperationalAuditEvents,
  recordOperationalAudit,
} from '@/lib/audit/operations';
import { getServerSession } from '@/lib/auth/session';
import {
  createSupabaseAdminClient,
  isSupabaseAdminConfigured,
} from '@/lib/supabase/server';

function csvEscape(val: unknown): string {
  const raw = String(val ?? '').replace(/\0/g, '');
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (
    safe.includes(',') ||
    safe.includes('"') ||
    safe.includes('\n') ||
    safe.includes('\r')
  ) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export async function GET(req: Request) {
  const session = await getServerSession();
  if (!session || session.role !== 'admin') {
    return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const format = searchParams.get('format')?.trim().toLowerCase() || '';
  const isExport = format === 'csv' || format === 'json';
  const rawLimit = Number(searchParams.get('limit') || (isExport ? 1000 : 50));
  const rawOffset = Number(searchParams.get('offset') || 0);
  const maxLimit = isExport ? 1000 : 100;
  const limit = Number.isInteger(rawLimit)
    ? Math.min(Math.max(rawLimit, 1), maxLimit)
    : isExport
      ? 1000
      : 50;
  const offset = isExport
    ? 0
    : Number.isInteger(rawOffset)
      ? Math.max(rawOffset, 0)
      : 0;
  const entityType = searchParams.get('entityType')?.trim();
  const entityId = searchParams.get('entityId')?.trim();
  const action = searchParams.get('action')?.trim();
  const actorId = searchParams.get('actorId')?.trim();
  const actorRole = searchParams.get('actorRole')?.trim();
  const tenantIdHash = searchParams.get('tenantIdHash')?.trim();
  const requestId = searchParams.get('requestId')?.trim();
  const since = searchParams.get('since');
  const until = searchParams.get('until');

  if (since && Number.isNaN(Date.parse(since))) {
    return NextResponse.json({ error: 'Invalid since timestamp.' }, { status: 400 });
  }
  if (until && Number.isNaN(Date.parse(until))) {
    return NextResponse.json({ error: 'Invalid until timestamp.' }, { status: 400 });
  }
  if (isExport) {
    const limited = await enforceApiRateLimit(req, 'audit-export', session.uid, 10, 900);
    if (limited) return limited;
  }

  try {
    let events: Array<{
      id: string;
      actor_id: string;
      actor_role: string;
      tenant_id_hash: string | null;
      action: string;
      entity_type: string;
      entity_id: string | null;
      request_id: string;
      details: Record<string, unknown>;
      created_at: string;
    }>;
    let total: number;

    if (!isSupabaseAdminConfigured()) {
      const result = getLocalOperationalAuditEvents({
        action: action || undefined,
        entityType: entityType || undefined,
        entityId: entityId || undefined,
        actorId: actorId || undefined,
        actorRole: actorRole || undefined,
        tenantIdHash: tenantIdHash || undefined,
        requestId: requestId || undefined,
        since: since ? new Date(since).toISOString() : undefined,
        until: until ? new Date(until).toISOString() : undefined,
        offset,
        limit,
      });
      events = result.events;
      total = result.total;
    } else {
      let query = createSupabaseAdminClient()
        .from('operational_audit_events')
        .select(
          'id, actor_id, actor_role, tenant_id_hash, action, entity_type, entity_id, request_id, details, created_at',
          { count: 'exact' }
        )
        .order('created_at', { ascending: false })
        .range(offset, offset + limit - 1);
      if (entityType) query = query.eq('entity_type', entityType);
      if (entityId) query = query.eq('entity_id', entityId);
      if (action) query = query.eq('action', action);
      if (actorId) query = query.eq('actor_id', actorId);
      if (actorRole) query = query.eq('actor_role', actorRole);
      if (tenantIdHash) query = query.eq('tenant_id_hash', tenantIdHash);
      if (requestId) query = query.eq('request_id', requestId);
      if (since) query = query.gte('created_at', new Date(since).toISOString());
      if (until) query = query.lte('created_at', new Date(until).toISOString());

      const { data, error, count } = await query;
      if (error) throw new Error(error.message);
      events = (data || []) as typeof events;
      total = count || 0;
    }

    if (isExport) {
      await recordOperationalAudit(req, session, {
        action: 'AUDIT_LOG_EXPORTED',
        entityType: 'operational_audit',
        entityId: 'export',
        details: { format, rowCount: events.length },
      });
      if (format === 'csv') {
        const header = [
          'created_at',
          'action',
          'entity_type',
          'entity_id',
          'actor_role',
          'actor_id',
          'tenant_id_hash',
          'request_id',
          'details',
        ].join(',');
        const rows = events.map((ev) =>
          [
            ev.created_at,
            ev.action,
            ev.entity_type,
            ev.entity_id || '',
            ev.actor_role,
            ev.actor_id,
            ev.tenant_id_hash || '',
            ev.request_id,
            JSON.stringify(ev.details || {}),
          ]
            .map(csvEscape)
            .join(',')
        );
        return new NextResponse([header, ...rows].join('\r\n'), {
          status: 200,
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="operational-audit-events.csv"',
            'Cache-Control': 'private, no-store',
          },
        });
      }
      return new NextResponse(JSON.stringify({ events, total }, null, 2), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': 'attachment; filename="operational-audit-events.json"',
          'Cache-Control': 'private, no-store',
        },
      });
    }

    return NextResponse.json(
      { events, total, limit, offset },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to load audit events.' },
      { status: 500 }
    );
  }
}

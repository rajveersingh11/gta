import { NextResponse } from 'next/server';
import { getLocalOperationalAuditEvents } from '@/lib/audit/operations';
import { getServerSession } from '@/lib/auth/session';
import {
  createSupabaseAdminClient,
  isSupabaseAdminConfigured,
} from '@/lib/supabase/server';

export async function GET(req: Request) {
  const session = await getServerSession();
  if (!session || session.role !== 'admin') {
    return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const rawLimit = Number(searchParams.get('limit') || 50);
  const limit = Number.isInteger(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 50;
  const entityType = searchParams.get('entityType')?.trim();
  const entityId = searchParams.get('entityId')?.trim();
  const action = searchParams.get('action')?.trim();
  const since = searchParams.get('since');

  if (since && Number.isNaN(Date.parse(since))) {
    return NextResponse.json({ error: 'Invalid since timestamp.' }, { status: 400 });
  }

  try {
    if (!isSupabaseAdminConfigured()) {
      return NextResponse.json({
        events: getLocalOperationalAuditEvents({
          action: action || undefined,
          entityType: entityType || undefined,
          entityId: entityId || undefined,
          since: since ? new Date(since).toISOString() : undefined,
          limit,
        }),
      });
    }

    let query = createSupabaseAdminClient()
      .from('operational_audit_events')
      .select(
        'id, actor_id, actor_role, tenant_id_hash, action, entity_type, entity_id, request_id, details, created_at'
      )
      .order('created_at', { ascending: false })
      .limit(limit);
    if (entityType) query = query.eq('entity_type', entityType);
    if (entityId) query = query.eq('entity_id', entityId);
    if (action) query = query.eq('action', action);
    if (since) query = query.gte('created_at', new Date(since).toISOString());

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return NextResponse.json({ events: data || [] });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to load audit events.' },
      { status: 500 }
    );
  }
}

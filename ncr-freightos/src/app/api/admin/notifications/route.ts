import { NextResponse } from 'next/server';
import { z } from 'zod';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { recordOperationalAudit } from '@/lib/audit/operations';
import { getServerSession } from '@/lib/auth/session';
import { createSupabaseAdminClient, isSupabaseAdminConfigured } from '@/lib/supabase/server';

const retrySchema = z.object({ id: z.string().uuid() });

export async function GET() {
  const session = await getServerSession();
  if (!session || session.role !== 'admin') {
    return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  }
  try {
    if (!isSupabaseAdminConfigured()) {
      return NextResponse.json({ error: 'Persistent notification storage is required.' }, { status: 503 });
    }
    const { data, error } = await createSupabaseAdminClient()
      .from('trip_notifications')
      .select('id, trip_id, channel, event_type, status, attempts, last_attempt_at, next_attempt_at, last_error, created_at')
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) throw new Error(`Unable to load notification queue: ${error.message}`);
    return NextResponse.json({ notifications: data || [] });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to load notification queue.' },
      { status: 503 }
    );
  }
}

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session || session.role !== 'admin') {
    return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  }
  const limited = await enforceApiRateLimit(req, 'admin-notif-retry', session.uid, 30, 900);
  if (limited) return limited;
  try {
    const parsed = retrySchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: 'A valid notification ID is required.' }, { status: 400 });
    }
    if (!isSupabaseAdminConfigured()) {
      return NextResponse.json({ error: 'Persistent notification storage is required.' }, { status: 503 });
    }
    const { data, error } = await createSupabaseAdminClient()
      .from('trip_notifications')
      .update({
        status: 'PENDING',
        attempts: 0,
        last_error: null,
        next_attempt_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', parsed.data.id)
      .eq('status', 'FAILED')
      .select('id')
      .maybeSingle();
    if (error) throw new Error(`Unable to retry notification: ${error.message}`);
    if (!data) {
      return NextResponse.json(
        { error: 'Only failed notifications can be retried.' },
        { status: 409 }
      );
    }
    await recordOperationalAudit(req, session, {
      action: 'NOTIFICATION_REQUEUED',
      entityType: 'trip_notification',
      entityId: data.id,
      details: { id: data.id },
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to retry notification.' },
      { status: 503 }
    );
  }
}

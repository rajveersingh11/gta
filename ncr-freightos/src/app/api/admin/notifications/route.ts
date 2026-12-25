import { NextResponse } from 'next/server';
import { z } from 'zod';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { recordOperationalAudit } from '@/lib/audit/operations';
import { getServerSession } from '@/lib/auth/session';
import { createSupabaseAdminClient, isSupabaseAdminConfigured } from '@/lib/supabase/server';
import {
  dispatchQueuedNotifications,
  getNotificationProviderStatus,
  runReminderAndComplianceScans,
} from '@/lib/notifications/delivery';

const postActionSchema = z.union([
  z.object({ action: z.literal('dispatchNow') }),
  z.object({ id: z.string().uuid() }),
  z.object({ ids: z.array(z.string().uuid()).min(1).max(50) }),
]);

export async function GET(req: Request) {
  const session = await getServerSession();
  if (!session || session.role !== 'admin') {
    return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  }
  try {
    if (!isSupabaseAdminConfigured()) {
      return NextResponse.json({ error: 'Persistent notification storage is required.' }, { status: 503 });
    }
    const { searchParams } = new URL(req.url);
    const statusFilter = searchParams.get('status')?.trim().toUpperCase() || '';
    const eventFilter = searchParams.get('eventType')?.trim().toUpperCase() || '';
    const notificationId = searchParams.get('attemptsFor')?.trim() || '';
    const rawLimit = Number(searchParams.get('limit') || 50);
    const rawOffset = Number(searchParams.get('offset') || 0);
    const limit = Number.isInteger(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 50;
    const offset = Number.isInteger(rawOffset) ? Math.max(rawOffset, 0) : 0;

    const client = createSupabaseAdminClient();
    if (notificationId) {
      if (!z.string().uuid().safeParse(notificationId).success) {
        return NextResponse.json({ error: 'Invalid notification ID.' }, { status: 400 });
      }
      const { data: attempts, error: attemptError } = await client
        .from('trip_notification_attempts')
        .select('id, attempt_no, http_status, provider_message_id, response_snippet, error_message, attempted_at')
        .eq('notification_id', notificationId)
        .order('attempted_at', { ascending: false })
        .limit(20);
      if (attemptError) throw new Error(`Unable to load attempt history: ${attemptError.message}`);
      return NextResponse.json({ attempts: attempts || [] });
    }

    let query = client
      .from('trip_notifications')
      .select(
        'id, trip_id, channel, event_type, status, attempts, provider_message_id, provider_status_code, last_attempt_at, next_attempt_at, last_error, created_at',
        { count: 'exact' }
      )
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);
    if (['PENDING', 'PROCESSING', 'SENT', 'FAILED'].includes(statusFilter)) {
      query = query.eq('status', statusFilter);
    }
    if (eventFilter) {
      query = query.eq('event_type', eventFilter);
    }

    const [{ data, error, count }, ...statusCounts] = await Promise.all([
      query,
      ...(['PENDING', 'PROCESSING', 'SENT', 'FAILED'] as const).map((status) =>
        client
          .from('trip_notifications')
          .select('id', { count: 'exact', head: true })
          .eq('status', status)
      ),
    ]);
    if (error) throw new Error(`Unable to load notification queue: ${error.message}`);
    const metrics = {
      PENDING: statusCounts[0]?.count || 0,
      PROCESSING: statusCounts[1]?.count || 0,
      SENT: statusCounts[2]?.count || 0,
      FAILED: statusCounts[3]?.count || 0,
    };
    return NextResponse.json({
      notifications: data || [],
      total: count || 0,
      metrics,
      providerStatus: getNotificationProviderStatus(),
      limit,
      offset,
    });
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
    const parsed = postActionSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: 'A valid notification action or ID list is required.' }, { status: 400 });
    }
    if (!isSupabaseAdminConfigured()) {
      return NextResponse.json({ error: 'Persistent notification storage is required.' }, { status: 503 });
    }

    if ('action' in parsed.data && parsed.data.action === 'dispatchNow') {
      const providerStatus = getNotificationProviderStatus();
      const scan = await runReminderAndComplianceScans();
      let dispatch: { claimed: number; sent: number; retried: number; failed: number } | null = null;
      if (providerStatus.webhookConfigured) {
        dispatch = await dispatchQueuedNotifications(req, { skipCronAuth: true });
      }
      await recordOperationalAudit(req, session, {
        action: 'ADMIN_NOTIFICATION_DISPATCH',
        entityType: 'trip_notification',
        entityId: 'scan-and-dispatch',
        details: {
          expiringPucCount: scan.expiringPucCount,
          expiringEwayBillCount: scan.expiringEwayBillCount,
          queuedEwayAlerts: scan.queuedEwayAlerts,
          claimed: dispatch?.claimed ?? 0,
          sent: dispatch?.sent ?? 0,
          webhookConfigured: providerStatus.webhookConfigured,
        },
      });
      return NextResponse.json({
        success: true,
        scan,
        dispatch,
        webhookConfigured: providerStatus.webhookConfigured,
      });
    }

    const targetIds = 'ids' in parsed.data ? parsed.data.ids : 'id' in parsed.data ? [parsed.data.id] : [];
    const nowIso = new Date().toISOString();
    const { data, error } = await createSupabaseAdminClient()
      .from('trip_notifications')
      .update({
        status: 'PENDING',
        attempts: 0,
        last_error: null,
        next_attempt_at: nowIso,
        updated_at: nowIso,
      })
      .in('id', targetIds)
      .eq('status', 'FAILED')
      .select('id');
    if (error) throw new Error(`Unable to retry notification: ${error.message}`);
    const requeuedIds = (data || []).map((row) => row.id);
    if (requeuedIds.length === 0) {
      return NextResponse.json(
        { error: 'Only failed notifications can be retried.' },
        { status: 409 }
      );
    }
    await recordOperationalAudit(req, session, {
      action: 'NOTIFICATION_REQUEUED',
      entityType: 'trip_notification',
      entityId: requeuedIds.length === 1 ? requeuedIds[0] : 'bulk',
      details: { count: requeuedIds.length },
    });
    return NextResponse.json({ success: true, requeued: requeuedIds.length });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to retry notification.' },
      { status: 503 }
    );
  }
}

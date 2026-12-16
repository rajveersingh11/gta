import { NextResponse } from 'next/server';
import { z } from 'zod';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { recordOperationalAudit } from '@/lib/audit/operations';
import { getServerSession } from '@/lib/auth/session';
import { enqueueTripLifecycleNotice } from '@/lib/notifications/delivery';
import { createSupabaseAdminClient, isSupabaseAdminConfigured } from '@/lib/supabase/server';

const decisionSchema = z.object({
  id: z.string().uuid(),
  decision: z.enum(['APPROVED', 'REJECTED']),
  note: z.string().trim().max(500).optional(),
});

export async function GET() {
  const session = await getServerSession();
  if (!session || session.role !== 'admin') {
    return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  }
  try {
    if (!isSupabaseAdminConfigured()) {
      return NextResponse.json({ error: 'Persistent cancellation workflow is required.' }, { status: 503 });
    }
    const { data, error } = await createSupabaseAdminClient()
      .from('trip_cancellation_requests')
      .select('id, trip_id, requester_role, reason, financial_review_required, status, decision_note, created_at, decided_at, trips(lr_number, origin_hub, destination_hub)')
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) throw new Error(`Unable to load cancellation requests: ${error.message}`);
    return NextResponse.json({ cancellations: data || [] });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to load cancellation requests.' },
      { status: 503 }
    );
  }
}

export async function PATCH(req: Request) {
  const session = await getServerSession();
  if (!session || session.role !== 'admin') {
    return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  }
  const limited = await enforceApiRateLimit(req, 'admin-cancellations', session.uid, 60, 900);
  if (limited) return limited;
  try {
    const parsed = decisionSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid cancellation decision.' }, { status: 400 });
    }
    if (!isSupabaseAdminConfigured()) {
      return NextResponse.json({ error: 'Persistent cancellation workflow is required.' }, { status: 503 });
    }
    const { id, decision, note } = parsed.data;
    const { data, error } = await createSupabaseAdminClient().rpc(
      'resolve_trip_cancellation',
      {
        cancellation_request_id: id,
        approving_user_id: session.uid,
        approved: decision === 'APPROVED',
        resolution_note: note || '',
      }
    );
    if (error) {
      if (error.message.includes('Pending cancellation request not found') ||
          error.message.includes('cannot be cancelled')) {
        return NextResponse.json({ error: error.message }, { status: 409 });
      }
      throw new Error(`Unable to resolve cancellation request: ${error.message}`);
    }
    const cancellation = Array.isArray(data) ? data[0] : data;
    if (!cancellation) throw new Error('Cancellation decision was not returned by the database.');
    await recordOperationalAudit(req, session, {
      action: `TRIP_CANCELLATION_${decision}`,
      entityType: 'trip',
      entityId: cancellation.trip_id,
      details: {
        requestId: id,
        financialReviewRequired: cancellation.financial_review_required,
      },
    });
    const { data: tripRow } = await createSupabaseAdminClient()
      .from('trips')
      .select('client_id, lr_number')
      .eq('id', cancellation.trip_id)
      .maybeSingle();
    if (tripRow?.client_id) {
      await enqueueTripLifecycleNotice({
        tripId: cancellation.trip_id,
        clientId: tripRow.client_id,
        eventType: 'TRIP_CANCELLATION',
        message: `Cancellation request for shipment ${tripRow.lr_number} was ${decision.toLowerCase()}. Refunds, if applicable, are handled via manual review.`,
        idempotencyKey: `cancel-dec:${id}:${decision}`,
      });
    }
    return NextResponse.json({ cancellation });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to resolve cancellation request.' },
      { status: 500 }
    );
  }
}

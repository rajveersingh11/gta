import { NextResponse } from 'next/server';
import { z } from 'zod';
import { recordOperationalAudit } from '@/lib/audit/operations';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { hasPartnerIdentity, ownsVehicle } from '@/lib/auth/authorization';
import { getServerSession } from '@/lib/auth/session';
import { getTripBundle } from '@/lib/data/repository';
import { enqueueTripLifecycleNotice } from '@/lib/notifications/delivery';
import { createSupabaseAdminClient, isSupabaseAdminConfigured } from '@/lib/supabase/server';

const requestSchema = z.object({ reason: z.string().trim().min(10).max(500) });

export async function POST(
  req: Request,
  context: { params: Promise<{ tripId: string }> }
) {
  try {
    const session = await getServerSession();
    if (!session || !['client', 'partner'].includes(session.role)) {
      return NextResponse.json({ error: 'Client or partner access required.' }, { status: 403 });
    }
    const limited = await enforceApiRateLimit(
      req,
      'trip-cancellation',
      session.uid,
      5,
      3600
    );
    if (limited) return limited;
    if (!isSupabaseAdminConfigured()) {
      return NextResponse.json({ error: 'Persistent cancellation workflow is required.' }, { status: 503 });
    }
    const { tripId } = await context.params;
    const parsed = requestSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: 'Provide a cancellation reason between 10 and 500 characters.' }, { status: 400 });
    }
    if (session.role === 'client' && !session.clientId) {
      return NextResponse.json({ error: 'Client account is not linked.' }, { status: 403 });
    }
    if (session.role === 'partner' && !hasPartnerIdentity(session)) {
      return NextResponse.json({ error: 'Partner account is not linked to a fleet.' }, { status: 403 });
    }

    const bundle = await getTripBundle(
      tripId,
      session.role === 'client'
        ? { clientId: session.clientId }
        : {
            ownerPan: session.ownerPan,
            ownerPhone: session.ownerPhone || session.phone,
          }
    );
    if (
      !bundle ||
      (session.role === 'partner' &&
        (!bundle.vehicle || !ownsVehicle(session, bundle.vehicle)))
    ) {
      return NextResponse.json({ error: 'Trip not found.' }, { status: 404 });
    }
    if (
      bundle.trip.cancellation_status &&
      bundle.trip.cancellation_status !== 'ACTIVE'
    ) {
      return NextResponse.json({ error: 'Trip already has a cancellation request or is cancelled.' }, { status: 409 });
    }
    if (['Digital POD', 'Hard Copy POD', 'Settled'].includes(bundle.trip.pod_status)) {
      return NextResponse.json({ error: 'Delivered or settled trips cannot be cancelled.' }, { status: 409 });
    }

    const financialReviewRequired = Boolean(
      bundle.payment_events.some((event) => event.status === 'SUCCESS') ||
      bundle.financials.client_adv_recd ||
      bundle.financials.client_bal_recd ||
      bundle.financials.truck_adv_paid ||
      bundle.financials.truck_bal_paid
    );
    const { data, error } = await createSupabaseAdminClient().rpc(
      'request_trip_cancellation',
      {
        requested_trip_id: tripId,
        requester_user_id: session.uid,
        requester_user_role: session.role,
        request_reason: parsed.data.reason,
        requires_financial_review: financialReviewRequired,
      }
    );
    if (error) {
      if (error.message.includes('already has') || error.message.includes('cannot be cancelled')) {
        return NextResponse.json({ error: error.message }, { status: 409 });
      }
      throw new Error(`Unable to request cancellation: ${error.message}`);
    }
    const cancellation = Array.isArray(data) ? data[0] : data;
    if (!cancellation) throw new Error('Cancellation request was not returned by the database.');
    await recordOperationalAudit(req, session, {
      action: 'TRIP_CANCELLATION_REQUESTED',
      entityType: 'trip',
      entityId: tripId,
      details: {
        requesterRole: session.role,
        financialReviewRequired,
      },
    });
    await enqueueTripLifecycleNotice({
      tripId,
      clientId: bundle.client.id,
      eventType: 'TRIP_CANCELLATION',
      message: `A cancellation request was submitted for shipment ${bundle.trip.lr_number} and is pending admin review.`,
      idempotencyKey: `cancel-req:${cancellation.id}`,
    });
    return NextResponse.json({ cancellation }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to request cancellation.' },
      { status: 500 }
    );
  }
}

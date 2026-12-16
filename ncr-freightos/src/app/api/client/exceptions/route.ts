import { NextResponse } from 'next/server';
import { getServerSession } from '@/lib/auth/session';
import { listInvoiceDisputes, listTripBundles } from '@/lib/data/repository';

export interface ClientExceptionNotice {
  id: string;
  tripId: string;
  lrNumber: string;
  type:
    | 'OVERDUE_ETA'
    | 'PENDING_POD'
    | 'CANCELLATION_PENDING'
    | 'TRIP_CANCELLED'
    | 'INVOICE_DISPUTE_OPEN'
    | 'GATE_KYC_PENDING';
  severity: 'high' | 'medium' | 'info';
  title: string;
  detail: string;
  detectedAt: string;
}

const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
const SIX_HOURS_MS = 6 * 60 * 60 * 1000;

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  if (session.role !== 'client' || !session.clientId) {
    return NextResponse.json({ error: 'Client access required.' }, { status: 403 });
  }

  try {
    const [bundles, disputes] = await Promise.all([
      listTripBundles({ clientId: session.clientId }),
      listInvoiceDisputes({ clientId: session.clientId, status: 'OPEN' }),
    ]);

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const notices: ClientExceptionNotice[] = [];
    const lrByTrip = new Map<string, string>();

    for (const bundle of bundles) {
      const trip = bundle.trip;
      lrByTrip.set(trip.id, trip.lr_number);

      if (trip.cancellation_status === 'PENDING') {
        notices.push({
          id: `cancel-pending-${trip.id}`,
          tripId: trip.id,
          lrNumber: trip.lr_number,
          type: 'CANCELLATION_PENDING',
          severity: 'medium',
          title: 'Cancellation request pending review',
          detail: trip.cancellation_reason || 'Dispatch admin review in progress.',
          detectedAt: nowIso,
        });
      } else if (trip.cancellation_status === 'CANCELLED') {
        notices.push({
          id: `cancelled-${trip.id}`,
          tripId: trip.id,
          lrNumber: trip.lr_number,
          type: 'TRIP_CANCELLED',
          severity: 'info',
          title: 'Trip cancelled',
          detail: trip.cancellation_reason || 'This LR has been cancelled.',
          detectedAt: trip.cancelled_at || nowIso,
        });
        continue;
      }

      if (
        trip.pod_status === 'In Transit' &&
        !trip.unloaded_at &&
        trip.expected_delivery_at
      ) {
        const etaMs = Date.parse(trip.expected_delivery_at);
        if (Number.isFinite(etaMs) && etaMs < nowMs) {
          notices.push({
            id: `overdue-eta-${trip.id}`,
            tripId: trip.id,
            lrNumber: trip.lr_number,
            type: 'OVERDUE_ETA',
            severity: 'high',
            title: 'ETA overdue while in transit',
            detail: `Expected delivery was ${new Date(etaMs).toLocaleString('en-IN', {
              timeZone: 'Asia/Kolkata',
            })}.`,
            detectedAt: trip.expected_delivery_at,
          });
        }
      }

      if (
        trip.unloaded_at &&
        !['Digital POD', 'Hard Copy POD', 'Settled'].includes(trip.pod_status)
      ) {
        const unloadedMs = Date.parse(trip.unloaded_at);
        if (Number.isFinite(unloadedMs) && nowMs - unloadedMs > TWO_HOURS_MS) {
          notices.push({
            id: `pending-pod-${trip.id}`,
            tripId: trip.id,
            lrNumber: trip.lr_number,
            type: 'PENDING_POD',
            severity: 'high',
            title: 'POD upload pending >2 hrs after unload',
            detail: `Unloaded at ${new Date(unloadedMs).toLocaleString('en-IN', {
              timeZone: 'Asia/Kolkata',
            })}.`,
            detectedAt: trip.unloaded_at,
          });
        }
      }

      if (!trip.kyc_complete && trip.pod_status !== 'Settled') {
        const createdMs = Date.parse(trip.created_at);
        if (Number.isFinite(createdMs) && nowMs - createdMs > SIX_HOURS_MS) {
          notices.push({
            id: `gate-kyc-${trip.id}`,
            tripId: trip.id,
            lrNumber: trip.lr_number,
            type: 'GATE_KYC_PENDING',
            severity: 'medium',
            title: 'Gate KYC pending >6 hrs since booking',
            detail: 'Vehicle gate checklist is still incomplete before seal dispatch.',
            detectedAt: trip.created_at,
          });
        }
      }
    }

    for (const dispute of disputes) {
      const lrNumber = lrByTrip.get(dispute.trip_id);
      if (!lrNumber) continue;
      notices.push({
        id: `dispute-${dispute.id}`,
        tripId: dispute.trip_id,
        lrNumber,
        type: 'INVOICE_DISPUTE_OPEN',
        severity: 'medium',
        title: 'Open invoice dispute',
        detail: dispute.reason,
        detectedAt: dispute.created_at,
      });
    }

    const severityRank = { high: 0, medium: 1, info: 2 };
    notices.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);

    return NextResponse.json(
      { notices },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to load exception notices.' },
      { status: 500 }
    );
  }
}

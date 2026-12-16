import { NextResponse } from 'next/server';
import { z } from 'zod';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { getServerSession } from '@/lib/auth/session';
import { hasPartnerIdentity, ownsVehicle } from '@/lib/auth/authorization';
import { recordOperationalAudit } from '@/lib/audit/operations';
import { enqueueTripLifecycleNotice } from '@/lib/notifications/delivery';
import {
  createHaltingClaim,
  getTripBundle,
  listHaltingClaims,
  reviewHaltingClaim,
} from '@/lib/data/repository';
import { FLEET_MATRIX } from '@/lib/constants/rateCard';

const createClaimSchema = z.object({
  tripId: z.string().min(1),
  days: z.number().int().min(1).max(30),
  reason: z.string().max(300).optional(),
  evidenceRef: z.string().trim().max(500).optional().nullable(),
});

const reviewClaimSchema = z.object({
  claimId: z.string().min(1),
  decision: z.enum(['APPROVED', 'REJECTED']),
  clientAmount: z.number().min(0).max(10_000_000).optional(),
  truckAmount: z.number().min(0).max(10_000_000).optional(),
  reviewNote: z.string().trim().max(500).optional(),
});

function isHaltingEvidenceRef(value: string, tripId: string): boolean {
  const ref = value.startsWith('sandbox:halting-evidence:')
    ? value.slice('sandbox:halting-evidence:'.length)
    : value.startsWith('halting-evidence:')
      ? value.slice('halting-evidence:'.length)
      : '';
  const escapedTripId = tripId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(
    `^trips/${escapedTripId}/halting-evidence/[a-zA-Z0-9_-]+\\.(pdf|jpg|png|webp)$`,
    'i'
  ).test(ref);
}

export async function GET(req: Request) {
  try {
    const session = await getServerSession();
    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    if (session.role !== 'admin' && session.role !== 'partner') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    if (session.role === 'partner' && !session.fleetId && !session.ownerPan) {
      return NextResponse.json({ error: 'Partner account is not linked to a fleet.' }, { status: 403 });
    }
    const { searchParams } = new URL(req.url);
    const tripId = searchParams.get('tripId') || undefined;
    const claims = await listHaltingClaims({
      fleetId: session.role === 'partner' ? session.fleetId : undefined,
      ownerPan: session.role === 'partner' ? session.ownerPan : undefined,
      tripId,
    });
    return NextResponse.json({ claims });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to list claims' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession();
    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    if (session.role !== 'partner' && session.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const limited = await enforceApiRateLimit(req, 'halting-create', session.uid, 30, 900);
    if (limited) return limited;

    const raw = await req.json();
    const parsed = createClaimSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid halting claim' },
        { status: 400 }
      );
    }

    const bundle = await getTripBundle(
      parsed.data.tripId,
      session.role === 'partner'
        ? {
            fleetId: session.fleetId,
            ownerPan: session.ownerPan,
            ownerPhone: session.ownerPhone || session.phone,
          }
        : undefined
    );
    if (!bundle) {
      return NextResponse.json({ error: 'Trip not found' }, { status: 404 });
    }
    if (
      session.role === 'partner' &&
      (!hasPartnerIdentity(session) || !ownsVehicle(session, bundle.vehicle))
    ) {
      return NextResponse.json(
        { error: 'You can only claim halting for your own assigned trips.' },
        { status: 403 }
      );
    }

    const spec = FLEET_MATRIX.find((f) => f.type === bundle.vehicle?.vehicle_type);
    const ratePerDay = spec?.haltingPerDay || 1200;

    if (
      parsed.data.evidenceRef &&
      !isHaltingEvidenceRef(parsed.data.evidenceRef, bundle.trip.id)
    ) {
      return NextResponse.json(
        { error: 'Evidence must be an uploaded halting-evidence file for this trip.' },
        { status: 400 }
      );
    }

    const claim = await createHaltingClaim({
      fleet_id: bundle.vehicle?.fleet_id || session.fleetId || null,
      trip_id: bundle.trip.id,
      lr_number: bundle.trip.lr_number,
      owner_pan: bundle.vehicle?.owner_pan || session.ownerPan || 'UNKNOWNPAN',
      days: parsed.data.days,
      rate_per_day: ratePerDay,
      reason: parsed.data.reason,
      evidence_ref: parsed.data.evidenceRef || null,
    });

    await recordOperationalAudit(req, session, {
      action: 'HALTING_CLAIM_CREATED',
      entityType: 'halting_claim',
      entityId: claim.id,
      details: {
        tripId: claim.trip_id,
        days: claim.days,
        amount: claim.amount,
        hasEvidence: Boolean(claim.evidence_ref),
      },
    });
    await enqueueTripLifecycleNotice({
      tripId: bundle.trip.id,
      clientId: bundle.client.id,
      eventType: 'HALTING_CLAIM',
      message: `A halting claim (${parsed.data.days} day(s)) was logged for shipment ${bundle.trip.lr_number} and awaits admin review.`,
      idempotencyKey: `halting-created:${claim.id}`,
    });
    return NextResponse.json({ claim }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to submit claim' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const session = await getServerSession();
    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    if (session.role !== 'admin') {
      return NextResponse.json(
        { error: 'Only Admin Dispatch can approve or reject halting claims.' },
        { status: 403 }
      );
    }
    const limited = await enforceApiRateLimit(req, 'halting-review', session.uid, 60, 900);
    if (limited) return limited;

    const parsed = reviewClaimSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid halting claim review.' },
        { status: 400 }
      );
    }

    const claim = await reviewHaltingClaim(parsed.data.claimId, parsed.data.decision, {
      clientAmount: parsed.data.clientAmount,
      truckAmount: parsed.data.truckAmount,
      reviewNote: parsed.data.reviewNote,
      reviewedBy: session.uid,
    });
    await recordOperationalAudit(req, session, {
      action: 'HALTING_CLAIM_REVIEWED',
      entityType: 'halting_claim',
      entityId: claim.id,
      details: {
        decision: parsed.data.decision,
        clientAmount: claim.client_amount ?? 0,
        truckAmount: claim.truck_amount ?? 0,
      },
    });
    const updatedBundle = await getTripBundle(claim.trip_id);
    if (updatedBundle) {
      await enqueueTripLifecycleNotice({
        tripId: updatedBundle.trip.id,
        clientId: updatedBundle.client.id,
        eventType: 'HALTING_CLAIM',
        message: `Halting claim for shipment ${updatedBundle.trip.lr_number} was ${parsed.data.decision.toLowerCase()}.`,
        idempotencyKey: `halting-reviewed:${claim.id}:${parsed.data.decision}`,
      });
    }
    return NextResponse.json({ claim, bundle: updatedBundle });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to review claim';
    const status = message.includes('already') ? 409 : message.includes('not found') ? 404 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

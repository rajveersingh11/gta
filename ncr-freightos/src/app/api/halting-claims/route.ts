import { NextResponse } from 'next/server';
import { z } from 'zod';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { getServerSession } from '@/lib/auth/session';
import { hasPartnerIdentity, ownsVehicle } from '@/lib/auth/authorization';
import { recordOperationalAudit } from '@/lib/audit/operations';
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
});

export async function GET(req: Request) {
  try {
    const session = await getServerSession();
    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    if (session.role !== 'admin' && session.role !== 'partner') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    if (session.role === 'partner' && !session.ownerPan) {
      return NextResponse.json({ error: 'Partner account is not linked to a fleet.' }, { status: 403 });
    }
    const { searchParams } = new URL(req.url);
    const tripId = searchParams.get('tripId') || undefined;
    const claims = await listHaltingClaims({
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

    const claim = await createHaltingClaim({
      trip_id: bundle.trip.id,
      lr_number: bundle.trip.lr_number,
      owner_pan: bundle.vehicle?.owner_pan || session.ownerPan || 'UNKNOWNPAN',
      days: parsed.data.days,
      rate_per_day: ratePerDay,
      reason: parsed.data.reason,
    });

    await recordOperationalAudit(req, session, {
      action: 'HALTING_CLAIM_CREATED',
      entityType: 'halting_claim',
      entityId: claim.id,
      details: {
        tripId: claim.trip_id,
        days: claim.days,
        amount: claim.amount,
      },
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

    const body = (await req.json()) as {
      claimId?: string;
      decision?: 'APPROVED' | 'REJECTED';
    };
    if (!body.claimId || (body.decision !== 'APPROVED' && body.decision !== 'REJECTED')) {
      return NextResponse.json(
        { error: 'claimId and decision (APPROVED|REJECTED) are required.' },
        { status: 400 }
      );
    }

    const claim = await reviewHaltingClaim(body.claimId, body.decision);
    await recordOperationalAudit(req, session, {
      action: 'HALTING_CLAIM_REVIEWED',
      entityType: 'halting_claim',
      entityId: claim.id,
      details: { decision: body.decision },
    });
    const updatedBundle = await getTripBundle(claim.trip_id);
    return NextResponse.json({ claim, bundle: updatedBundle });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to review claim' },
      { status: 500 }
    );
  }
}

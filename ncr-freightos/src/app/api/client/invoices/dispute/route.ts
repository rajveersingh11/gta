import { NextResponse } from 'next/server';
import { z } from 'zod';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { recordOperationalAudit } from '@/lib/audit/operations';
import { getServerSession } from '@/lib/auth/session';
import { createInvoiceDispute, getTripBundle } from '@/lib/data/repository';
import { enqueueTripLifecycleNotice } from '@/lib/notifications/delivery';

const disputeSchema = z.object({
  tripId: z.string().uuid(),
  reason: z.string().trim().min(10, 'Provide at least 10 characters explaining the dispute.').max(500),
});

function getStatus(error: unknown): number {
  if (
    error &&
    typeof error === 'object' &&
    'status' in error &&
    typeof (error as { status: unknown }).status === 'number'
  ) {
    return (error as { status: number }).status;
  }
  return 500;
}

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  if (session.role !== 'client' || !session.clientId) {
    return NextResponse.json({ error: 'Client access required.' }, { status: 403 });
  }

  const limited = await enforceApiRateLimit(
    req,
    'client-invoice-dispute',
    session.uid,
    10,
    900
  );
  if (limited) return limited;

  try {
    const parsed = disputeSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid dispute payload.' },
        { status: 400 }
      );
    }

    const bundle = await getTripBundle(parsed.data.tripId, {
      clientId: session.clientId,
    });
    if (!bundle) {
      return NextResponse.json({ error: 'Invoice / LR not found.' }, { status: 404 });
    }

    const dispute = await createInvoiceDispute({
      trip_id: bundle.trip.id,
      client_id: session.clientId,
      reason: parsed.data.reason,
      created_by: session.uid,
    });

    await recordOperationalAudit(req, session, {
      action: 'INVOICE_DISPUTE_OPENED',
      entityType: 'trip',
      entityId: bundle.trip.id,
      details: {
        disputeId: dispute.id,
        lrNumber: bundle.trip.lr_number,
        invoiceNo: bundle.financials.invoice_no || null,
      },
    });

    await enqueueTripLifecycleNotice({
      tripId: bundle.trip.id,
      clientId: session.clientId,
      eventType: 'CLIENT_CHANGE',
      message: `Invoice dispute opened for ${bundle.trip.lr_number} (${bundle.financials.invoice_no || 'Pending Invoice'}). Our accounts desk will respond shortly.`,
      idempotencyKey: `invoice-dispute-open:${dispute.id}`,
    }).catch(() => undefined);

    return NextResponse.json({ dispute }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to submit dispute.' },
      { status: getStatus(error) }
    );
  }
}

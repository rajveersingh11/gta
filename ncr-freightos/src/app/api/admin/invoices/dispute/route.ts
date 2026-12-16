import { NextResponse } from 'next/server';
import { z } from 'zod';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { recordOperationalAudit } from '@/lib/audit/operations';
import { getServerSession } from '@/lib/auth/session';
import {
  getTripBundle,
  listInvoiceDisputes,
  resolveInvoiceDispute,
} from '@/lib/data/repository';
import { enqueueTripLifecycleNotice } from '@/lib/notifications/delivery';
import { InvoiceDisputeStatus } from '@/types/freight';

const resolveSchema = z.object({
  disputeId: z.string().uuid(),
  decision: z.enum(['RESOLVED', 'DISMISSED']),
  resolutionNote: z.string().trim().min(3, 'Add a brief resolution note.').max(500),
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

export async function GET(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  if (session.role !== 'admin') {
    return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  }
  try {
    const { searchParams } = new URL(req.url);
    const rawStatus = searchParams.get('status')?.toUpperCase();
    const status =
      rawStatus && ['OPEN', 'RESOLVED', 'DISMISSED'].includes(rawStatus)
        ? (rawStatus as InvoiceDisputeStatus)
        : undefined;
    const disputes = await listInvoiceDisputes({ status });
    return NextResponse.json(
      { disputes },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to load disputes.' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  if (session.role !== 'admin') {
    return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  }
  const limited = await enforceApiRateLimit(
    req,
    'admin-invoice-dispute',
    session.uid,
    30,
    900
  );
  if (limited) return limited;

  try {
    const parsed = resolveSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid resolution payload.' },
        { status: 400 }
      );
    }

    const updated = await resolveInvoiceDispute(
      parsed.data.disputeId,
      parsed.data.decision,
      parsed.data.resolutionNote,
      session.uid
    );
    if (!updated) {
      return NextResponse.json({ error: 'Invoice dispute not found.' }, { status: 404 });
    }

    const bundle = await getTripBundle(updated.trip_id);
    await recordOperationalAudit(req, session, {
      action: 'INVOICE_DISPUTE_RESOLVED',
      entityType: 'trip',
      entityId: updated.trip_id,
      details: {
        disputeId: updated.id,
        decision: updated.status,
        lrNumber: bundle?.trip.lr_number || null,
      },
    });

    if (bundle) {
      await enqueueTripLifecycleNotice({
        tripId: bundle.trip.id,
        clientId: updated.client_id,
        eventType: 'CLIENT_CHANGE',
        message: `Invoice dispute for ${bundle.trip.lr_number} was marked ${updated.status}. Note: ${parsed.data.resolutionNote}`,
        idempotencyKey: `invoice-dispute-close:${updated.id}:${updated.status}`,
      }).catch(() => undefined);
    }

    return NextResponse.json({ dispute: updated });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to resolve dispute.' },
      { status: getStatus(error) }
    );
  }
}

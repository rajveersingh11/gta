import { NextResponse } from 'next/server';
import { z } from 'zod';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { recordOperationalAudit } from '@/lib/audit/operations';
import { getServerSession } from '@/lib/auth/session';
import {
  listClientAccountChangeRequests,
  resolveClientAccountChangeRequest,
} from '@/lib/data/repository';
import { isSupabaseAdminConfigured } from '@/lib/supabase/server';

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
    const requests = await listClientAccountChangeRequests();
    return NextResponse.json(
      { requests },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to load account requests.' },
      { status: 503 }
    );
  }
}

export async function PATCH(req: Request) {
  const session = await getServerSession();
  if (!session || session.role !== 'admin') {
    return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  }
  const limited = await enforceApiRateLimit(
    req,
    'admin-account-changes',
    session.uid,
    60,
    900
  );
  if (limited) return limited;
  try {
    const parsed = decisionSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid account change decision.' }, { status: 400 });
    }
    const request = await resolveClientAccountChangeRequest({
      request_id: parsed.data.id,
      reviewer_id: session.uid,
      approved: parsed.data.decision === 'APPROVED',
      review_note: parsed.data.note || '',
    });
    if (!isSupabaseAdminConfigured()) {
      await recordOperationalAudit(req, session, {
        action:
          request.request_type === 'ACCOUNT_UPDATE'
            ? `CLIENT_ACCOUNT_CHANGE_${parsed.data.decision}`
            : `CLIENT_INVOICE_CHANGE_${parsed.data.decision}`,
        entityType: request.request_type === 'ACCOUNT_UPDATE' ? 'client' : 'trip',
        entityId:
          request.request_type === 'ACCOUNT_UPDATE'
            ? request.client_id
            : request.trip_id,
        details: {
          changeRequestId: request.id,
          requestType: request.request_type,
          decision: parsed.data.decision,
        },
      });
    }
    return NextResponse.json({ request });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to resolve account request.';
    if (message.includes('Pending account change request not found')) {
      return NextResponse.json({ error: message }, { status: 409 });
    }
    if (message.includes('duplicate key') || message.includes('already assigned')) {
      return NextResponse.json(
        { error: 'Invoice number is already assigned to another invoice.' },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

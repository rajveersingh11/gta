import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerSession } from '@/lib/auth/session';
import {
  listClientAccountChangeRequests,
  resolveClientAccountChangeRequest,
} from '@/lib/data/repository';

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

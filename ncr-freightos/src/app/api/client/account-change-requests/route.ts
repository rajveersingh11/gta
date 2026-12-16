import { NextResponse } from 'next/server';
import { z } from 'zod';
import { recordOperationalAudit } from '@/lib/audit/operations';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { getServerSession } from '@/lib/auth/session';
import {
  createClientAccountChangeRequest,
  getTripBundle,
  listClientAccountChangeRequests,
} from '@/lib/data/repository';
import { enqueueTripLifecycleNotice } from '@/lib/notifications/delivery';

const accountChangesSchema = z
  .object({
    company_name: z.string().trim().min(2).max(200).optional(),
    billing_address: z.string().trim().min(5).max(500).optional(),
    dispatch_contact: z.string().trim().min(2).max(100).optional(),
    dispatch_whatsapp: z
      .string()
      .trim()
      .regex(/^[+0-9 ()-]{8,15}$/, 'Enter a valid dispatch phone number.')
      .optional(),
    accounts_email: z.string().trim().email().max(254).optional(),
  })
  .strict()
  .refine((changes) => Object.keys(changes).length > 0, {
    message: 'Enter at least one account detail to change.',
  });

const invoiceChangesSchema = z
  .object({
    invoice_no: z.string().trim().min(1).max(30).optional(),
    invoice_date: z.string().date().optional(),
    due_date: z.string().date().optional(),
  })
  .strict()
  .refine((changes) => Object.keys(changes).length > 0, {
    message: 'Enter at least one invoice detail to change.',
  });

const createSchema = z.discriminatedUnion('requestType', [
  z.object({
    requestType: z.literal('ACCOUNT_UPDATE'),
    changes: accountChangesSchema,
    reason: z.string().trim().min(3).max(500),
  }).strict(),
  z.object({
    requestType: z.literal('INVOICE_UPDATE'),
    tripId: z.string().uuid(),
    changes: invoiceChangesSchema,
    reason: z.string().trim().min(3).max(500),
  }).strict(),
]);

export async function GET() {
  const session = await getServerSession();
  if (session?.role !== 'client' || !session.clientId) {
    return NextResponse.json({ error: 'Client access required.' }, { status: 403 });
  }
  try {
    const requests = await listClientAccountChangeRequests(session.clientId);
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

export async function POST(req: Request) {
  const session = await getServerSession();
  if (session?.role !== 'client' || !session.clientId) {
    return NextResponse.json({ error: 'Client access required.' }, { status: 403 });
  }
  try {
    const limited = await enforceApiRateLimit(
      req,
      'client-account-changes',
      session.uid,
      5,
      900
    );
    if (limited) return limited;
    const parsed = createSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid account change request.' },
        { status: 400 }
      );
    }
    const tripId = parsed.data.requestType === 'INVOICE_UPDATE' ? parsed.data.tripId : null;
    if (
      parsed.data.requestType === 'INVOICE_UPDATE' &&
      !(await getTripBundle(parsed.data.tripId, { clientId: session.clientId }))
    ) {
      return NextResponse.json({ error: 'Invoice was not found for this client.' }, { status: 404 });
    }
    const request = await createClientAccountChangeRequest({
      client_id: session.clientId,
      trip_id: tripId,
      request_type: parsed.data.requestType,
      created_by: session.uid,
      requested_changes: parsed.data.changes,
      reason: parsed.data.reason,
    });
    await recordOperationalAudit(req, session, {
      action:
        parsed.data.requestType === 'ACCOUNT_UPDATE'
          ? 'CLIENT_ACCOUNT_CHANGE_REQUESTED'
          : 'CLIENT_INVOICE_CHANGE_REQUESTED',
      entityType: parsed.data.requestType === 'ACCOUNT_UPDATE' ? 'client' : 'trip',
      entityId: tripId || session.clientId,
      details: {
        requestId: request.id,
        requestType: parsed.data.requestType,
        changedFieldCount: Object.keys(parsed.data.changes).length,
      },
    });
    if (tripId) {
      await enqueueTripLifecycleNotice({
        tripId,
        clientId: session.clientId,
        eventType: 'CLIENT_CHANGE',
        message: 'Your invoice correction request has been submitted and is pending admin review.',
        idempotencyKey: `client-change-req:${request.id}`,
      });
    }
    return NextResponse.json({ request }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to submit account request.';
    if (message.includes('already pending') || message.includes('duplicate key')) {
      return NextResponse.json({ error: 'An account change request is already pending.' }, { status: 409 });
    }
    return NextResponse.json(
      { error: message },
      { status: 500 }
    );
  }
}

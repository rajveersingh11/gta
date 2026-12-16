import { NextResponse } from 'next/server';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { recordOperationalAudit } from '@/lib/audit/operations';
import { verifyCashfreeWebhookSignature } from '@/lib/cashfree/payouts';
import { listClients, listTripBundles, recordPaymentEvent } from '@/lib/data/repository';

export async function POST(req: Request) {
  try {
    const limited = await enforceApiRateLimit(
      req,
      'webhook-autocollect',
      'cashfree-va',
      120,
      60
    );
    if (limited) return limited;

    const rawBody = await req.text();
    const signature = req.headers.get('x-webhook-signature');
    const timestamp = req.headers.get('x-webhook-timestamp');

    const webhookSecret = process.env.CASHFREE_WEBHOOK_SECRET;
    if (process.env.NODE_ENV === 'production' && !webhookSecret) {
      return NextResponse.json(
        { error: 'Cashfree webhook verification is not configured.' },
        { status: 503 }
      );
    }
    if (webhookSecret) {
      const valid = verifyCashfreeWebhookSignature(rawBody, timestamp, signature);
      if (!valid) {
        return NextResponse.json(
          { error: 'Invalid x-webhook-signature' },
          { status: 401 }
        );
      }
    }

    const payload = JSON.parse(rawBody) as {
      vAccountNumber?: string;
      amount?: number;
      utr?: string;
      referenceId?: string;
      tripId?: string;
    };

    const amount = Number(payload.amount || 0);
    const utr = String(payload.utr || payload.referenceId || '')
      .trim()
      .toUpperCase();
    if (!Number.isFinite(amount) || amount <= 0 || !utr) {
      return NextResponse.json(
        { error: 'Invalid amount or UTR in webhook payload' },
        { status: 400 }
      );
    }

    const bundles = await listTripBundles();
    // Prevent duplicate credit for the same normalized UTR
    const duplicate = bundles.some((b) =>
      b.payment_events.some(
        (e) => e.utr_number && e.utr_number.trim().toUpperCase() === utr
      )
    );
    if (duplicate) {
      return NextResponse.json({ ok: true, idempotent: true });
    }

    const isActiveTrip = (b: (typeof bundles)[number]) =>
      !b.trip.cancellation_status || b.trip.cancellation_status === 'ACTIVE';

    let targetBundle = payload.tripId
      ? bundles.find((b) => b.trip.id === payload.tripId && isActiveTrip(b))
      : undefined;

    if (!targetBundle && payload.vAccountNumber) {
      const clients = await listClients();
      const client = clients.find(
        (c) => c.virtual_account_no === payload.vAccountNumber
      );
      if (client) {
        targetBundle = bundles.find(
          (b) =>
            isActiveTrip(b) &&
            b.client.id === client.id &&
            b.financials.client_pending > 0
        );
      }
    }

    if (!targetBundle) {
      return NextResponse.json(
        { error: 'No matching active open trip found for Virtual Account' },
        { status: 404 }
      );
    }

    const eventType =
      targetBundle.financials.client_adv_recd === 0 ? 'CLIENT_ADV_IN' : 'CLIENT_BAL_IN';
    const updated = await recordPaymentEvent({
      tripId: targetBundle.trip.id,
      eventType,
      rail: 'CASHFREE_VA',
      amount,
      utrNumber: utr,
      transferId: `VA_${utr}`,
      rawPayload: payload as Record<string, unknown>,
    });

    await recordOperationalAudit(
      req,
      { role: 'admin', uid: 'system:cashfree-webhook', isDemo: false },
      {
        action: 'WEBHOOK_AUTOCOLLECT_RECORDED',
        entityType: 'trip',
        entityId: updated.trip.id,
        details: {
          eventType,
          rail: 'CASHFREE_VA',
          amount,
        },
      }
    );

    return NextResponse.json({
      ok: true,
      tripId: updated.trip.id,
      lrNumber: updated.trip.lr_number,
      eventType,
      amount,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Webhook processing failed' },
      { status: 500 }
    );
  }
}

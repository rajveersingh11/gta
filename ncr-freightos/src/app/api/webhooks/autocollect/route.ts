import { NextResponse } from 'next/server';
import { verifyCashfreeWebhookSignature } from '@/lib/cashfree/payouts';
import { listClients, listTripBundles, recordPaymentEvent } from '@/lib/data/repository';

export async function POST(req: Request) {
  try {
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
    const utr = String(payload.utr || payload.referenceId || '').trim();
    if (!amount || amount <= 0 || !utr) {
      return NextResponse.json(
        { error: 'Invalid amount or UTR in webhook payload' },
        { status: 400 }
      );
    }

    const bundles = await listTripBundles();
    // Prevent duplicate credit for the same UTR
    const duplicate = bundles.some((b) =>
      b.payment_events.some((e) => e.utr_number === utr)
    );
    if (duplicate) {
      return NextResponse.json({ ok: true, idempotent: true });
    }

    let targetBundle = payload.tripId
      ? bundles.find((b) => b.trip.id === payload.tripId)
      : undefined;

    if (!targetBundle && payload.vAccountNumber) {
      const clients = await listClients();
      const client = clients.find(
        (c) => c.virtual_account_no === payload.vAccountNumber
      );
      if (client) {
        targetBundle = bundles.find(
          (b) => b.client.id === client.id && b.financials.client_pending > 0
        );
      }
    }

    if (!targetBundle) {
      return NextResponse.json(
        { error: 'No matching open trip found for Virtual Account' },
        { status: 404 }
      );
    }

    const isAdvance = targetBundle.financials.client_adv_recd === 0;
    const updated = await recordPaymentEvent({
      tripId: targetBundle.trip.id,
      eventType: isAdvance ? 'CLIENT_ADV_IN' : 'CLIENT_BAL_IN',
      rail: 'CASHFREE_VA',
      amount,
      utrNumber: utr,
      transferId: `VA_${utr}`,
      rawPayload: payload as Record<string, unknown>,
    });

    return NextResponse.json({
      ok: true,
      tripId: updated.trip.id,
      lrNumber: updated.trip.lr_number,
      eventType: isAdvance ? 'CLIENT_ADV_IN' : 'CLIENT_BAL_IN',
      amount,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Webhook processing failed' },
      { status: 500 }
    );
  }
}

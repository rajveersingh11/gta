import { NextResponse } from 'next/server';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { getServerSession } from '@/lib/auth/session';
import { recordOperationalAudit } from '@/lib/audit/operations';
import {
  getTripBundle,
  listTripBundles,
  listVehicles,
  recordPaymentEvent,
} from '@/lib/data/repository';
import { triggerCashfreeImpsTransfer } from '@/lib/cashfree/payouts';
import { checkOwnerTdsGuardrail } from '@/lib/utils/compliance';

export async function POST(req: Request) {
  try {
    const session = await getServerSession();
    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    if (session.role !== 'admin') {
      return NextResponse.json(
        { error: 'Only Admin Dispatch can release 80% lorry advance' },
        { status: 403 }
      );
    }
    const limited = await enforceApiRateLimit(req, 'payout-advance', session.uid, 20, 900);
    if (limited) return limited;

    const { tripId, adminCreditOverride, manualUtr } = (await req.json()) as {
      tripId?: string;
      adminCreditOverride?: boolean;
      manualUtr?: string;
    };

    if (!tripId) {
      return NextResponse.json({ error: 'tripId is required' }, { status: 400 });
    }

    // 1. Fetch Trip, Financials & Verified Vehicle Owner
    const bundle = await getTripBundle(tripId);
    if (!bundle) {
      return NextResponse.json({ error: 'Trip not found' }, { status: 404 });
    }

    const { trip, financials: fin, vehicle } = bundle;

    if (trip.cancellation_status && trip.cancellation_status !== 'ACTIVE') {
      return NextResponse.json(
        { error: 'Blocked: Trips pending or approved for cancellation cannot release advance payouts.' },
        { status: 409 }
      );
    }

    // 2. Enforce Golden Security & 80/20 Cash-Flow Guardrails
    if (!trip.kyc_complete) {
      return NextResponse.json(
        { error: 'Blocked: Complete 10-Point Gate KYC first' },
        { status: 400 }
      );
    }

    if (!vehicle) {
      return NextResponse.json(
        { error: 'Blocked: No verified truck assigned to this trip' },
        { status: 400 }
      );
    }

    if (vehicle.is_blacklisted) {
      return NextResponse.json(
        { error: 'Blocked: Assigned vehicle is blacklisted' },
        { status: 400 }
      );
    }

    const advanceAmount = Math.round(Number(fin.truck_hire) * 0.8);
    if (advanceAmount <= 0) {
      return NextResponse.json(
        { error: 'Blocked: Truck hire amount must be greater than zero' },
        { status: 400 }
      );
    }

    const creditOverrideActive = Boolean(
      adminCreditOverride || fin.admin_credit_override
    );
    if (Number(fin.client_adv_recd) < advanceAmount && !creditOverrideActive) {
      return NextResponse.json(
        {
          error: `Blocked: Client 80% advance not yet credited (Required >= ₹${advanceAmount}, Received ₹${fin.client_adv_recd})`,
        },
        { status: 400 }
      );
    }

    if (Number(fin.truck_adv_paid) > 0) {
      return NextResponse.json(
        { error: 'Advance already paid for this trip' },
        { status: 409 }
      );
    }

    const transferId = `ADV_${trip.lr_number.replace(/[^A-Z0-9]/g, '')}`;
    const [allBundles, fleetVehicles] = await Promise.all([
      listTripBundles(),
      listVehicles({
        fleetId: vehicle.fleet_id || undefined,
        ownerPan: vehicle.owner_pan,
      }),
    ]);
    const tdsAdvisory = checkOwnerTdsGuardrail(
      vehicle,
      advanceAmount,
      allBundles,
      fleetVehicles.length
    );

    // Phase 1 Manual IMPS/NEFT UTR Recording vs Phase 2 Cashfree Payouts V2
    if (manualUtr && manualUtr.trim().length >= 4) {
      const updated = await recordPaymentEvent({
        tripId: trip.id,
        eventType: 'TRUCK_ADV_OUT',
        rail: 'MANUAL_NEFT_IMPS',
        amount: advanceAmount,
        utrNumber: manualUtr.trim(),
        transferId,
        adminCreditOverride: creditOverrideActive,
      });
      await recordOperationalAudit(req, session, {
        action: 'PAYOUT_ADVANCE_RECORDED',
        entityType: 'trip',
        entityId: trip.id,
        details: {
          amount: advanceAmount,
          rail: 'MANUAL_NEFT_IMPS',
          creditOverride: creditOverrideActive,
        },
      });
      return NextResponse.json({
        ok: true,
        mode: 'MANUAL_NEFT_IMPS',
        transferId,
        utr: manualUtr.trim(),
        amount: advanceAmount,
        tdsAdvisory,
        bundle: updated,
      });
    }

    // 3. Trigger Cashfree Payouts V2 IMPS Transfer (or Sandbox Simulation)
    const cfResult = await triggerCashfreeImpsTransfer({
      transferId,
      amount: advanceAmount,
      beneficiaryId: vehicle.cashfree_bene_id,
      beneficiaryName: vehicle.owner_name,
      bankAccountNo: vehicle.bank_account_no,
      bankIfsc: vehicle.bank_ifsc,
      phone: vehicle.owner_phone,
      remarks: `80% Lorry Advance ${trip.lr_number}`,
    });

    if (!cfResult.ok) {
      const notConfigured =
        cfResult.raw.error === 'cashfree_not_configured' ||
        cfResult.raw.error === 'cashfree_env_not_production';
      return NextResponse.json(
        {
          error: cfResult.error || 'Cashfree payout failed',
          cashfree: cfResult.raw,
        },
        { status: notConfigured ? 503 : 502 }
      );
    }

    const updated = await recordPaymentEvent({
      tripId: trip.id,
      eventType: 'TRUCK_ADV_OUT',
      rail: 'CASHFREE_IMPS',
      amount: advanceAmount,
      utrNumber: cfResult.utr,
      transferId: cfResult.transferId,
      rawPayload: cfResult.raw,
      adminCreditOverride: creditOverrideActive,
    });
    await recordOperationalAudit(req, session, {
      action: 'PAYOUT_ADVANCE_RECORDED',
      entityType: 'trip',
      entityId: trip.id,
      details: {
        amount: advanceAmount,
        rail: 'CASHFREE_IMPS',
        creditOverride: creditOverrideActive,
      },
    });

    return NextResponse.json({
      ok: true,
      mode: cfResult.mode,
      transferId: cfResult.transferId,
      utr: cfResult.utr,
      amount: advanceAmount,
      tdsAdvisory,
      bundle: updated,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Payout error' },
      { status: 500 }
    );
  }
}

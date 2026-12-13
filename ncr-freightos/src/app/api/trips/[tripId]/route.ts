import { NextResponse } from 'next/server';
import { getServerSession } from '@/lib/auth/session';
import {
  addHaltingCharges,
  getDriverTripView,
  getTripBundle,
  recordPaymentEvent,
  saveTripPhoto,
  updateTripKycAndMeta,
} from '@/lib/data/repository';
import {
  KycChecklistState,
  PaymentEventType,
  PaymentRail,
  PodStatus,
} from '@/types/freight';

export async function GET(
  req: Request,
  context: { params: Promise<{ tripId: string }> }
) {
  try {
    const { tripId } = await context.params;
    const session = await getServerSession();
    const { searchParams } = new URL(req.url);
    const token = searchParams.get('token') || undefined;

    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    if (session.role === 'driver') {
      const driverView = await getDriverTripView(tripId, token);
      if (!driverView) {
        return NextResponse.json({ error: 'Trip not found' }, { status: 404 });
      }
      return NextResponse.json({ driverTrip: driverView });
    }

    const bundle = await getTripBundle(tripId);
    if (!bundle) {
      return NextResponse.json({ error: 'Trip not found' }, { status: 404 });
    }

    if (session.role === 'client' && session.clientId !== bundle.client.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    return NextResponse.json({ bundle });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load trip' },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ tripId: string }> }
) {
  try {
    const { tripId } = await context.params;
    const session = await getServerSession();
    const body = (await req.json()) as {
      action?:
        | 'update_kyc'
        | 'upload_photo'
        | 'driver_checkin'
        | 'record_payment'
        | 'add_halting'
        | 'accept_load'
        | 'assign_driver';
      checkinType?: 'gate_in' | 'confirm_seal' | 'arrived_drop';
      driverToken?: string;
      kyc_checklist?: Partial<KycChecklistState>;
      bolt_seal_number?: string;
      eway_bill_no?: string;
      pod_status?: PodStatus;
      vehicle_id?: string;
      driver_name?: string;
      driver_phone?: string;
      driver_dl_no?: string;
      photoSlot?: 'empty' | 'loading_50' | 'loading_100' | 'seal' | 'pod';
      photoUrl?: string;
      eventType?: PaymentEventType;
      rail?: PaymentRail;
      amount?: number;
      utrNumber?: string;
      clientHaltingDelta?: number;
      truckHaltingDelta?: number;
    };

    if (body.action === 'upload_photo') {
      if (!body.photoSlot || !body.photoUrl) {
        return NextResponse.json(
          { error: 'photoSlot and photoUrl required' },
          { status: 400 }
        );
      }
      const existing = await getTripBundle(tripId);
      if (!existing) {
        return NextResponse.json({ error: 'Trip not found' }, { status: 404 });
      }
      if (
        body.driverToken &&
        existing.trip.driver_token &&
        body.driverToken !== existing.trip.driver_token
      ) {
        return NextResponse.json({ error: 'Invalid driver link token.' }, { status: 401 });
      }
      const updated = await saveTripPhoto(tripId, body.photoSlot, body.photoUrl);
      if (!session || session.role === 'driver') {
        const driverTrip = await getDriverTripView(tripId, body.driverToken);
        return NextResponse.json({ driverTrip });
      }
      return NextResponse.json({ bundle: updated });
    }

    if (body.action === 'driver_checkin') {
      const existing = await getTripBundle(tripId);
      if (!existing) {
        return NextResponse.json({ error: 'Trip not found' }, { status: 404 });
      }
      const hasPrivilegedSession =
        session &&
        (session.role === 'admin' ||
          session.role === 'partner' ||
          (session.role === 'driver' && !body.driverToken));
      const tokenMatches =
        Boolean(body.driverToken) &&
        body.driverToken === existing.trip.driver_token;

      if (!hasPrivilegedSession && !tokenMatches) {
        return NextResponse.json(
          { error: 'Valid driver link token required for duty check-in.' },
          { status: 401 }
        );
      }

      const nowIso = new Date().toISOString();
      if (body.checkinType === 'gate_in') {
        await updateTripKycAndMeta(tripId, {
          reported_at: existing.trip.reported_at || nowIso,
        });
      } else if (body.checkinType === 'confirm_seal') {
        const cleanSeal = body.bolt_seal_number?.trim().toUpperCase();
        if (!cleanSeal || cleanSeal.length < 4) {
          return NextResponse.json(
            { error: 'Enter a valid Bolt Seal serial number (min 4 chars).' },
            { status: 400 }
          );
        }
        await updateTripKycAndMeta(tripId, {
          bolt_seal_number: cleanSeal,
        });
      } else if (body.checkinType === 'arrived_drop') {
        await updateTripKycAndMeta(tripId, {
          unloaded_at: existing.trip.unloaded_at || nowIso,
        });
      } else {
        return NextResponse.json({ error: 'Unsupported checkinType' }, { status: 400 });
      }

      const driverTrip = await getDriverTripView(tripId, body.driverToken);
      return NextResponse.json({ driverTrip });
    }

    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    if (body.action === 'accept_load' && (session.role === 'partner' || session.role === 'admin')) {
      if (!body.vehicle_id) {
        return NextResponse.json({ error: 'vehicle_id required' }, { status: 400 });
      }
      const updated = await updateTripKycAndMeta(tripId, {
        vehicle_id: body.vehicle_id,
        driver_name: body.driver_name,
        driver_phone: body.driver_phone,
        driver_dl_no: body.driver_dl_no,
      });
      return NextResponse.json({ bundle: updated });
    }

    if (body.action === 'assign_driver' && (session.role === 'partner' || session.role === 'admin')) {
      if (!body.driver_name || !body.driver_phone) {
        return NextResponse.json(
          { error: 'driver_name and driver_phone are required' },
          { status: 400 }
        );
      }
      if (session.role === 'partner') {
        const existing = await getTripBundle(tripId);
        if (!existing || (session.ownerPan && existing.vehicle?.owner_pan !== session.ownerPan)) {
          return NextResponse.json(
            { error: 'You can only assign drivers to your own fleet trips.' },
            { status: 403 }
          );
        }
      }
      const updated = await updateTripKycAndMeta(tripId, {
        driver_name: body.driver_name.trim(),
        driver_phone: body.driver_phone.trim(),
        driver_dl_no: body.driver_dl_no?.trim().toUpperCase(),
      });
      return NextResponse.json({ bundle: updated });
    }

    if (session.role !== 'admin') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }

    if (body.action === 'record_payment') {
      if (!body.eventType || !body.amount || !body.utrNumber) {
        return NextResponse.json(
          { error: 'eventType, amount, and utrNumber are required' },
          { status: 400 }
        );
      }
      const updated = await recordPaymentEvent({
        tripId,
        eventType: body.eventType,
        rail: body.rail || 'MANUAL_NEFT_IMPS',
        amount: Number(body.amount),
        utrNumber: body.utrNumber.trim(),
      });
      return NextResponse.json({ bundle: updated });
    }

    if (body.action === 'add_halting') {
      const updated = await addHaltingCharges(
        tripId,
        Number(body.clientHaltingDelta || 0),
        Number(body.truckHaltingDelta || 0)
      );
      return NextResponse.json({ bundle: updated });
    }

    const updated = await updateTripKycAndMeta(tripId, {
      kyc_checklist: body.kyc_checklist,
      bolt_seal_number: body.bolt_seal_number,
      eway_bill_no: body.eway_bill_no,
      pod_status: body.pod_status,
      vehicle_id: body.vehicle_id,
    });
    return NextResponse.json({ bundle: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update trip' },
      { status: 500 }
    );
  }
}

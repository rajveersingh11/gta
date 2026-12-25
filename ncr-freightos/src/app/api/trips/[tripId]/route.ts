import { NextResponse } from 'next/server';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { getServerSession } from '@/lib/auth/session';
import { safeEqualString } from '@/lib/auth/security';
import { recordOperationalAudit } from '@/lib/audit/operations';
import {
  enqueueEtaUpdate,
  enqueueTripLifecycleNotice,
} from '@/lib/notifications/delivery';
import { validateBoltSealFormat } from '@/lib/utils/compliance';
import { MAX_POD_OTP_ATTEMPTS } from '@/lib/utils/operations';
import {
  hasPartnerIdentity,
  ownsVehicle,
  toClientTripBundle,
  toPartnerTripBundle,
} from '@/lib/auth/authorization';
import {
  addHaltingCharges,
  getDriverTripView,
  getTripBundle,
  listDrivers,
  listVehicles,
  markPodOtpVerified,
  recordPaymentEvent,
  recordPodOtpFailure,
  resetTripPodOtp,
  saveTripPhoto,
  updateTripKycAndMeta,
  updateWaypointTimestamp,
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
      if (
        (session.driverTripId && session.driverTripId !== tripId) ||
        (!session.driverTripId && !token)
      ) {
        return NextResponse.json({ error: 'Driver trip access is not scoped.' }, { status: 403 });
      }
      const driverView = await getDriverTripView(tripId, token);
      if (!driverView) {
        return NextResponse.json({ error: 'Trip not found' }, { status: 404 });
      }
      return NextResponse.json({ driverTrip: driverView });
    }

    if (session.role === 'client' && !session.clientId) {
      return NextResponse.json({ error: 'Client account is not linked.' }, { status: 403 });
    }
    if (session.role === 'partner' && !hasPartnerIdentity(session)) {
      return NextResponse.json({ error: 'Partner account is not linked to a fleet.' }, { status: 403 });
    }
    const bundle = await getTripBundle(
      tripId,
      session.role === 'client'
        ? { clientId: session.clientId }
        : session.role === 'partner'
          ? {
              fleetId: session.fleetId,
              ownerPan: session.ownerPan,
              ownerPhone: session.ownerPhone || session.phone,
            }
          : undefined
    );
    if (!bundle) {
      return NextResponse.json({ error: 'Trip not found' }, { status: 404 });
    }

    if (session.role === 'client') {
      if (!session.clientId || session.clientId !== bundle.client.id) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      return NextResponse.json({ bundle: toClientTripBundle(bundle) });
    }

    if (session.role === 'partner') {
      if (!hasPartnerIdentity(session) || !ownsVehicle(session, bundle.vehicle)) {
        return NextResponse.json({ error: 'Trip not found' }, { status: 404 });
      }
      return NextResponse.json({ bundle: toPartnerTripBundle(bundle) });
    }

    if (session.role !== 'admin') {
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
    const limited = await enforceApiRateLimit(
      req,
      'trip-write',
      session?.uid || 'driver-link',
      session?.role === 'admin' ? 120 : 40,
      900
    );
    if (limited) return limited;
    const body = (await req.json()) as {
      action?:
        | 'update_kyc'
        | 'upload_photo'
        | 'driver_checkin'
        | 'verify_pod_otp'
        | 'reset_pod_otp'
        | 'record_payment'
        | 'update_eta'
        | 'add_halting'
        | 'accept_load'
        | 'assign_driver'
        | 'update_waypoint';
      checkinType?: 'gate_in' | 'confirm_seal' | 'arrived_drop';
      waypointId?: string;
      waypointEvent?: 'arrive' | 'depart';
      driverToken?: string;
      podOtp?: string;
      detention_free_hours?: number;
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
      expectedDeliveryAt?: string;
      clientHaltingDelta?: number;
      truckHaltingDelta?: number;
    };

    if (body.action === 'update_waypoint') {
      if (!body.waypointId || !body.waypointEvent || !['arrive', 'depart'].includes(body.waypointEvent)) {
        return NextResponse.json(
          { error: 'waypointId and waypointEvent (arrive or depart) are required.' },
          { status: 400 }
        );
      }
      const existing = await getTripBundle(tripId);
      if (!existing) {
        return NextResponse.json({ error: 'Trip not found' }, { status: 404 });
      }
      const tokenMatches = Boolean(
        body.driverToken &&
          existing.trip.driver_token &&
          safeEqualString(body.driverToken, existing.trip.driver_token) &&
          (!session || session.role === 'driver')
      );
      const isAdmin = session?.role === 'admin';
      if (!isAdmin && !tokenMatches) {
        return NextResponse.json({ error: 'Driver token or admin access required.' }, { status: 403 });
      }
      const updated = await updateWaypointTimestamp(
        tripId,
        body.waypointId,
        body.waypointEvent
      );
      await recordOperationalAudit(
        req,
        session || { uid: `driver:${tripId}`, role: 'driver', isDemo: false },
        {
          action: 'TRIP_WAYPOINT_UPDATED',
          entityType: 'trip_waypoint',
          entityId: body.waypointId,
          details: { tripId, event: body.waypointEvent },
        }
      );
      if (isAdmin) {
        return NextResponse.json({ bundle: updated });
      }
      const driverTrip = await getDriverTripView(tripId, body.driverToken);
      return NextResponse.json({ driverTrip });
    }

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
      if (existing.trip.cancellation_status && existing.trip.cancellation_status !== 'ACTIVE') {
        return NextResponse.json({ error: 'Trips pending or approved for cancellation cannot accept new photos.' }, { status: 409 });
      }
      const tokenMatches = Boolean(
        body.driverToken &&
          existing.trip.driver_token &&
          safeEqualString(body.driverToken, existing.trip.driver_token) &&
          (!session || session.role === 'driver')
      );
      const isAdmin = session?.role === 'admin';
      const isLinkedDriver =
        session?.role === 'driver' && session.driverTripId === tripId;
      if (
        session?.role === 'driver' &&
        session.driverTripId &&
        session.driverTripId !== tripId
      ) {
        return NextResponse.json({ error: 'Driver trip access is not scoped.' }, { status: 403 });
      }
      const isFleetOwner =
        session?.role === 'partner' &&
        hasPartnerIdentity(session) &&
        ownsVehicle(session, existing.vehicle);
      if (!tokenMatches && !isAdmin && !isFleetOwner && !isLinkedDriver) {
        return NextResponse.json({ error: 'Invalid driver link token.' }, { status: 401 });
      }
      const escapedTripId = tripId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const photoRefPattern = new RegExp(
        `^(?:sandbox:)?pod-photos:trips/${escapedTripId}/[a-zA-Z0-9_-]+\\.(?:jpg|jpeg|png|webp)$`,
        'i'
      );
      if (!photoRefPattern.test(body.photoUrl)) {
        return NextResponse.json(
          { error: 'Invalid trip photo storage reference.' },
          { status: 400 }
        );
      }

      let podOtpVerifiedAt: string | undefined;
      if (
        body.photoSlot === 'pod' &&
        !isAdmin &&
        existing.trip.pod_otp_code &&
        !existing.trip.pod_otp_verified_at
      ) {
        const attempts = Number(existing.trip.pod_otp_attempts || 0);
        if (attempts >= MAX_POD_OTP_ATTEMPTS) {
          return NextResponse.json(
            {
              error: `Delivery OTP locked after ${MAX_POD_OTP_ATTEMPTS} failed attempts. Ask Dispatch Admin to reset the OTP.`,
              otpLocked: true,
            },
            { status: 429 }
          );
        }
        const suppliedOtp = (body.podOtp || '').trim();
        if (!/^\d{6}$/.test(suppliedOtp)) {
          return NextResponse.json(
            {
              error: 'Enter the 6-digit consignee delivery OTP to close POD.',
              otpRequired: true,
            },
            { status: 400 }
          );
        }
        if (!safeEqualString(suppliedOtp, existing.trip.pod_otp_code)) {
          const nextAttempts = await recordPodOtpFailure(tripId);
          await recordOperationalAudit(req, session, {
            action: 'POD_OTP_FAILED',
            entityType: 'trip',
            entityId: tripId,
            details: { attempts: nextAttempts },
          });
          const remaining = Math.max(0, MAX_POD_OTP_ATTEMPTS - nextAttempts);
          return NextResponse.json(
            {
              error:
                remaining > 0
                  ? `Invalid consignee OTP (${remaining} attempt${remaining === 1 ? '' : 's'} remaining).`
                  : `Invalid consignee OTP. Delivery OTP is now locked — ask Dispatch Admin to reset it.`,
              remainingAttempts: remaining,
              otpLocked: remaining === 0,
            },
            { status: 400 }
          );
        }
        podOtpVerifiedAt = new Date().toISOString();
        await recordOperationalAudit(req, session, {
          action: 'POD_OTP_VERIFIED',
          entityType: 'trip',
          entityId: tripId,
          details: { source: 'upload_photo' },
        });
      }

      const updated = await saveTripPhoto(tripId, body.photoSlot, body.photoUrl, {
        podOtpVerifiedAt,
      });
      await recordOperationalAudit(req, session, {
        action: 'TRIP_PHOTO_UPLOADED',
        entityType: 'trip',
        entityId: tripId,
        details: { photoSlot: body.photoSlot },
      });
      if (!session || session.role === 'driver') {
        const driverTrip = await getDriverTripView(tripId, body.driverToken);
        return NextResponse.json({ driverTrip });
      }
      if (session.role === 'partner') {
        return NextResponse.json({ bundle: toPartnerTripBundle(updated) });
      }
      return NextResponse.json({ bundle: updated });
    }

    if (body.action === 'verify_pod_otp') {
      const existing = await getTripBundle(tripId);
      if (!existing) {
        return NextResponse.json({ error: 'Trip not found' }, { status: 404 });
      }
      if (existing.trip.cancellation_status && existing.trip.cancellation_status !== 'ACTIVE') {
        return NextResponse.json(
          { error: 'Cancelled or pending-cancellation trips cannot verify delivery OTP.' },
          { status: 409 }
        );
      }
      const hasPrivilegedSession =
        session &&
        (session.role === 'admin' ||
          (session.role === 'partner' &&
            hasPartnerIdentity(session) &&
            ownsVehicle(session, existing.vehicle)) ||
          (session.role === 'driver' &&
            session.driverTripId === tripId &&
            !body.driverToken));
      const tokenMatches =
        Boolean(body.driverToken) &&
        Boolean(existing.trip.driver_token) &&
        safeEqualString(body.driverToken!, existing.trip.driver_token!) &&
        (!session || session.role === 'driver');
      if (!hasPrivilegedSession && !tokenMatches) {
        return NextResponse.json(
          { error: 'Valid driver link token required to verify delivery OTP.' },
          { status: 401 }
        );
      }
      if (existing.trip.pod_otp_verified_at) {
        const driverTrip = await getDriverTripView(tripId, body.driverToken);
        return NextResponse.json({ ok: true, alreadyVerified: true, driverTrip });
      }
      if (!existing.trip.pod_otp_code) {
        return NextResponse.json(
          { error: 'No delivery OTP is configured for this trip.' },
          { status: 400 }
        );
      }
      const attempts = Number(existing.trip.pod_otp_attempts || 0);
      if (attempts >= MAX_POD_OTP_ATTEMPTS) {
        return NextResponse.json(
          {
            error: `Delivery OTP locked after ${MAX_POD_OTP_ATTEMPTS} failed attempts. Ask Dispatch Admin to reset it.`,
            otpLocked: true,
          },
          { status: 429 }
        );
      }
      const suppliedOtp = (body.podOtp || '').trim();
      if (!/^\d{6}$/.test(suppliedOtp)) {
        return NextResponse.json(
          { error: 'Enter the 6-digit consignee delivery OTP.' },
          { status: 400 }
        );
      }
      if (!safeEqualString(suppliedOtp, existing.trip.pod_otp_code)) {
        const nextAttempts = await recordPodOtpFailure(tripId);
        await recordOperationalAudit(req, session, {
          action: 'POD_OTP_FAILED',
          entityType: 'trip',
          entityId: tripId,
          details: { attempts: nextAttempts },
        });
        const remaining = Math.max(0, MAX_POD_OTP_ATTEMPTS - nextAttempts);
        return NextResponse.json(
          {
            error:
              remaining > 0
                ? `Invalid consignee OTP (${remaining} attempt${remaining === 1 ? '' : 's'} remaining).`
                : 'Invalid consignee OTP. Delivery OTP is now locked — ask Dispatch Admin to reset it.',
            remainingAttempts: remaining,
            otpLocked: remaining === 0,
          },
          { status: 400 }
        );
      }
      await markPodOtpVerified(tripId);
      await recordOperationalAudit(req, session, {
        action: 'POD_OTP_VERIFIED',
        entityType: 'trip',
        entityId: tripId,
        details: { source: 'verify_pod_otp' },
      });
      const driverTrip = await getDriverTripView(tripId, body.driverToken);
      return NextResponse.json({ ok: true, driverTrip });
    }

    if (body.action === 'driver_checkin') {
      const existing = await getTripBundle(tripId);
      if (!existing) {
        return NextResponse.json({ error: 'Trip not found' }, { status: 404 });
      }
      if (existing.trip.cancellation_status && existing.trip.cancellation_status !== 'ACTIVE') {
        return NextResponse.json({ error: 'Trips pending or approved for cancellation cannot accept duty check-ins.' }, { status: 409 });
      }
      const hasPrivilegedSession =
        session &&
        (session.role === 'admin' ||
          (session.role === 'partner' &&
            hasPartnerIdentity(session) &&
            ownsVehicle(session, existing.vehicle)) ||
          (session.role === 'driver' &&
            session.driverTripId === tripId &&
            !body.driverToken));
      const tokenMatches =
        Boolean(body.driverToken) &&
        Boolean(existing.trip.driver_token) &&
        safeEqualString(body.driverToken!, existing.trip.driver_token!) &&
        (!session || session.role === 'driver');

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
        if (!cleanSeal || !validateBoltSealFormat(cleanSeal)) {
          return NextResponse.json(
            { error: 'Enter a valid Bolt Seal serial number (4–32 alphanumeric/hyphen chars).' },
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

      await recordOperationalAudit(req, session, {
        action: 'DRIVER_CHECKIN',
        entityType: 'trip',
        entityId: tripId,
        details: { checkinType: body.checkinType || 'unknown' },
      });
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
      if (session.role === 'partner') {
        if (!hasPartnerIdentity(session)) {
          return NextResponse.json({ error: 'Partner account is not linked to a fleet.' }, { status: 403 });
        }
        const [existing, fleetVehicles] = await Promise.all([
          getTripBundle(tripId, {
            fleetId: session.fleetId,
            ownerPan: session.ownerPan,
            ownerPhone: session.ownerPhone || session.phone,
            includeUnassigned: true,
          }),
          listVehicles({
            fleetId: session.fleetId,
            ownerPan: session.ownerPan,
            ownerPhone: session.ownerPhone || session.phone,
          }),
        ]);
        if (!existing || existing.trip.vehicle_id) {
          return NextResponse.json({ error: 'Load is no longer available.' }, { status: 409 });
        }
        if (!fleetVehicles.some((vehicle) => vehicle.id === body.vehicle_id)) {
          return NextResponse.json({ error: 'Vehicle does not belong to this fleet.' }, { status: 403 });
        }
        if (!session.fleetId && !session.ownerPan) {
          return NextResponse.json({ error: 'Partner account is missing its fleet identifier.' }, { status: 403 });
        }
        const fleetDrivers = await listDrivers({
          fleetId: session.fleetId,
          ownerPan: session.ownerPan,
        });
        if (
          !fleetDrivers.some(
            (driver) =>
              driver.driver_name === body.driver_name?.trim() &&
              driver.driver_phone === body.driver_phone?.trim() &&
              (!driver.assigned_vehicle_id ||
                driver.assigned_vehicle_id === body.vehicle_id)
          )
        ) {
          return NextResponse.json({ error: 'Driver is not registered to this fleet.' }, { status: 403 });
        }
      }
      if (
        body.expectedDeliveryAt &&
        Number.isNaN(Date.parse(body.expectedDeliveryAt))
      ) {
        return NextResponse.json({ error: 'Invalid expected delivery time.' }, { status: 400 });
      }
      const updated = await updateTripKycAndMeta(tripId, {
        vehicle_id: body.vehicle_id,
        driver_name: body.driver_name,
        driver_phone: body.driver_phone,
        driver_dl_no: body.driver_dl_no,
      });
      await recordOperationalAudit(req, session, {
        action: 'TRIP_LOAD_ACCEPTED',
        entityType: 'trip',
        entityId: tripId,
        details: { vehicleId: body.vehicle_id },
      });
      await enqueueTripLifecycleNotice({
        tripId,
        clientId: updated.client.id,
        eventType: 'DRIVER_ASSIGNED',
        message: `Truck ${updated.vehicle?.vehicle_number || 'assigned'} and driver ${updated.trip.driver_name} are assigned to shipment ${updated.trip.lr_number}.`,
        idempotencyKey: `driver-assigned:${tripId}:${updated.trip.vehicle_id || 'none'}:${updated.trip.driver_phone}`,
      });
      return NextResponse.json({
        bundle:
          session.role === 'partner' ? toPartnerTripBundle(updated) : updated,
      });
    }

    if (body.action === 'assign_driver' && (session.role === 'partner' || session.role === 'admin')) {
      if (!body.driver_name || !body.driver_phone) {
        return NextResponse.json(
          { error: 'driver_name and driver_phone are required' },
          { status: 400 }
        );
      }
      if (session.role === 'partner') {
        const existing = await getTripBundle(tripId, {
          fleetId: session.fleetId,
          ownerPan: session.ownerPan,
          ownerPhone: session.ownerPhone || session.phone,
        });
        if (
          !hasPartnerIdentity(session) ||
          !existing ||
          !ownsVehicle(session, existing.vehicle)
        ) {
          return NextResponse.json(
            { error: 'You can only assign drivers to your own fleet trips.' },
            { status: 403 }
          );
        }
        if (!session.fleetId && !session.ownerPan) {
          return NextResponse.json({ error: 'Partner account is missing its fleet identifier.' }, { status: 403 });
        }
        const drivers = await listDrivers({
          fleetId: session.fleetId,
          ownerPan: session.ownerPan,
        });
        if (
          !drivers.some(
            (driver) =>
              driver.driver_phone === body.driver_phone?.trim() &&
              driver.driver_name === body.driver_name?.trim()
          )
        ) {
          return NextResponse.json({ error: 'Driver is not registered to this fleet.' }, { status: 403 });
        }
      }
      const updated = await updateTripKycAndMeta(tripId, {
        driver_name: body.driver_name.trim(),
        driver_phone: body.driver_phone.trim(),
        driver_dl_no: body.driver_dl_no?.trim().toUpperCase(),
      });
      await recordOperationalAudit(req, session, {
        action: 'TRIP_DRIVER_ASSIGNED',
        entityType: 'trip',
        entityId: tripId,
      });
      await enqueueTripLifecycleNotice({
        tripId,
        clientId: updated.client.id,
        eventType: 'DRIVER_ASSIGNED',
        message: `Driver ${updated.trip.driver_name} has been assigned to shipment ${updated.trip.lr_number}.`,
        idempotencyKey: `driver-assigned:${tripId}:${updated.trip.driver_phone}`,
      });
      return NextResponse.json({
        bundle:
          session.role === 'partner' ? toPartnerTripBundle(updated) : updated,
      });
    }

    if (session.role !== 'admin') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }

    const adminExisting = await getTripBundle(tripId);
    if (!adminExisting) {
      return NextResponse.json({ error: 'Trip not found' }, { status: 404 });
    }
    if (
      adminExisting.trip.cancellation_status &&
      adminExisting.trip.cancellation_status !== 'ACTIVE'
    ) {
      return NextResponse.json(
        { error: 'Trips pending or approved for cancellation cannot be modified.' },
        { status: 409 }
      );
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
      await recordOperationalAudit(req, session, {
        action: 'TRIP_PAYMENT_RECORDED',
        entityType: 'trip',
        entityId: tripId,
        details: {
          eventType: body.eventType,
          rail: body.rail || 'MANUAL_NEFT_IMPS',
          amount: Number(body.amount),
        },
      });
      return NextResponse.json({ bundle: updated });
    }

    if (body.action === 'add_halting') {
      const updated = await addHaltingCharges(
        tripId,
        Number(body.clientHaltingDelta || 0),
        Number(body.truckHaltingDelta || 0)
      );
      await recordOperationalAudit(req, session, {
        action: 'TRIP_HALTING_CHARGES_UPDATED',
        entityType: 'trip',
        entityId: tripId,
        details: {
          clientDelta: Number(body.clientHaltingDelta || 0),
          truckDelta: Number(body.truckHaltingDelta || 0),
        },
      });
      return NextResponse.json({ bundle: updated });
    }

    if (body.action === 'reset_pod_otp') {
      const updated = await resetTripPodOtp(tripId);
      await recordOperationalAudit(req, session, {
        action: 'POD_OTP_RESET',
        entityType: 'trip',
        entityId: tripId,
        details: { resetByRole: session.role },
      });
      return NextResponse.json({ bundle: updated });
    }

    if (body.detention_free_hours !== undefined) {
      const freeHours = Number(body.detention_free_hours);
      if (!Number.isInteger(freeHours) || freeHours < 1 || freeHours > 168) {
        return NextResponse.json(
          { error: 'Detention free hours must be a whole number between 1 and 168.' },
          { status: 400 }
        );
      }
    }

    const updated = await updateTripKycAndMeta(tripId, {
      kyc_checklist: body.kyc_checklist,
      bolt_seal_number: body.bolt_seal_number,
      eway_bill_no: body.eway_bill_no,
      pod_status: body.pod_status,
      expected_delivery_at: body.expectedDeliveryAt,
      vehicle_id: body.vehicle_id,
      detention_free_hours:
        body.detention_free_hours !== undefined
          ? Number(body.detention_free_hours)
          : undefined,
    });
    if (body.expectedDeliveryAt) {
      await enqueueEtaUpdate({
        tripId,
        clientId: updated.client.id,
        lrNumber: updated.trip.lr_number,
        destination: updated.trip.destination_hub,
        expectedDeliveryAt: body.expectedDeliveryAt,
      });
    }
    await recordOperationalAudit(req, session, {
      action: 'TRIP_DETAILS_UPDATED',
      entityType: 'trip',
      entityId: tripId,
      details: {
        action: body.action || 'update_kyc',
        podStatus: body.pod_status || null,
        etaUpdated: Boolean(body.expectedDeliveryAt),
      },
    });
    return NextResponse.json({ bundle: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update trip' },
      { status: 500 }
    );
  }
}

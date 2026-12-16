import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { getServerSession } from '@/lib/auth/session';
import { hasPartnerIdentity, ownsVehicle } from '@/lib/auth/authorization';
import { getTripBundle } from '@/lib/data/repository';
import { recordOperationalAudit } from '@/lib/audit/operations';
import { createSupabaseAdminClient, isSupabaseAdminConfigured } from '@/lib/supabase/server';

const locationSchema = z.object({
  action: z.enum(['consent', 'revoke', 'location']),
  driverToken: z.string().optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  accuracy: z.number().positive().max(1000).optional(),
});

type RouteContext = { params: Promise<{ tripId: string }> };

function isDriverAuthorized(
  session: Awaited<ReturnType<typeof getServerSession>>,
  driverToken: string | undefined,
  tripId: string,
  storedToken: string
) {
  const linkedDriver = session?.role === 'driver' && session.driverTripId === tripId;
  const tokenSessionAllowed = !session || session.role === 'driver';
  const supplied = Buffer.from(driverToken || '');
  const expected = Buffer.from(storedToken);
  const validLinkToken = Boolean(
    tokenSessionAllowed &&
      supplied.length === expected.length &&
      crypto.timingSafeEqual(supplied, expected)
  );
  return linkedDriver || validLinkToken;
}

export async function GET(req: Request, context: RouteContext) {
  try {
    const { tripId } = await context.params;
    const session = await getServerSession();
    if (!session || !['admin', 'partner'].includes(session.role)) {
      return NextResponse.json({ error: 'Operations access required.' }, { status: 403 });
    }
    if (!isSupabaseAdminConfigured()) {
      return NextResponse.json({ error: 'Persistent location storage is required.' }, { status: 503 });
    }

    const bundle = await getTripBundle(
      tripId,
      session.role === 'partner'
        ? {
            ownerPan: session.ownerPan,
            ownerPhone: session.ownerPhone || session.phone,
          }
        : undefined
    );
    if (
      !bundle ||
      bundle.trip.pod_status !== 'In Transit' ||
      bundle.trip.cancellation_status !== 'ACTIVE' ||
      (session.role === 'partner' &&
        (!hasPartnerIdentity(session) || !ownsVehicle(session, bundle.vehicle)))
    ) {
      return NextResponse.json({ error: 'Active trip location not found.' }, { status: 404 });
    }

    const { data, error } = await createSupabaseAdminClient()
      .from('trip_driver_locations')
      .select('latitude, longitude, accuracy_m, recorded_at, expires_at')
      .eq('trip_id', tripId)
      .gt('expires_at', new Date().toISOString())
      .maybeSingle();
    if (error) throw new Error(`Unable to load trip location: ${error.message}`);
    return NextResponse.json({ location: data || null });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to load trip location.' },
      { status: 503 }
    );
  }
}

export async function POST(req: Request, context: RouteContext) {
  try {
    const { tripId } = await context.params;
    const session = await getServerSession();
    const parsed = locationSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid location request.' }, { status: 400 });
    }
    const body = parsed.data;
    const bundle = await getTripBundle(tripId);
    if (!bundle) return NextResponse.json({ error: 'Trip not found.' }, { status: 404 });
    if (!isDriverAuthorized(session, body.driverToken, tripId, bundle.trip.driver_token)) {
      return NextResponse.json({ error: 'Valid driver link or trip session required.' }, { status: 401 });
    }
    if (!isSupabaseAdminConfigured()) {
      return NextResponse.json({ error: 'Persistent location storage is required.' }, { status: 503 });
    }

    const client = createSupabaseAdminClient();
    const now = new Date();
    const nowIso = now.toISOString();
    if (body.action === 'revoke') {
      const limited = await enforceApiRateLimit(
        req,
        'trip-location-control',
        session?.uid || tripId,
        20,
        900
      );
      if (limited) return limited;
      const { error: revokeError } = await client
        .from('trip_driver_location_consents')
        .update({ revoked_at: nowIso })
        .eq('trip_id', tripId)
        .is('revoked_at', null);
      if (revokeError) throw new Error(`Unable to revoke location consent: ${revokeError.message}`);
      const { error: deleteError } = await client
        .from('trip_driver_locations')
        .delete()
        .eq('trip_id', tripId);
      if (deleteError) throw new Error(`Unable to delete shared location: ${deleteError.message}`);
      await recordOperationalAudit(req, session, {
        action: 'DRIVER_LOCATION_CONSENT_REVOKED',
        entityType: 'trip',
        entityId: tripId,
      });
      return NextResponse.json({ success: true, sharing: false });
    }

    if (
      bundle.trip.pod_status !== 'In Transit' ||
      bundle.trip.cancellation_status !== 'ACTIVE'
    ) {
      return NextResponse.json({ error: 'Location sharing is limited to active trips in transit.' }, { status: 409 });
    }

    if (body.action === 'consent') {
      const limited = await enforceApiRateLimit(
        req,
        'trip-location-control',
        session?.uid || tripId,
        20,
        900
      );
      if (limited) return limited;
      const expiresAt = new Date(now.getTime() + 6 * 60 * 60 * 1000).toISOString();
      const { error } = await client
        .from('trip_driver_location_consents')
        .upsert(
          { trip_id: tripId, consented_at: nowIso, revoked_at: null, expires_at: expiresAt },
          { onConflict: 'trip_id' }
        );
      if (error) throw new Error(`Unable to record location consent: ${error.message}`);
      await recordOperationalAudit(req, session, {
        action: 'DRIVER_LOCATION_CONSENT_GRANTED',
        entityType: 'trip',
        entityId: tripId,
        details: { expiresAt },
      });
      return NextResponse.json({ success: true, expiresAt });
    }

    if (
      body.latitude === undefined ||
      body.longitude === undefined ||
      body.accuracy === undefined
    ) {
      return NextResponse.json({ error: 'Coordinates and accuracy are required.' }, { status: 400 });
    }
    const { data: consent, error: consentError } = await client
      .from('trip_driver_location_consents')
      .select('expires_at')
      .eq('trip_id', tripId)
      .is('revoked_at', null)
      .gt('expires_at', nowIso)
      .maybeSingle();
    if (consentError) throw new Error(`Unable to validate location consent: ${consentError.message}`);
    if (!consent) {
      return NextResponse.json({ error: 'Location sharing consent is required.' }, { status: 403 });
    }
    const { data: previousLocation, error: previousError } = await client
      .from('trip_driver_locations')
      .select('recorded_at')
      .eq('trip_id', tripId)
      .maybeSingle();
    if (previousError) throw new Error(`Unable to check location update rate: ${previousError.message}`);
    if (
      previousLocation &&
      now.getTime() - new Date(previousLocation.recorded_at).getTime() < 90_000
    ) {
      return NextResponse.json({ error: 'Location was updated too recently.' }, { status: 429 });
    }
    const { error } = await client
      .from('trip_driver_locations')
      .upsert(
        {
          trip_id: tripId,
          latitude: Number(body.latitude.toFixed(4)),
          longitude: Number(body.longitude.toFixed(4)),
          accuracy_m: Number(body.accuracy.toFixed(2)),
          recorded_at: nowIso,
          expires_at: consent.expires_at,
        },
        { onConflict: 'trip_id' }
      );
    if (error) throw new Error(`Unable to save trip location: ${error.message}`);
    return NextResponse.json({ success: true, recordedAt: nowIso });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to update trip location.' },
      { status: 503 }
    );
  }
}

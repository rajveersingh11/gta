import { NextResponse } from 'next/server';
import { getServerSession } from '@/lib/auth/session';
import { safeEqualString } from '@/lib/auth/security';
import { recordOperationalAudit } from '@/lib/audit/operations';
import { hasPartnerIdentity, ownsVehicle } from '@/lib/auth/authorization';
import { getTripBundle } from '@/lib/data/repository';
import { readSandboxStorageFile, resolveSignedUrl, StorageBucket } from '@/lib/supabase/storage';
import { isSupabaseAdminConfigured } from '@/lib/supabase/server';

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const bucket = searchParams.get('bucket') as StorageBucket | null;
  const objectPath = searchParams.get('path') || '';
  const driverToken = searchParams.get('token') || '';

  const pathParts = objectPath.split('/');
  if (
    (bucket !== 'pod-photos' &&
      bucket !== 'kyc-docs' &&
      bucket !== 'trip-cost-evidence' &&
      bucket !== 'halting-evidence') ||
    !objectPath ||
    objectPath.includes('\\') ||
    pathParts.some((part) => !part || part === '.' || part === '..')
  ) {
    return NextResponse.json({ error: 'Invalid file reference' }, { status: 400 });
  }

  const session = await getServerSession();
  if (bucket === 'kyc-docs') {
    if (!objectPath.startsWith('firm/')) {
      return NextResponse.json({ error: 'Invalid firm document path.' }, { status: 400 });
    }
    if (
      !session ||
      (session.role !== 'admin' &&
        !(session.role === 'client' && session.clientId))
    ) {
      return NextResponse.json({ error: 'Not authorized to view firm documents.' }, { status: 403 });
    }
  } else if (bucket === 'trip-cost-evidence') {
    const tripId = pathParts[1];
    if (
      pathParts.length !== 4 ||
      pathParts[0] !== 'trips' ||
      !/^[0-9a-f-]{36}$/i.test(tripId || '') ||
      pathParts[2] !== 'cost-evidence' ||
      !/^[a-zA-Z0-9_-]+\.(pdf|jpg|png|webp)$/i.test(pathParts[3] || '')
    ) {
      return NextResponse.json({ error: 'Invalid trip-cost evidence path.' }, { status: 400 });
    }
    if (session?.role !== 'admin') {
      return NextResponse.json({ error: 'Admin access required to view trip-cost evidence.' }, { status: 403 });
    }
    await recordOperationalAudit(req, session, {
      action: 'PRIVATE_EVIDENCE_VIEWED',
      entityType: 'trip',
      entityId: tripId || null,
      details: { bucket },
    });
  } else if (bucket === 'halting-evidence') {
    const tripId = pathParts[1];
    if (
      pathParts.length !== 4 ||
      pathParts[0] !== 'trips' ||
      !/^[0-9a-f-]{36}$/i.test(tripId || '') ||
      pathParts[2] !== 'halting-evidence' ||
      !/^[a-zA-Z0-9_-]+\.(pdf|jpg|png|webp)$/i.test(pathParts[3] || '')
    ) {
      return NextResponse.json({ error: 'Invalid halting evidence path.' }, { status: 400 });
    }
    if (!session || (session.role !== 'admin' && session.role !== 'partner')) {
      return NextResponse.json({ error: 'Unauthorized to view halting evidence.' }, { status: 403 });
    }
    const bundle = await getTripBundle(
      tripId,
      session.role === 'partner'
        ? { ownerPan: session.ownerPan, ownerPhone: session.ownerPhone || session.phone }
        : undefined
    );
    if (!bundle) return NextResponse.json({ error: 'Trip not found.' }, { status: 404 });
    if (
      session.role === 'partner' &&
      (!hasPartnerIdentity(session) || !ownsVehicle(session, bundle.vehicle))
    ) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }
    await recordOperationalAudit(req, session, {
      action: 'PRIVATE_EVIDENCE_VIEWED',
      entityType: 'trip',
      entityId: tripId,
      details: { bucket },
    });
  } else {
    const tripId = pathParts[0] === 'trips' ? pathParts[1] : '';
    if (!tripId || pathParts.length < 3) {
      return NextResponse.json({ error: 'Invalid trip document path.' }, { status: 400 });
    }
    if (session?.role === 'client' && !session.clientId) {
      return NextResponse.json({ error: 'Client account is not linked.' }, { status: 403 });
    }
    if (session?.role === 'partner' && !hasPartnerIdentity(session)) {
      return NextResponse.json({ error: 'Partner account is not linked to a fleet.' }, { status: 403 });
    }
    const bundle = await getTripBundle(
      tripId,
      session?.role === 'client'
        ? { clientId: session.clientId }
        : session?.role === 'partner'
          ? {
              ownerPan: session.ownerPan,
              ownerPhone: session.ownerPhone || session.phone,
            }
          : undefined
    );
    if (!bundle) {
      return NextResponse.json({ error: 'Trip not found.' }, { status: 404 });
    }
    const tokenMatches = Boolean(
      driverToken &&
        bundle.trip.driver_token &&
        safeEqualString(driverToken, bundle.trip.driver_token)
    );
    const authorized =
      session?.role === 'admin' ||
      (session?.role === 'client' && session.clientId === bundle.client.id) ||
      (session?.role === 'partner' &&
        hasPartnerIdentity(session) &&
        ownsVehicle(session, bundle.vehicle)) ||
      (session?.role === 'driver' &&
        (session.driverTripId === tripId || tokenMatches)) ||
      (!session && tokenMatches);
    if (!authorized) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }
  }

  if (
    (bucket === 'trip-cost-evidence' || bucket === 'halting-evidence') &&
    isSupabaseAdminConfigured()
  ) {
    const signedUrl = await resolveSignedUrl(`${bucket}:${objectPath}`);
    if (!signedUrl) return NextResponse.json({ error: 'Evidence file not found.' }, { status: 404 });
    return NextResponse.redirect(signedUrl, {
      status: 302,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  }

  const file = readSandboxStorageFile(bucket, objectPath);
  if (!file) {
    return NextResponse.json({ error: 'File not found' }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(file.buffer), {
    status: 200,
    headers: {
      'Content-Type': file.contentType,
      'Cache-Control': 'private, max-age=300',
    },
  });
}

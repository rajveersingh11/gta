import { NextResponse } from 'next/server';
import { getServerSession } from '@/lib/auth/session';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { hasPartnerIdentity, ownsVehicle } from '@/lib/auth/authorization';
import { getTripBundle } from '@/lib/data/repository';
import {
  resolveSignedUrl,
  StorageBucket,
  uploadPrivateObject,
} from '@/lib/supabase/storage';

const MAX_PHOTO_BYTES = 220 * 1024; // Hard cap (~180 KB compressed driver photos)
const MAX_DOC_BYTES = 5 * 1024 * 1024; // 5 MB for statutory PDFs/scans

export async function POST(req: Request) {
  try {
    const session = await getServerSession();
    const limited = await enforceApiRateLimit(
      req,
      `storage-upload-${session?.role || 'driver-link'}`,
      session?.uid || 'driver-link',
      session?.role === 'admin' ? 120 : 30,
      900
    );
    if (limited) return limited;
    const form = await req.formData();

    const file = form.get('file');
    const bucket = String(form.get('bucket') || '') as StorageBucket;
    const key = String(form.get('key') || 'upload').replace(/[^a-zA-Z0-9_-]/g, '');
    const tripId = String(form.get('tripId') || '');
    const driverToken = String(form.get('driverToken') || '');

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'File is required.' }, { status: 400 });
    }
    if (bucket !== 'pod-photos' && bucket !== 'kyc-docs') {
      return NextResponse.json({ error: 'Invalid private bucket.' }, { status: 400 });
    }

    if (bucket === 'kyc-docs') {
      if (!session || session.role !== 'admin') {
        return NextResponse.json(
          { error: 'Admin access required to upload firm KYC documents.' },
          { status: 403 }
        );
      }
      if (file.size > MAX_DOC_BYTES) {
        return NextResponse.json(
          { error: 'Firm document must be under 5 MB.' },
          { status: 400 }
        );
      }
    }

    if (bucket === 'pod-photos') {
      if (!tripId) {
        return NextResponse.json({ error: 'tripId is required.' }, { status: 400 });
      }
      if (
        session &&
        session.role !== 'admin' &&
        session.role !== 'partner' &&
        session.role !== 'driver'
      ) {
        return NextResponse.json({ error: 'Unauthorized photo upload.' }, { status: 403 });
      }
      if (session?.role === 'partner' && !hasPartnerIdentity(session)) {
        return NextResponse.json({ error: 'Partner account is not linked to a fleet.' }, { status: 403 });
      }
      const bundle = await getTripBundle(
        tripId,
        session?.role === 'partner'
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
        driverToken && driverToken === bundle.trip.driver_token
      );
      const isAdmin = session?.role === 'admin';
      const isFleetOwner =
        session?.role === 'partner' &&
        hasPartnerIdentity(session) &&
        ownsVehicle(session, bundle.vehicle);
      const isAssignedDriver =
        session?.role === 'driver' &&
        (session.driverTripId === tripId || tokenMatches);
      const isDriverLink = !session && tokenMatches;
      if (!isAdmin && !isFleetOwner && !isAssignedDriver && !isDriverLink) {
        return NextResponse.json({ error: 'Unauthorized photo upload.' }, { status: 403 });
      }
      if (file.size > MAX_PHOTO_BYTES) {
        return NextResponse.json(
          { error: 'Driver photo exceeds 220 KB limit after compression.' },
          { status: 400 }
        );
      }
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const ext =
      file.type === 'application/pdf'
        ? 'pdf'
        : file.type === 'image/png'
          ? 'png'
          : file.type === 'image/webp'
            ? 'webp'
            : 'jpg';

    const objectPath =
      bucket === 'pod-photos'
        ? `trips/${tripId}/${key}_${Date.now()}.${ext}`
        : `firm/${key}_${Date.now()}.${ext}`;

    const storageRef = await uploadPrivateObject(
      bucket,
      objectPath,
      bytes,
      file.type || 'application/octet-stream'
    );
    const signedUrl = await resolveSignedUrl(storageRef, 900, driverToken || undefined);

    return NextResponse.json({
      storageRef,
      signedUrl,
      sizeKb: Math.round(file.size / 1024),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Upload failed' },
      { status: 500 }
    );
  }
}

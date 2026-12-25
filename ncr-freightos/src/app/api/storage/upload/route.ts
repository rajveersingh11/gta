import { NextResponse } from 'next/server';
import { getServerSession } from '@/lib/auth/session';
import { safeEqualString } from '@/lib/auth/security';
import { recordOperationalAudit } from '@/lib/audit/operations';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { hasPartnerIdentity, ownsVehicle } from '@/lib/auth/authorization';
import { getTripBundle } from '@/lib/data/repository';
import { matchesDeclaredMime } from '@/lib/utils/fileSignatures';
import {
  resolveSignedUrl,
  StorageBucket,
  uploadPrivateObject,
} from '@/lib/supabase/storage';

const MAX_PHOTO_BYTES = 220 * 1024; // Hard cap (~180 KB compressed driver photos)
const MAX_DOC_BYTES = 5 * 1024 * 1024; // 5 MB for statutory PDFs/scans
const ALLOWED_PHOTO_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_DOC_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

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
    const captureMode = String(form.get('captureMode') || '').trim() || null;

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'File is required.' }, { status: 400 });
    }
    if (
      bucket !== 'pod-photos' &&
      bucket !== 'kyc-docs' &&
      bucket !== 'halting-evidence'
    ) {
      return NextResponse.json({ error: 'Invalid private bucket.' }, { status: 400 });
    }

    if (bucket === 'kyc-docs') {
      if (!session || session.role !== 'admin') {
        return NextResponse.json(
          { error: 'Admin access required to upload firm KYC documents.' },
          { status: 403 }
        );
      }
      if (!ALLOWED_DOC_TYPES.has(file.type)) {
        return NextResponse.json(
          { error: 'Only PDF, JPEG, PNG, or WebP documents are allowed.' },
          { status: 400 }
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
      if (
        bundle.trip.cancellation_status &&
        bundle.trip.cancellation_status !== 'ACTIVE'
      ) {
        return NextResponse.json(
          { error: 'Trips pending or approved for cancellation cannot accept new photos.' },
          { status: 409 }
        );
      }
      const tokenMatches = Boolean(
        driverToken &&
          bundle.trip.driver_token &&
          safeEqualString(driverToken, bundle.trip.driver_token)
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
      if (!ALLOWED_PHOTO_TYPES.has(file.type)) {
        return NextResponse.json(
          { error: 'Only JPEG, PNG, or WebP images are allowed for trip photos.' },
          { status: 400 }
        );
      }
      if (file.size > MAX_PHOTO_BYTES) {
        return NextResponse.json(
          { error: 'Driver photo exceeds 220 KB limit after compression.' },
          { status: 400 }
        );
      }
    }

    if (bucket === 'halting-evidence') {
      if (!session || (session.role !== 'admin' && session.role !== 'partner')) {
        return NextResponse.json(
          { error: 'Admin or owning partner access required for halting evidence.' },
          { status: 403 }
        );
      }
      if (!tripId) {
        return NextResponse.json({ error: 'tripId is required.' }, { status: 400 });
      }
      if (session.role === 'partner' && !hasPartnerIdentity(session)) {
        return NextResponse.json({ error: 'Partner account is not linked to a fleet.' }, { status: 403 });
      }
      const bundle = await getTripBundle(
        tripId,
        session.role === 'partner'
          ? { ownerPan: session.ownerPan, ownerPhone: session.ownerPhone || session.phone }
          : undefined
      );
      if (!bundle) {
        return NextResponse.json({ error: 'Trip not found.' }, { status: 404 });
      }
      if (session.role === 'partner' && !ownsVehicle(session, bundle.vehicle)) {
        return NextResponse.json({ error: 'Unauthorized halting evidence upload.' }, { status: 403 });
      }
      if (!ALLOWED_DOC_TYPES.has(file.type)) {
        return NextResponse.json(
          { error: 'Only PDF, JPEG, PNG, or WebP files are allowed for halting evidence.' },
          { status: 400 }
        );
      }
      if (file.size === 0 || file.size > MAX_DOC_BYTES) {
        return NextResponse.json(
          { error: 'Halting evidence must be a non-empty file under 5 MB.' },
          { status: 400 }
        );
      }
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    if (!matchesDeclaredMime(bytes, file.type)) {
      return NextResponse.json(
        { error: 'Uploaded file contents do not match the declared file type.' },
        { status: 400 }
      );
    }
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
        : bucket === 'halting-evidence'
          ? `trips/${tripId}/halting-evidence/${key}_${Date.now()}.${ext}`
          : `firm/${key}_${Date.now()}.${ext}`;

    const storageRef = await uploadPrivateObject(
      bucket,
      objectPath,
      bytes,
      file.type || 'application/octet-stream'
    );
    const signedUrl = await resolveSignedUrl(storageRef, 900, driverToken || undefined);
    await recordOperationalAudit(req, session, {
      action: 'STORAGE_UPLOADED',
      entityType: bucket === 'kyc-docs' ? 'firm_settings' : 'trip',
      entityId: bucket === 'kyc-docs' ? 'default' : tripId,
      details: {
        bucket,
        contentType: file.type,
        sizeKb: Math.round(file.size / 1024),
        captureMode,
      },
    });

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

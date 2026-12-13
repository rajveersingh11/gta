import { NextResponse } from 'next/server';
import { getServerSession } from '@/lib/auth/session';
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
      if (!session) {
        const bundle = await getTripBundle(tripId);
        if (!bundle || (driverToken && bundle.trip.driver_token !== driverToken)) {
          return NextResponse.json({ error: 'Unauthorized photo upload.' }, { status: 401 });
        }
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

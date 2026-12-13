import { NextResponse } from 'next/server';
import { getServerSession } from '@/lib/auth/session';
import { getTripBundle } from '@/lib/data/repository';
import { readSandboxStorageFile, StorageBucket } from '@/lib/supabase/storage';

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const bucket = searchParams.get('bucket') as StorageBucket | null;
  const objectPath = searchParams.get('path') || '';
  const driverToken = searchParams.get('token') || '';

  if ((bucket !== 'pod-photos' && bucket !== 'kyc-docs') || !objectPath) {
    return NextResponse.json({ error: 'Invalid file reference' }, { status: 400 });
  }

  const session = await getServerSession();
  if (!session) {
    if (bucket === 'pod-photos' && objectPath.startsWith('trips/')) {
      const tripId = objectPath.split('/')[1] || '';
      const bundle = await getTripBundle(tripId);
      if (!bundle || (driverToken && bundle.trip.driver_token !== driverToken)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
    } else {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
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

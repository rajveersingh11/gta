import { NextResponse } from 'next/server';
import { getServerSession } from '@/lib/auth/session';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { recordOperationalAudit } from '@/lib/audit/operations';
import {
  deleteMediaAsset,
  getMediaCapabilities,
  getMediaSlotStatuses,
  isFlowAssetId,
  isValidMp4Buffer,
  MAX_VIDEO_UPLOAD_BYTES,
  saveMediaAsset,
} from '@/lib/media/studioStorage';
import { SessionContext } from '@/types/freight';

async function requireAdminSession(): Promise<
  { session: SessionContext; error?: never } | { session?: never; error: NextResponse }
> {
  const session = await getServerSession();
  if (!session) {
    return {
      error: NextResponse.json({ error: 'Authentication required.' }, { status: 401 }),
    };
  }
  if (session.role !== 'admin') {
    return {
      error: NextResponse.json({ error: 'Admin access required.' }, { status: 403 }),
    };
  }
  return { session };
}

export async function GET() {
  const auth = await requireAdminSession();
  if (auth.error) return auth.error;

  const slots = await getMediaSlotStatuses();
  return NextResponse.json({
    slots,
    capabilities: getMediaCapabilities(),
  });
}

export async function POST(req: Request) {
  try {
    const auth = await requireAdminSession();
    if (auth.error) return auth.error;
    const { session } = auth;

    const limited = await enforceApiRateLimit(
      req,
      'admin-media-upload',
      session.uid,
      20,
      300
    );
    if (limited) return limited;

    const form = await req.formData();
    const assetIdRaw = String(form.get('assetId') || '');
    const file = form.get('file');

    if (!isFlowAssetId(assetIdRaw)) {
      return NextResponse.json({ error: 'Invalid assetId.' }, { status: 400 });
    }
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'MP4 file is required.' }, { status: 400 });
    }
    if (file.size === 0 || file.size > MAX_VIDEO_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: 'Video file must be non-empty and under 15 MB.' },
        { status: 400 }
      );
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    if (!isValidMp4Buffer(bytes)) {
      return NextResponse.json(
        { error: 'Invalid MP4 container (missing ISO ftyp header).' },
        { status: 400 }
      );
    }

    const saved = await saveMediaAsset(assetIdRaw, bytes);
    const slots = await getMediaSlotStatuses();
    const slot = slots.find((s) => s.asset.id === assetIdRaw) || null;

    await recordOperationalAudit(req, session, {
      action: 'MEDIA_UPLOAD',
      entityType: 'media_asset',
      entityId: assetIdRaw,
      details: {
        sizeBytes: bytes.length,
        localSaved: saved.localSaved,
        remoteSaved: saved.remoteSaved,
      },
    });

    return NextResponse.json({
      saved,
      slot,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Upload failed' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    const auth = await requireAdminSession();
    if (auth.error) return auth.error;
    const { session } = auth;

    const limited = await enforceApiRateLimit(
      req,
      'admin-media-delete',
      session.uid,
      20,
      300
    );
    if (limited) return limited;

    const { searchParams } = new URL(req.url);
    const assetIdRaw = searchParams.get('assetId') || '';
    if (!isFlowAssetId(assetIdRaw)) {
      return NextResponse.json({ error: 'Invalid assetId.' }, { status: 400 });
    }

    await deleteMediaAsset(assetIdRaw);
    const slots = await getMediaSlotStatuses();
    const slot = slots.find((s) => s.asset.id === assetIdRaw) || null;

    await recordOperationalAudit(req, session, {
      action: 'MEDIA_DELETE',
      entityType: 'media_asset',
      entityId: assetIdRaw,
    });

    return NextResponse.json({ ok: true, slot });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Delete failed' },
      { status: 500 }
    );
  }
}

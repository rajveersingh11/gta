import fs from 'node:fs';
import path from 'node:path';
import {
  FLOW_MEDIA_ASSETS,
  FlowAssetId,
  FlowMediaAsset,
  resolveMediaUrl,
} from '@/lib/constants/mediaAssets';
import {
  createSupabaseAdminClient,
  isSupabaseAdminConfigured,
} from '@/lib/supabase/server';

const PUBLIC_VIDEOS_DIR = path.join(process.cwd(), 'public', 'videos');
const PUBLIC_MEDIA_BUCKET = 'public-media';
export const MAX_VIDEO_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB cap

export interface MediaSlotStatus {
  asset: FlowMediaAsset;
  activeUrl: string;
  localExists: boolean;
  localSizeKb: number | null;
  localUpdatedAt: string | null;
  remoteExists: boolean;
}

export interface MediaCapabilities {
  supabaseConfigured: boolean;
  cdnBaseUrl: string | null;
  geminiConfigured: boolean;
}

export function isFlowAssetId(value: string): value is FlowAssetId {
  return value in FLOW_MEDIA_ASSETS;
}

export function isValidMp4Buffer(buffer: Buffer): boolean {
  if (buffer.length < 12) return false;
  return buffer.subarray(4, 8).toString('ascii') === 'ftyp';
}

export function getMediaCapabilities(): MediaCapabilities {
  return {
    supabaseConfigured: isSupabaseAdminConfigured(),
    cdnBaseUrl: process.env.NEXT_PUBLIC_MEDIA_BASE_URL?.trim() || null,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
  };
}

async function listSupabasePublicVideos(): Promise<Set<string>> {
  const found = new Set<string>();
  if (!isSupabaseAdminConfigured()) return found;
  try {
    const sb = createSupabaseAdminClient();
    const { data, error } = await sb.storage.from(PUBLIC_MEDIA_BUCKET).list('videos', {
      limit: 50,
    });
    if (!error && Array.isArray(data)) {
      for (const item of data) {
        if (item?.name) found.add(item.name);
      }
    }
  } catch {
    // Public bucket may not exist yet; keep status resilient
  }
  return found;
}

export async function getMediaSlotStatuses(): Promise<MediaSlotStatus[]> {
  const remoteFiles = await listSupabasePublicVideos();
  const assets = Object.values(FLOW_MEDIA_ASSETS);

  return assets.map((asset) => {
    const absPath = path.join(PUBLIC_VIDEOS_DIR, asset.filename);
    let localExists = false;
    let localSizeKb: number | null = null;
    let localUpdatedAt: string | null = null;

    if (fs.existsSync(absPath)) {
      const stat = fs.statSync(absPath);
      if (stat.isFile() && stat.size > 0) {
        localExists = true;
        localSizeKb = Math.max(1, Math.round(stat.size / 1024));
        localUpdatedAt = stat.mtime.toISOString();
      }
    }

    return {
      asset,
      activeUrl: resolveMediaUrl(asset.localSrc),
      localExists,
      localSizeKb,
      localUpdatedAt,
      remoteExists: remoteFiles.has(asset.filename),
    };
  });
}

export async function saveMediaAsset(
  assetId: FlowAssetId,
  buffer: Buffer
): Promise<{ localSaved: boolean; remoteSaved: boolean }> {
  const asset = FLOW_MEDIA_ASSETS[assetId];
  let localSaved = false;
  let remoteSaved = false;

  try {
    fs.mkdirSync(PUBLIC_VIDEOS_DIR, { recursive: true });
    fs.writeFileSync(path.join(PUBLIC_VIDEOS_DIR, asset.filename), buffer);
    localSaved = true;
  } catch {
    // Read-only filesystem (e.g. serverless production) — rely on Supabase public-media if configured
  }

  if (isSupabaseAdminConfigured()) {
    const sb = createSupabaseAdminClient();
    const { error } = await sb.storage
      .from(PUBLIC_MEDIA_BUCKET)
      .upload(`videos/${asset.filename}`, buffer, {
        contentType: 'video/mp4',
        cacheControl: '3600',
        upsert: true,
      });
    if (error) {
      if (!localSaved) {
        throw new Error(`Supabase public-media upload failed: ${error.message}`);
      }
    } else {
      remoteSaved = true;
    }
  }

  if (!localSaved && !remoteSaved) {
    throw new Error(
      'Unable to persist video locally or to Supabase public-media bucket.'
    );
  }

  return { localSaved, remoteSaved };
}

export async function deleteMediaAsset(assetId: FlowAssetId): Promise<void> {
  const asset = FLOW_MEDIA_ASSETS[assetId];
  const absPath = path.join(PUBLIC_VIDEOS_DIR, asset.filename);

  if (fs.existsSync(absPath)) {
    fs.unlinkSync(absPath);
  }

  if (isSupabaseAdminConfigured()) {
    try {
      const sb = createSupabaseAdminClient();
      await sb.storage.from(PUBLIC_MEDIA_BUCKET).remove([`videos/${asset.filename}`]);
    } catch {
      // Ignore if bucket/object does not exist
    }
  }
}

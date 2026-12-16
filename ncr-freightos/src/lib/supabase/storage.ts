import fs from 'fs';
import path from 'path';
import {
  createSupabaseAdminClient,
  isSupabaseAdminConfigured,
} from '@/lib/supabase/server';

export type StorageBucket =
  | 'pod-photos'
  | 'kyc-docs'
  | 'trip-cost-evidence'
  | 'halting-evidence';

const SANDBOX_STORAGE_ROOT = path.join(process.cwd(), '.data', 'storage');

export async function uploadPrivateObject(
  bucket: StorageBucket,
  objectPath: string,
  buffer: Buffer,
  contentType: string
): Promise<string> {
  const cleanPath = objectPath.replace(/^\/+/, '').replace(/\.\./g, '');

  if (isSupabaseAdminConfigured()) {
    const sb = createSupabaseAdminClient();
    const { error } = await sb.storage.from(bucket).upload(cleanPath, buffer, {
      contentType,
      upsert: true,
    });
    if (error) {
      throw new Error(`Supabase Storage upload failed: ${error.message}`);
    }
    return `${bucket}:${cleanPath}`;
  }

  const target = path.join(SANDBOX_STORAGE_ROOT, bucket, cleanPath);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, buffer);
  return `sandbox:${bucket}:${cleanPath}`;
}

export async function deletePrivateObject(
  bucket: StorageBucket,
  objectPath: string
): Promise<void> {
  const cleanPath = objectPath.replace(/^\/+/, '');
  if (cleanPath.split('/').some((part) => !part || part === '.' || part === '..')) {
    throw new Error('Invalid private object path.');
  }
  if (isSupabaseAdminConfigured()) {
    const { error } = await createSupabaseAdminClient().storage.from(bucket).remove([cleanPath]);
    if (error) throw new Error(`Supabase Storage delete failed: ${error.message}`);
    return;
  }
  const bucketDir = path.resolve(SANDBOX_STORAGE_ROOT, bucket);
  const target = path.resolve(bucketDir, cleanPath);
  if (!target.startsWith(bucketDir + path.sep)) {
    throw new Error('Invalid private object path.');
  }
  if (fs.existsSync(target)) fs.unlinkSync(target);
}

export async function resolveSignedUrl(
  storedRef: string | null | undefined,
  expiresInSec = 900,
  driverToken?: string
): Promise<string | null> {
  if (!storedRef) return null;

  if (storedRef.startsWith('sandbox:')) {
    const rest = storedRef.slice('sandbox:'.length);
    const colonIdx = rest.indexOf(':');
    if (colonIdx === -1) return null;
    const bucket = rest.slice(0, colonIdx);
    const objectPath = rest.slice(colonIdx + 1);
    const tokenParam = driverToken ? `&token=${encodeURIComponent(driverToken)}` : '';
    return `/api/storage/file?bucket=${encodeURIComponent(bucket)}&path=${encodeURIComponent(
      objectPath
    )}${tokenParam}`;
  }

  if (
    (
      storedRef.startsWith('pod-photos:') ||
      storedRef.startsWith('kyc-docs:') ||
      storedRef.startsWith('trip-cost-evidence:') ||
      storedRef.startsWith('halting-evidence:')
    ) &&
    isSupabaseAdminConfigured()
  ) {
    const colonIdx = storedRef.indexOf(':');
    const bucket = storedRef.slice(0, colonIdx) as StorageBucket;
    const objectPath = storedRef.slice(colonIdx + 1);
    const sb = createSupabaseAdminClient();
    const { data, error } = await sb.storage
      .from(bucket)
      .createSignedUrl(objectPath, expiresInSec);
    if (error || !data?.signedUrl) {
      return null;
    }
    return data.signedUrl;
  }

  return storedRef;
}

export function readSandboxStorageFile(
  bucket: StorageBucket,
  objectPath: string
): { buffer: Buffer; contentType: string } | null {
  const bucketDir = path.resolve(SANDBOX_STORAGE_ROOT, bucket);
  const resolved = path.resolve(bucketDir, objectPath);
  if (!resolved.startsWith(bucketDir + path.sep)) {
    return null;
  }
  if (!fs.existsSync(resolved)) return null;

  const ext = path.extname(resolved).toLowerCase();
  const contentType =
    ext === '.pdf'
      ? 'application/pdf'
      : ext === '.png'
        ? 'image/png'
        : ext === '.webp'
          ? 'image/webp'
          : 'image/jpeg';

  return {
    buffer: fs.readFileSync(resolved),
    contentType,
  };
}

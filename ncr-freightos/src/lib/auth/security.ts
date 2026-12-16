import crypto from 'crypto';
import { createSupabaseAdminClient, isSupabaseAdminConfigured } from '@/lib/supabase/server';
import { SessionContext } from '@/types/freight';

const DEV_SECRET = 'ncr-freightos-local-sandbox-only';
const localRateLimits = new Map<string, { startedAt: number; count: number }>();

function hashIdentifier(value: string): string {
  const secret = process.env.SESSION_SECRET?.trim();
  if (
    process.env.NODE_ENV === 'production' &&
    (!secret || secret === DEV_SECRET || secret.length < 32)
  ) {
    throw new Error('SESSION_SECRET must be configured in production.');
  }
  return crypto
    .createHmac('sha256', secret || DEV_SECRET)
    .update(value.trim().toLowerCase())
    .digest('hex');
}

export function safeEqualString(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function getRequestAddress(req: Request): string {
  return (
    req.headers.get('x-real-ip')?.trim() ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown'
  );
}

export async function consumeAuthRateLimit(
  req: Request,
  scope: string,
  identifier: string,
  limit: number,
  windowSeconds: number,
  includeAddress = true
): Promise<boolean> {
  const bucketKey = hashIdentifier(
    `${scope}\n${
      includeAddress || process.env.NODE_ENV !== 'production'
        ? getRequestAddress(req)
        : 'all'
    }\n${identifier}`
  );

  if (isSupabaseAdminConfigured()) {
    const { data, error } = await createSupabaseAdminClient().rpc(
      'consume_auth_rate_limit',
      {
        p_bucket_key: bucketKey,
        p_limit: limit,
        p_window_seconds: windowSeconds,
      }
    );
    if (error) throw new Error(`Unable to check request limit: ${error.message}`);
    return data === true;
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('Persistent rate-limit storage must be configured in production.');
  }

  const now = Date.now();
  const windowMs = windowSeconds * 1000;
  const current = localRateLimits.get(bucketKey);
  if (!current || now - current.startedAt >= windowMs) {
    localRateLimits.set(bucketKey, { startedAt: now, count: 1 });
    return true;
  }
  current.count += 1;
  if (localRateLimits.size > 2000) {
    for (const [key, value] of localRateLimits) {
      if (now - value.startedAt >= windowMs) localRateLimits.delete(key);
    }
  }
  return current.count <= limit;
}

export async function recordAuthEvent(
  req: Request,
  eventType: string,
  outcome: 'SUCCESS' | 'FAILURE' | 'THROTTLED',
  identifier: string,
  session?: SessionContext
): Promise<void> {
  const event = {
    event_type: eventType,
    outcome,
    actor_id: session?.uid || null,
    actor_role: session?.role || null,
    identifier_hash: hashIdentifier(identifier),
    address_hash: hashIdentifier(getRequestAddress(req)),
    user_agent: req.headers.get('user-agent')?.slice(0, 300) || null,
  };

  if (isSupabaseAdminConfigured()) {
    const { error } = await createSupabaseAdminClient()
      .from('auth_audit_events')
      .insert(event);
    if (error) throw new Error(`Unable to record authentication event: ${error.message}`);
    return;
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('Persistent authentication audit storage must be configured in production.');
  }
  console.info('auth_audit', event);
}

import { NextResponse } from 'next/server';
import {
  createSupabaseAdminClient,
  isSupabaseAdminConfigured,
} from '@/lib/supabase/server';
import { logEvent } from '@/lib/logging/logger';

export const dynamic = 'force-dynamic';

const DEV_SECRETS = new Set([
  'ncr-freightos-dev-session-secret-change-in-prod',
  'ncr-freightos-local-sandbox-only',
]);

function hasValidSessionSecret(): boolean {
  const secret = process.env.SESSION_SECRET?.trim() || '';
  if (process.env.NODE_ENV !== 'production') return true;
  return secret.length >= 32 && !DEV_SECRETS.has(secret);
}

async function pingSupabase(timeoutMs = 3000): Promise<boolean> {
  const sb = createSupabaseAdminClient();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const queryPromise = sb
      .from('firm_settings')
      .select('id', { count: 'exact', head: true })
      .then(({ error }) => !error);
    const timeoutPromise = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(false), timeoutMs);
    });
    return await Promise.race([queryPromise, timeoutPromise]);
  } catch {
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function GET(req: Request) {
  const requestId = req.headers.get('x-request-id') || null;
  const supabaseConfigured = isSupabaseAdminConfigured();
  const mode = supabaseConfigured ? 'SUPABASE' : 'SANDBOX';
  const sessionSecretValid = hasValidSessionSecret();
  const isProd = process.env.NODE_ENV === 'production';

  let dbReachable: boolean | null = null;
  if (supabaseConfigured) {
    dbReachable = await pingSupabase(3000);
  }

  const healthy =
    sessionSecretValid &&
    (!isProd || supabaseConfigured) &&
    (dbReachable === null || dbReachable);

  if (!healthy) {
    logEvent('warn', 'health_check_degraded', {
      requestId,
      fields: { mode, sessionSecretValid, dbReachable },
    });
  }

  return NextResponse.json(
    {
      ok: healthy,
      status: healthy ? 'healthy' : 'degraded',
      mode,
      uptimeSec: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    },
    {
      status: healthy ? 200 : 503,
      headers: {
        'Cache-Control': 'no-store',
        ...(requestId ? { 'x-request-id': requestId } : {}),
      },
    }
  );
}

import crypto from 'crypto';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { SessionContext, UserRole } from '@/types/freight';
import {
  createSupabaseAdminClient,
  isSupabaseAdminConfigured,
} from '@/lib/supabase/server';
import {
  findPortalUserById,
  isUserActiveFleetMember,
} from '@/lib/data/repository';

const SESSION_COOKIE_NAME = 'ncr_freightos_session';
const DEFAULT_DEV_SECRET = 'ncr-freightos-local-sandbox-only';
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

type SessionTokenPayload = {
  version: 2;
  sessionId: string;
  expiresAt: string;
  session: SessionContext;
};

const sessionRuntime = globalThis as typeof globalThis & {
  __ncrFreightosDevelopmentSessions?: Map<string, SessionTokenPayload>;
};
const developmentSessions =
  sessionRuntime.__ncrFreightosDevelopmentSessions ||
  (sessionRuntime.__ncrFreightosDevelopmentSessions = new Map<
    string,
    SessionTokenPayload
  >());

function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET?.trim();
  if (
    process.env.NODE_ENV === 'production' &&
    (!secret || secret === DEFAULT_DEV_SECRET || secret.length < 32)
  ) {
    throw new Error('SESSION_SECRET must be configured in production.');
  }
  return secret || DEFAULT_DEV_SECRET;
}

function signPayload(payload: string): string {
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');
}

function parseToken(token: string | undefined): SessionTokenPayload | null {
  if (!token || !token.includes('.')) return null;
  const [encodedPayload, signature] = token.split('.');
  if (!encodedPayload || !signature) return null;

  const expected = signPayload(encodedPayload);
  const signatureBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (
    signatureBuffer.length !== expectedBuffer.length ||
    !crypto.timingSafeEqual(signatureBuffer, expectedBuffer)
  ) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as SessionTokenPayload;
    if (
      payload.version !== 2 ||
      !payload.sessionId ||
      !payload.expiresAt ||
      !payload.session?.uid ||
      !['admin', 'client', 'partner', 'driver'].includes(payload.session.role)
    ) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

async function isPortalUserStillAuthorized(
  session: SessionContext
): Promise<boolean> {
  if (session.isDemo || session.role === 'driver') return true;
  const user = await findPortalUserById(session.uid);
  if (!user) return true;
  if (user.is_active === false) return false;
  if (user.role !== session.role) return false;
  if ((user.client_id || undefined) !== session.clientId) return false;
  if ((user.fleet_id || undefined) !== session.fleetId) return false;
  if ((user.owner_pan || undefined) !== session.ownerPan) return false;
  if ((user.owner_phone || undefined) !== session.ownerPhone) return false;
  if (session.role === 'partner' && session.fleetId) {
    const activeMember = await isUserActiveFleetMember(user.id, session.fleetId);
    if (!activeMember) return false;
  }
  return true;
}

async function isSessionActive(payload: SessionTokenPayload): Promise<boolean> {
  if (new Date(payload.expiresAt).getTime() <= Date.now()) return false;
  if (!isSupabaseAdminConfigured()) {
    if (process.env.NODE_ENV === 'production') return false;
    const stored = developmentSessions.get(payload.sessionId);
    if (
      !stored ||
      stored.session.uid !== payload.session.uid ||
      stored.session.role !== payload.session.role ||
      new Date(stored.expiresAt).getTime() <= Date.now()
    ) {
      return false;
    }
    return isPortalUserStillAuthorized(payload.session);
  }

  const [{ data, error }, stillAuthorized] = await Promise.all([
    createSupabaseAdminClient()
      .from('auth_sessions')
      .select('user_id, role, expires_at, revoked_at')
      .eq('id', payload.sessionId)
      .maybeSingle(),
    isPortalUserStillAuthorized(payload.session),
  ]);
  if (error) throw new Error(`Unable to validate session: ${error.message}`);
  if (
    !data ||
    data.user_id !== payload.session.uid ||
    data.role !== payload.session.role ||
    Boolean(data.revoked_at) ||
    new Date(data.expires_at).getTime() <= Date.now()
  ) {
    return false;
  }
  return stillAuthorized;
}

export async function createSessionToken(session: SessionContext): Promise<string> {
  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000).toISOString();
  const payload: SessionTokenPayload = {
    version: 2,
    sessionId,
    expiresAt,
    session,
  };

  if (isSupabaseAdminConfigured()) {
    const { error } = await createSupabaseAdminClient().from('auth_sessions').insert({
      id: sessionId,
      user_id: session.uid,
      role: session.role,
      expires_at: expiresAt,
    });
    if (error) throw new Error(`Unable to create session: ${error.message}`);
  } else if (process.env.NODE_ENV === 'production') {
    throw new Error('Persistent session storage must be configured in production.');
  } else {
    developmentSessions.set(sessionId, payload);
  }

  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url'
  );
  return `${encodedPayload}.${signPayload(encodedPayload)}`;
}

export const getServerSession = cache(async (): Promise<SessionContext | null> => {
  const cookieStore = await cookies();
  const payload = parseToken(cookieStore.get(SESSION_COOKIE_NAME)?.value);
  if (!payload || !(await isSessionActive(payload))) return null;
  return payload.session;
});

export async function revokeSessionToken(token: string | undefined): Promise<void> {
  const payload = parseToken(token);
  if (!payload) return;

  if (isSupabaseAdminConfigured()) {
    const { error } = await createSupabaseAdminClient()
      .from('auth_sessions')
      .update({ revoked_at: new Date().toISOString() })
      .eq('id', payload.sessionId)
      .is('revoked_at', null);
    if (error) throw new Error(`Unable to revoke session: ${error.message}`);
  } else {
    developmentSessions.delete(payload.sessionId);
  }
}

export async function revokeUserSessions(userId: string): Promise<void> {
  if (isSupabaseAdminConfigured()) {
    const { error } = await createSupabaseAdminClient()
      .from('auth_sessions')
      .update({ revoked_at: new Date().toISOString() })
      .eq('user_id', userId)
      .is('revoked_at', null);
    if (error) throw new Error(`Unable to revoke user sessions: ${error.message}`);
    return;
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('Persistent session storage must be configured in production.');
  }
  for (const [sessionId, payload] of developmentSessions) {
    if (payload.session.uid === userId) developmentSessions.delete(sessionId);
  }
}

export function setSessionCookie(response: NextResponse, token: string): void {
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

export async function verifyFirebaseIdToken(idToken: string): Promise<{
  uid: string;
  email?: string;
  phone_number?: string;
} | null> {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!apiKey) return null;

  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
      cache: 'no-store',
    }
  );
  if (!res.ok) return null;
  const json = (await res.json()) as {
    users?: Array<{ localId: string; email?: string; phoneNumber?: string }>;
  };
  const user = json.users?.[0];
  if (!user) return null;
  return {
    uid: user.localId,
    email: user.email,
    phone_number: user.phoneNumber,
  };
}

export function buildDemoSession(
  role: UserRole,
  overrides?: Partial<SessionContext>
): SessionContext {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Demo sessions cannot be created in production.');
  }
  const base: Record<UserRole, SessionContext> = {
    admin: {
      role: 'admin',
      uid: 'demo-admin-01',
      displayName: 'GTA Ops Admin',
      email: 'admin@ncrfreightos.in',
      isDemo: true,
    },
    client: {
      role: 'client',
      uid: 'demo-client-01',
      displayName: 'Rajesh Verma (Apex Auto)',
      email: 'client@apexauto.in',
      clientId: '11111111-1111-4111-8111-111111111101',
      isDemo: true,
    },
    partner: {
      role: 'partner',
      uid: 'demo-partner-01',
      displayName: 'Rakesh Sharma (Sharma Fleet)',
      email: 'partner@sharmafleet.in',
      phone: '+919811002233',
      fleetId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01',
      ownerPan: 'ABFPS4512K',
      ownerPhone: '+919811002233',
      isDemo: true,
    },
    driver: {
      role: 'driver',
      uid: 'demo-driver-01',
      displayName: 'Driver',
      phone: '+919958112233',
      isDemo: true,
    },
  };
  return { ...base[role], ...overrides };
}

export const SESSION_COOKIE = SESSION_COOKIE_NAME;

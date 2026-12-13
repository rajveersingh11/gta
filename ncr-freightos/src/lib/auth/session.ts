import crypto from 'crypto';
import { cookies } from 'next/headers';
import { SessionContext, UserRole } from '@/types/freight';

const SESSION_COOKIE_NAME = 'ncr_freightos_session';
const DEFAULT_DEV_SECRET = 'ncr-freightos-dev-session-secret-change-in-prod';

function getSessionSecret(): string {
  return process.env.SESSION_SECRET || DEFAULT_DEV_SECRET;
}

export function signSessionToken(session: SessionContext): string {
  const payload = Buffer.from(JSON.stringify(session), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined): SessionContext | null {
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expected = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as SessionContext;
  } catch {
    return null;
  }
}

export async function getServerSession(): Promise<SessionContext | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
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

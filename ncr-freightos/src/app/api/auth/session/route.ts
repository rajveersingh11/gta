import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import {
  buildDemoSession,
  clearSessionCookie,
  createSessionToken,
  getServerSession,
  SESSION_COOKIE,
  revokeSessionToken,
  setSessionCookie,
  verifyFirebaseIdToken,
} from '@/lib/auth/session';
import { isFirebaseConfigured } from '@/lib/firebase/auth';
import {
  findPortalUserByFirebase,
  listClients,
  listVehicles,
} from '@/lib/data/repository';
import { UserRole } from '@/types/freight';
import { consumeAuthRateLimit, recordAuthEvent } from '@/lib/auth/security';

export async function GET() {
  const session = await getServerSession();
  return NextResponse.json({
    session,
    firebaseConfigured: isFirebaseConfigured(),
  });
}

export async function POST(req: Request) {
  try {
    if (!(await consumeAuthRateLimit(req, 'session-ip', '*', 30, 900))) {
      await recordAuthEvent(req, 'SESSION_CREATE', 'THROTTLED', 'ip-limit');
      return NextResponse.json(
        { error: 'Too many authentication attempts. Try again later.' },
        { status: 429, headers: { 'Retry-After': '900' } }
      );
    }

    const body = (await req.json()) as {
      idToken?: string;
      demoRole?: UserRole;
      clientId?: string;
      ownerPan?: string;
      driverTripId?: string;
    };

    let session;
    if (body.idToken) {
      const verified = await verifyFirebaseIdToken(body.idToken);
      if (!verified) {
        await recordAuthEvent(req, 'SESSION_CREATE', 'FAILURE', 'firebase-token');
        return NextResponse.json(
          { error: 'Invalid Firebase ID token' },
          { status: 401 }
        );
      }

      const portalUser = await findPortalUserByFirebase(
        verified.uid,
        verified.email,
        verified.phone_number
      );

      if (portalUser) {
        if (portalUser.is_active === false) {
          await recordAuthEvent(
            req,
            'SESSION_CREATE',
            'FAILURE',
            verified.email || verified.phone_number || 'firebase-user'
          );
          return NextResponse.json(
            { error: 'This account has been deactivated. Contact Admin Dispatch.' },
            { status: 403 }
          );
        }
        session = {
          role: portalUser.role,
          uid: verified.uid,
          displayName: portalUser.display_name,
          email: portalUser.email,
          phone: portalUser.phone || verified.phone_number,
          clientId: portalUser.client_id || undefined,
          fleetId: portalUser.fleet_id || undefined,
          ownerPan: portalUser.owner_pan || undefined,
          ownerPhone: portalUser.owner_phone || undefined,
          isDemo: false,
        };
      } else {
        const [clients, vehicles] = await Promise.all([
          listClients(),
          listVehicles(),
        ]);
        const matchedClient = clients.find(
          (c) =>
            c.auth_uid === verified.uid ||
            (verified.email && c.accounts_email === verified.email)
        );
        const matchedVehicle = vehicles.find(
          (v) =>
            v.owner_auth_uid === verified.uid ||
            (verified.phone_number && v.owner_phone === verified.phone_number)
        );

        if (!matchedClient && !matchedVehicle) {
          await recordAuthEvent(
            req,
            'SESSION_CREATE',
            'FAILURE',
            verified.email || verified.phone_number || 'firebase-user'
          );
          return NextResponse.json(
            { error: 'This account is not linked to a client or partner portal.' },
            { status: 403 }
          );
        }
        const role: UserRole = matchedClient ? 'client' : 'partner';

        session = {
          role,
          uid: verified.uid,
          email: verified.email,
          phone: verified.phone_number,
          clientId: matchedClient?.id,
          fleetId: matchedVehicle?.fleet_id || undefined,
          ownerPan: matchedVehicle?.owner_pan,
          ownerPhone: matchedVehicle?.owner_phone,
          isDemo: false,
        };
      }
    } else if (body.demoRole) {
      if (process.env.NODE_ENV === 'production' || process.env.ENABLE_DEMO_AUTH !== 'true') {
        await recordAuthEvent(req, 'SESSION_CREATE', 'FAILURE', `demo:${body.demoRole}`);
        return NextResponse.json(
          { error: 'Demo role switching is disabled in this environment.' },
          { status: 403 }
        );
      }
      session = buildDemoSession(body.demoRole, {
        clientId: body.clientId,
        ownerPan: body.ownerPan,
        driverTripId: body.driverTripId,
      });
    } else {
      return NextResponse.json(
        { error: 'Provide idToken or demoRole' },
        { status: 400 }
      );
    }

    const token = await createSessionToken(session);
    await recordAuthEvent(
      req,
      'SESSION_CREATE',
      'SUCCESS',
      session.email || session.phone || 'firebase-user',
      session
    );
    const res = NextResponse.json({ session });
    setSessionCookie(res, token);
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Session error' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const session = await getServerSession();
  const cookieStore = await cookies();
  await revokeSessionToken(cookieStore.get(SESSION_COOKIE)?.value);
  await recordAuthEvent(
    req,
    'LOGOUT',
    'SUCCESS',
    session?.email || session?.phone || session?.uid || 'session-logout',
    session || undefined
  );
  const res = NextResponse.json({ ok: true });
  clearSessionCookie(res);
  return res;
}

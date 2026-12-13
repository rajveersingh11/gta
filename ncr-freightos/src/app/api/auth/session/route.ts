import { NextResponse } from 'next/server';
import {
  buildDemoSession,
  getServerSession,
  SESSION_COOKIE,
  signSessionToken,
  verifyFirebaseIdToken,
} from '@/lib/auth/session';
import { isFirebaseConfigured } from '@/lib/firebase/auth';
import {
  findPortalUserByFirebase,
  listClients,
  listVehicles,
} from '@/lib/data/repository';
import { UserRole } from '@/types/freight';

export async function GET() {
  const session = await getServerSession();
  return NextResponse.json({
    session,
    firebaseConfigured: isFirebaseConfigured(),
  });
}

export async function POST(req: Request) {
  try {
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
        session = {
          role: portalUser.role,
          uid: verified.uid,
          displayName: portalUser.display_name,
          email: portalUser.email,
          phone: portalUser.phone || verified.phone_number,
          clientId: portalUser.client_id || undefined,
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

        let role: UserRole = 'admin';
        if (matchedClient) role = 'client';
        else if (matchedVehicle) role = 'partner';

        session = {
          role,
          uid: verified.uid,
          email: verified.email,
          phone: verified.phone_number,
          clientId: matchedClient?.id,
          ownerPan: matchedVehicle?.owner_pan,
          ownerPhone: matchedVehicle?.owner_phone,
          isDemo: false,
        };
      }
    } else if (body.demoRole) {
      if (isFirebaseConfigured()) {
        return NextResponse.json(
          { error: 'Demo role switching is disabled when Firebase Auth is active.' },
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

    const token = signSessionToken(session);
    const res = NextResponse.json({ session });
    res.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Session error' },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(SESSION_COOKIE);
  return res;
}

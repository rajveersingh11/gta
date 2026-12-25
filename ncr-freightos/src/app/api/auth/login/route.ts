import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  createSessionToken,
  setSessionCookie,
  verifyFirebaseIdToken,
} from '@/lib/auth/session';
import { verifyPassword } from '@/lib/auth/password';
import { consumeAuthRateLimit, recordAuthEvent } from '@/lib/auth/security';
import {
  findPortalUserByEmail,
  findPortalUserByFirebase,
  findPortalUserByPhone,
  listClients,
  listVehicles,
} from '@/lib/data/repository';
import { isFirebaseConfigured } from '@/lib/firebase/auth';
import { SessionContext } from '@/types/freight';

const loginSchema = z.object({
  email: z.string().email().optional(),
  password: z.string().min(4).optional(),
  phone: z.string().min(10).optional(),
  sandboxOtp: z.string().optional(),
  idToken: z.string().optional(),
  portalRole: z.enum(['admin', 'client', 'partner']).optional(),
});

export async function POST(req: Request) {
  try {
    const raw = await req.json();
    const parsed = loginSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Enter a valid email and password.' },
        { status: 400 }
      );
    }

    const { email, password, phone, sandboxOtp, idToken, portalRole } = parsed.data;
    const loginIdentifier = email || phone || 'firebase-token';
    const [ipAllowed, identityAllowed] = await Promise.all([
      consumeAuthRateLimit(req, 'login-ip', '*', 30, 900),
      consumeAuthRateLimit(req, 'login-identity', loginIdentifier, 8, 900, false),
    ]);
    if (!ipAllowed) {
      await recordAuthEvent(req, 'LOGIN', 'THROTTLED', 'ip-limit');
      return NextResponse.json(
        { error: 'Too many login attempts. Try again later.' },
        { status: 429, headers: { 'Retry-After': '900' } }
      );
    }
    if (!identityAllowed) {
      await recordAuthEvent(req, 'LOGIN', 'THROTTLED', loginIdentifier);
      return NextResponse.json(
        { error: 'Too many login attempts for this account. Try again later.' },
        { status: 429, headers: { 'Retry-After': '900' } }
      );
    }

    let session: SessionContext | null = null;

    if (idToken) {
      const verified = await verifyFirebaseIdToken(idToken);
      if (!verified) {
        await recordAuthEvent(req, 'LOGIN', 'FAILURE', 'firebase-token');
        return NextResponse.json(
          { error: 'Invalid Firebase token.' },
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
            'LOGIN',
            'FAILURE',
            verified.email || verified.phone_number || 'firebase-user'
          );
          return NextResponse.json(
            { error: 'This account has been deactivated. Contact Admin Dispatch.' },
            { status: 403 }
          );
        }
        if (portalRole && portalUser.role !== portalRole) {
          await recordAuthEvent(
            req,
            'LOGIN',
            'FAILURE',
            verified.email || verified.phone_number || 'firebase-user'
          );
          return NextResponse.json(
            {
              error: `This account is registered as "${portalUser.role}". Switch to that portal tab to log in.`,
            },
            { status: 403 }
          );
        }
      session = {
          role: portalUser.role,
          uid: portalUser.id,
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
          await recordAuthEvent(req, 'LOGIN', 'FAILURE', verified.email || verified.phone_number || 'firebase-user');
          return NextResponse.json(
            { error: 'This account is not linked to a client or partner portal.' },
            { status: 403 }
          );
        }
        const resolvedRole = matchedClient ? 'client' : 'partner';

      session = {
          role: resolvedRole,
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
    } else if (email && password) {
      if (
        process.env.NODE_ENV === 'production' &&
        ['client@apexauto.in', 'partner@sharmafleet.in', 'admin@ncrfreightos.in'].includes(email.toLowerCase())
      ) {
        await recordAuthEvent(req, 'LOGIN', 'FAILURE', email);
        return NextResponse.json(
          { error: 'Demo accounts are disabled in production.' },
          { status: 403 }
        );
      }
      const user = await findPortalUserByEmail(email);
      if (!user || !user.password_hash || !verifyPassword(password, user.password_hash)) {
        await recordAuthEvent(req, 'LOGIN', 'FAILURE', email);
        return NextResponse.json(
          { error: 'Invalid email or password.' },
          { status: 401 }
        );
      }

      if (user.is_active === false) {
        await recordAuthEvent(req, 'LOGIN', 'FAILURE', email);
        return NextResponse.json(
          { error: 'This account has been deactivated. Contact Admin Dispatch.' },
          { status: 403 }
        );
      }
      if (portalRole && user.role !== portalRole) {
        await recordAuthEvent(req, 'LOGIN', 'FAILURE', email);
        return NextResponse.json(
          {
            error: `This account belongs to the "${user.role}" portal. Switch to the ${user.role} tab to sign in.`,
          },
          { status: 403 }
        );
      }

      session = {
        role: user.role,
        uid: user.id,
        displayName: user.display_name,
        email: user.email,
        phone: user.phone || undefined,
        clientId: user.client_id || undefined,
        fleetId: user.fleet_id || undefined,
        ownerPan: user.owner_pan || undefined,
        ownerPhone: user.owner_phone || undefined,
        isDemo: false,
      };
    } else if (phone && sandboxOtp) {
      if (process.env.NODE_ENV === 'production') {
        await recordAuthEvent(req, 'LOGIN', 'FAILURE', phone);
        return NextResponse.json(
          { error: 'Sandbox OTP authentication is disabled in production.' },
          { status: 403 }
        );
      }
      if (isFirebaseConfigured()) {
        await recordAuthEvent(req, 'LOGIN', 'FAILURE', phone);
        return NextResponse.json(
          { error: 'Use Firebase Phone OTP verification when Firebase Auth is active.' },
          { status: 403 }
        );
      }
      if (sandboxOtp.trim() !== '123456') {
        await recordAuthEvent(req, 'LOGIN', 'FAILURE', phone);
        return NextResponse.json(
          { error: 'Invalid Sandbox OTP. Use 123456.' },
          { status: 401 }
        );
      }
      const user = await findPortalUserByPhone(phone, portalRole);
      if (!user) {
        await recordAuthEvent(req, 'LOGIN', 'FAILURE', phone);
        return NextResponse.json(
          {
            error: `No ${portalRole || ''} account registered for this mobile number.`,
          },
          { status: 404 }
        );
      }
      if (user.is_active === false) {
        await recordAuthEvent(req, 'LOGIN', 'FAILURE', phone);
        return NextResponse.json(
          { error: 'This account has been deactivated. Contact Admin Dispatch.' },
          { status: 403 }
        );
      }
      session = {
        role: user.role,
        uid: user.id,
        displayName: user.display_name,
        email: user.email,
        phone: user.phone || phone,
        clientId: user.client_id || undefined,
        fleetId: user.fleet_id || undefined,
        ownerPan: user.owner_pan || undefined,
        ownerPhone: user.owner_phone || undefined,
        isDemo: true,
      };
    } else {
      return NextResponse.json(
        { error: 'Email and password (or Phone OTP) are required.' },
        { status: 400 }
      );
    }

    const [token] = await Promise.all([
      createSessionToken(session),
      recordAuthEvent(req, 'LOGIN', 'SUCCESS', loginIdentifier, session),
    ]);
    const res = NextResponse.json({ session });
    setSessionCookie(res, token);
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Login failed' },
      { status: 500 }
    );
  }
}

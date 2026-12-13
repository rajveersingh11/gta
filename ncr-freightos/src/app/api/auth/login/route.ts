import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  SESSION_COOKIE,
  signSessionToken,
  verifyFirebaseIdToken,
} from '@/lib/auth/session';
import { verifyPassword } from '@/lib/auth/password';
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
    let session: SessionContext | null = null;

    if (idToken) {
      const verified = await verifyFirebaseIdToken(idToken);
      if (!verified) {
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
        if (portalRole && portalUser.role !== portalRole) {
          return NextResponse.json(
            {
              error: `This account is registered as "${portalUser.role}". Switch to that portal tab to log in.`,
            },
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
        const resolvedRole = matchedClient
          ? 'client'
          : matchedVehicle
            ? 'partner'
            : portalRole || 'client';

        session = {
          role: resolvedRole,
          uid: verified.uid,
          email: verified.email,
          phone: verified.phone_number,
          clientId: matchedClient?.id,
          ownerPan: matchedVehicle?.owner_pan,
          ownerPhone: matchedVehicle?.owner_phone,
          isDemo: false,
        };
      }
    } else if (email && password) {
      const user = await findPortalUserByEmail(email);
      if (!user || !user.password_hash || !verifyPassword(password, user.password_hash)) {
        return NextResponse.json(
          { error: 'Invalid email or password.' },
          { status: 401 }
        );
      }

      if (portalRole && user.role !== portalRole) {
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
        ownerPan: user.owner_pan || undefined,
        ownerPhone: user.owner_phone || undefined,
        isDemo: false,
      };
    } else if (phone && sandboxOtp) {
      if (isFirebaseConfigured()) {
        return NextResponse.json(
          { error: 'Use Firebase Phone OTP verification when Firebase Auth is active.' },
          { status: 403 }
        );
      }
      if (sandboxOtp.trim() !== '123456') {
        return NextResponse.json(
          { error: 'Invalid Sandbox OTP. Use 123456.' },
          { status: 401 }
        );
      }
      const user = await findPortalUserByPhone(phone, portalRole);
      if (!user) {
        return NextResponse.json(
          {
            error: `No ${portalRole || ''} account registered for this mobile number.`,
          },
          { status: 404 }
        );
      }
      session = {
        role: user.role,
        uid: user.id,
        displayName: user.display_name,
        email: user.email,
        phone: user.phone || phone,
        clientId: user.client_id || undefined,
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
      { error: err instanceof Error ? err.message : 'Login failed' },
      { status: 500 }
    );
  }
}

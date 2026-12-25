import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  createSessionToken,
  setSessionCookie,
  verifyFirebaseIdToken,
} from '@/lib/auth/session';
import { hashPassword } from '@/lib/auth/password';
import {
  consumeAuthRateLimit,
  recordAuthEvent,
  safeEqualString,
} from '@/lib/auth/security';
import {
  addFleetMember,
  createClientRecord,
  createFleetRecord,
  createPortalUser,
  createVehicleRecord,
  findClientByGstin,
  findFleetByOwnerPan,
  findPortalUserByEmail,
  findVehicleByNumber,
  rollbackSignupEntities,
} from '@/lib/data/repository';
import { SessionContext } from '@/types/freight';

const baseSchema = z.object({
  role: z.enum(['admin', 'client', 'partner']),
  displayName: z.string().min(2),
  email: z.string().email(),
  phone: z.string().min(10).optional(),
  password: z.string().min(6).optional(),
  idToken: z.string().optional(),
  // Client fields
  companyName: z.string().optional(),
  gstin: z.string().optional(),
  industrialHub: z.string().optional(),
  billingAddress: z.string().optional(),
  dispatchWhatsapp: z.string().optional(),
  // Partner (Truck Owner) fields
  ownerPan: z.string().optional(),
  vehicleNumber: z.string().optional(),
  vehicleType: z
    .enum(['14ft Closed', '17ft Closed', '20ft Closed', '32ft SXL', '32ft MXL'])
    .optional(),
  bankAccountNo: z.string().optional(),
  bankIfsc: z.string().optional(),
  // Admin invite code
  inviteCode: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    if (!(await consumeAuthRateLimit(req, 'signup-ip', '*', 6, 3600))) {
      await recordAuthEvent(req, 'SIGNUP', 'THROTTLED', 'ip-limit');
      return NextResponse.json(
        { error: 'Too many signup attempts. Try again later.' },
        { status: 429, headers: { 'Retry-After': '3600' } }
      );
    }

    const raw = await req.json();
    const parsed = baseSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid signup fields' },
        { status: 400 }
      );
    }

    const d = parsed.data;
    if (
      !(await consumeAuthRateLimit(
        req,
        'signup-identity',
        d.email,
        4,
        3600,
        false
      ))
    ) {
      await recordAuthEvent(req, 'SIGNUP', 'THROTTLED', d.email);
      return NextResponse.json(
        { error: 'Too many signup attempts for this account. Try again later.' },
        { status: 429, headers: { 'Retry-After': '3600' } }
      );
    }

    const existing = await findPortalUserByEmail(d.email);
    if (existing) {
      return NextResponse.json(
        { error: 'An account with this email already exists. Please log in.' },
        { status: 409 }
      );
    }

    let firebaseUid: string | null = null;
    if (d.idToken) {
      const verified = await verifyFirebaseIdToken(d.idToken);
      if (!verified) {
        return NextResponse.json(
          { error: 'Invalid Firebase signup token.' },
          { status: 401 }
        );
      }
      firebaseUid = verified.uid;
    } else if (!d.password || d.password.length < 6) {
      return NextResponse.json(
        { error: 'Password must be at least 6 characters.' },
        { status: 400 }
      );
    }

    const createdIds: {
      clientId?: string;
      fleetId?: string;
      vehicleId?: string;
      userId?: string;
    } = {};

    try {
      const passwordHash = d.password ? hashPassword(d.password) : null;

      if (d.role === 'admin') {
      if (!(await consumeAuthRateLimit(req, 'admin-invite', d.email, 5, 3600))) {
        await recordAuthEvent(req, 'ADMIN_INVITE', 'THROTTLED', d.email);
        return NextResponse.json(
          { error: 'Too many admin invite attempts. Try again later.' },
          { status: 429, headers: { 'Retry-After': '3600' } }
        );
      }
      const expectedCode = process.env.ADMIN_INVITE_CODE?.trim();
      if (!expectedCode) {
        await recordAuthEvent(req, 'ADMIN_INVITE', 'FAILURE', d.email);
        return NextResponse.json(
          { error: 'Admin signup is not configured.' },
          { status: 503 }
        );
      }
      if (!safeEqualString((d.inviteCode || '').trim(), expectedCode)) {
        await recordAuthEvent(req, 'ADMIN_INVITE', 'FAILURE', d.email);
        return NextResponse.json(
          { error: 'Invalid Admin Invite Code.' },
          { status: 403 }
        );
      }
      const user = await createPortalUser({
        email: d.email,
        phone: d.phone || null,
        password_hash: passwordHash,
        firebase_uid: firebaseUid,
        role: 'admin',
        display_name: d.displayName,
      });
      const session: SessionContext = {
        role: 'admin',
        uid: user.id,
        displayName: user.display_name,
        email: user.email,
        phone: user.phone || undefined,
        isDemo: false,
      };
      const token = await createSessionToken(session);
      await recordAuthEvent(req, 'SIGNUP', 'SUCCESS', d.email, session);
      const res = NextResponse.json({ session }, { status: 201 });
      setSessionCookie(res, token);
      return res;
    }

    if (d.role === 'client') {
      const gstin = (d.gstin || '').trim().toUpperCase();
      if (gstin.length !== 15) {
        return NextResponse.json(
          { error: 'Valid 15-character Factory GSTIN is required.' },
          { status: 400 }
        );
      }
      if (!d.companyName || !d.billingAddress) {
        return NextResponse.json(
          { error: 'Company Legal Name and Billing Address are required.' },
          { status: 400 }
        );
      }

      const existingClient = await findClientByGstin(gstin);
      if (existingClient) {
        await recordAuthEvent(req, 'SIGNUP', 'FAILURE', d.email);
        return NextResponse.json(
          {
            error:
              'A factory client account is already registered for this GSTIN. Ask your company admin or Dispatch Desk for access.',
          },
          { status: 409 }
        );
      }

      const client = await createClientRecord({
        auth_uid: firebaseUid,
        company_name: d.companyName,
        gstin,
        state_code: gstin.slice(0, 2),
        industrial_hub: d.industrialHub || 'Noida / Delhi NCR',
        billing_address: d.billingAddress,
        dispatch_contact: d.displayName,
        dispatch_whatsapp: d.dispatchWhatsapp || d.phone || '+919999999999',
        accounts_email: d.email,
        virtual_account_no: `NCRVA${gstin.slice(2, 7)}`,
        payment_terms: '80% Advance / 20% POD',
        credit_days: 7,
        is_rcm_applicable: true,
      });
      createdIds.clientId = client.id;

      const user = await createPortalUser({
        email: d.email,
        phone: d.dispatchWhatsapp || d.phone || null,
        password_hash: passwordHash,
        firebase_uid: firebaseUid,
        role: 'client',
        display_name: d.displayName,
        client_id: client.id,
      });
      createdIds.userId = user.id;

      const session: SessionContext = {
        role: 'client',
        uid: user.id,
        displayName: user.display_name,
        email: user.email,
        phone: user.phone || undefined,
        clientId: client.id,
        isDemo: false,
      };
      const token = await createSessionToken(session);
      await recordAuthEvent(req, 'SIGNUP', 'SUCCESS', d.email, session);
      const res = NextResponse.json({ session, client }, { status: 201 });
      setSessionCookie(res, token);
      return res;
    }

    // Truck Owner / Partner Signup
    const ownerPan = (d.ownerPan || '').trim().toUpperCase();
    const bankIfsc = (d.bankIfsc || '').trim().toUpperCase();
    const vehicleNumber = (d.vehicleNumber || '').trim().toUpperCase().replace(/\s+/g, '');
    if (ownerPan.length !== 10 || !vehicleNumber || !d.bankAccountNo || bankIfsc.length !== 11) {
      return NextResponse.json(
        {
          error:
            'Provide Vehicle Number, 10-char Owner PAN, Bank Account No., and 11-char IFSC.',
        },
        { status: 400 }
      );
    }

    const ownerPhone = d.phone || '+919999999999';
    const existingFleet = await findFleetByOwnerPan(ownerPan);
    if (existingFleet) {
      await recordAuthEvent(req, 'SIGNUP', 'FAILURE', d.email);
      return NextResponse.json(
        {
          error:
            'A fleet account is already registered for this PAN. Ask your fleet owner or Admin Dispatch to grant access.',
        },
        { status: 409 }
      );
    }

    const existingVehicle = await findVehicleByNumber(vehicleNumber);
    if (existingVehicle) {
      await recordAuthEvent(req, 'SIGNUP', 'FAILURE', d.email);
      return NextResponse.json(
        {
          error:
            'This vehicle registration number is already linked to an existing fleet.',
        },
        { status: 409 }
      );
    }

    const fleet = await createFleetRecord({
      name: `${d.displayName} Fleet`,
      owner_pan: ownerPan,
      owner_phone: ownerPhone,
    });
    createdIds.fleetId = fleet.id;

    const vehicle = await createVehicleRecord({
      fleet_id: fleet.id,
      owner_auth_uid: firebaseUid,
      vehicle_number: vehicleNumber,
      vehicle_type: d.vehicleType || '20ft Closed',
      owner_name: d.displayName,
      owner_pan: ownerPan,
      owner_phone: ownerPhone,
      bank_account_no: d.bankAccountNo,
      bank_ifsc: bankIfsc,
      tds_declaration_signed: false,
      rc_verified_mparivahan: false,
      bs6_ncr_compliant: true,
      is_blacklisted: false,
    });
    createdIds.vehicleId = vehicle.id;

    const user = await createPortalUser({
      email: d.email,
      phone: ownerPhone,
      password_hash: passwordHash,
      firebase_uid: firebaseUid,
      role: 'partner',
      display_name: d.displayName,
      fleet_id: fleet.id,
      owner_pan: ownerPan,
      owner_phone: ownerPhone,
    });
    createdIds.userId = user.id;

    await addFleetMember({
      fleet_id: fleet.id,
      user_id: user.id,
      member_role: 'OWNER',
    });

    const session: SessionContext = {
      role: 'partner',
      uid: user.id,
      displayName: user.display_name,
      email: user.email,
      phone: ownerPhone,
      fleetId: fleet.id,
      ownerPan,
      ownerPhone,
      isDemo: false,
    };

    const token = await createSessionToken(session);
    await recordAuthEvent(req, 'SIGNUP', 'SUCCESS', d.email, session);
    const res = NextResponse.json({ session, vehicle }, { status: 201 });
    setSessionCookie(res, token);
    return res;
    } catch (innerErr) {
      await rollbackSignupEntities(createdIds).catch(() => {});
      throw innerErr;
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Signup failed' },
      { status: 500 }
    );
  }
}

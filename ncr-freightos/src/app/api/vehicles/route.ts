import { NextResponse } from 'next/server';
import { z } from 'zod';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { getServerSession } from '@/lib/auth/session';
import { hasPartnerIdentity } from '@/lib/auth/authorization';
import { recordOperationalAudit } from '@/lib/audit/operations';
import {
  createVehicleRecord,
  listVehicles,
  updateVehicleCompliance,
} from '@/lib/data/repository';

const vehicleSchema = z.object({
  vehicle_number: z.string().min(6).max(20),
  vehicle_type: z.enum([
    '14ft Closed',
    '17ft Closed',
    '20ft Closed',
    '32ft SXL',
    '32ft MXL',
  ]),
  owner_name: z.string().min(2),
  owner_pan: z.string().length(10),
  owner_phone: z.string().min(10),
  bank_account_no: z.string().min(6),
  bank_ifsc: z.string().length(11),
  tds_declaration_signed: z.boolean().default(false),
  rc_verified_mparivahan: z.boolean().default(false),
  bs6_ncr_compliant: z.boolean().default(true),
  emission_class: z
    .enum([
      'DIESEL_BS6',
      'CNG',
      'LNG',
      'ELECTRIC',
      'DIESEL_BS4_OR_OLDER',
    ])
    .optional(),
  puc_expiry: z.string().optional().nullable(),
  insurance_expiry: z.string().optional().nullable(),
  fitness_expiry: z.string().optional().nullable(),
});

export async function GET() {
  try {
    const session = await getServerSession();
    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    if (session.role === 'driver') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    if (session.role === 'partner') {
      if (!hasPartnerIdentity(session)) {
        return NextResponse.json({ error: 'Partner account is not linked to a fleet.' }, { status: 403 });
      }
      const vehicles = await listVehicles({
        fleetId: session.fleetId,
        ownerPan: session.ownerPan,
        ownerPhone: session.ownerPhone || session.phone,
      });
      return NextResponse.json({ vehicles });
    }
    if (session.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const vehicles = await listVehicles();
    return NextResponse.json({ vehicles });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to list vehicles' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession();
    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    if (session.role !== 'admin' && session.role !== 'partner') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }
    const limited = await enforceApiRateLimit(req, 'vehicles-create', session.uid, 30, 900);
    if (limited) return limited;
    if (session.role === 'partner' && !session.fleetId && !session.ownerPan) {
      return NextResponse.json({ error: 'Partner account is not linked to a fleet.' }, { status: 403 });
    }
    const raw = await req.json();
    const parsed = vehicleSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid vehicle payload' },
        { status: 400 }
      );
    }

    const ownerPan = parsed.data.owner_pan.toUpperCase();
    if (session.role === 'partner' && session.ownerPan && ownerPan !== session.ownerPan) {
      return NextResponse.json({ error: 'Cannot register a vehicle for another fleet.' }, { status: 403 });
    }
    const created = await createVehicleRecord({
      ...parsed.data,
      fleet_id: session.role === 'partner' ? session.fleetId || null : null,
      vehicle_number: parsed.data.vehicle_number.toUpperCase().replace(/\s+/g, ''),
      owner_pan: ownerPan,
      owner_phone:
        session.role === 'partner'
          ? session.ownerPhone || session.phone || parsed.data.owner_phone
          : parsed.data.owner_phone,
      bank_ifsc: parsed.data.bank_ifsc.toUpperCase(),
      bs6_ncr_compliant: parsed.data.emission_class
        ? parsed.data.emission_class !== 'DIESEL_BS4_OR_OLDER'
        : parsed.data.bs6_ncr_compliant,
      emission_class:
        parsed.data.emission_class ||
        (parsed.data.bs6_ncr_compliant ? 'DIESEL_BS6' : 'DIESEL_BS4_OR_OLDER'),
      puc_expiry: parsed.data.puc_expiry || null,
      is_blacklisted: false,
    });
    await recordOperationalAudit(req, session, {
      action: 'VEHICLE_CREATED',
      entityType: 'vehicle',
      entityId: created.id,
      details: { vehicleType: created.vehicle_type },
    });
    return NextResponse.json({ vehicle: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create vehicle' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const session = await getServerSession();
    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    if (session.role !== 'admin') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }
    const limited = await enforceApiRateLimit(req, 'vehicles-patch', session.uid, 60, 900);
    if (limited) return limited;
    const body = (await req.json()) as {
      id: string;
      tds_declaration_signed?: boolean;
      rc_verified_mparivahan?: boolean;
      bs6_ncr_compliant?: boolean;
      emission_class?: 'DIESEL_BS6' | 'CNG' | 'LNG' | 'ELECTRIC' | 'DIESEL_BS4_OR_OLDER';
      puc_expiry?: string | null;
      is_blacklisted?: boolean;
    };
    if (!body.id) {
      return NextResponse.json({ error: 'Vehicle id required' }, { status: 400 });
    }
    const allowedEmissions = [
      'DIESEL_BS6',
      'CNG',
      'LNG',
      'ELECTRIC',
      'DIESEL_BS4_OR_OLDER',
    ] as const;
    if (
      body.emission_class !== undefined &&
      !allowedEmissions.includes(body.emission_class)
    ) {
      return NextResponse.json({ error: 'Invalid emission class' }, { status: 400 });
    }
    const derivedBs6 =
      body.emission_class !== undefined
        ? body.emission_class !== 'DIESEL_BS4_OR_OLDER'
        : body.bs6_ncr_compliant;
    const updated = await updateVehicleCompliance(body.id, {
      tds_declaration_signed: body.tds_declaration_signed,
      rc_verified_mparivahan: body.rc_verified_mparivahan,
      bs6_ncr_compliant: derivedBs6,
      emission_class: body.emission_class,
      puc_expiry: body.puc_expiry,
      is_blacklisted: body.is_blacklisted,
    });
    await recordOperationalAudit(req, session, {
      action: 'VEHICLE_COMPLIANCE_UPDATED',
      entityType: 'vehicle',
      entityId: updated.id,
      details: {
        tdsDeclarationSigned: body.tds_declaration_signed ?? null,
        rcVerified: body.rc_verified_mparivahan ?? null,
        compliant: body.bs6_ncr_compliant ?? null,
        blacklisted: body.is_blacklisted ?? null,
      },
    });
    return NextResponse.json({ vehicle: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update vehicle' },
      { status: 500 }
    );
  }
}

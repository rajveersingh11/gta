import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerSession } from '@/lib/auth/session';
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
    const vehicles = await listVehicles();
    if (session.role === 'partner') {
      return NextResponse.json({
        vehicles: vehicles.filter(
          (v) =>
            (session.ownerPan && v.owner_pan === session.ownerPan) ||
            (session.ownerPhone && v.owner_phone === session.ownerPhone)
        ),
      });
    }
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
    const raw = await req.json();
    const parsed = vehicleSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid vehicle payload' },
        { status: 400 }
      );
    }

    const created = await createVehicleRecord({
      ...parsed.data,
      vehicle_number: parsed.data.vehicle_number.toUpperCase().replace(/\s+/g, ''),
      owner_pan: parsed.data.owner_pan.toUpperCase(),
      bank_ifsc: parsed.data.bank_ifsc.toUpperCase(),
      is_blacklisted: false,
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
    const body = (await req.json()) as {
      id: string;
      tds_declaration_signed?: boolean;
      rc_verified_mparivahan?: boolean;
      bs6_ncr_compliant?: boolean;
      is_blacklisted?: boolean;
    };
    if (!body.id) {
      return NextResponse.json({ error: 'Vehicle id required' }, { status: 400 });
    }
    const updated = await updateVehicleCompliance(body.id, {
      tds_declaration_signed: body.tds_declaration_signed,
      rc_verified_mparivahan: body.rc_verified_mparivahan,
      bs6_ncr_compliant: body.bs6_ncr_compliant,
      is_blacklisted: body.is_blacklisted,
    });
    return NextResponse.json({ vehicle: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update vehicle' },
      { status: 500 }
    );
  }
}

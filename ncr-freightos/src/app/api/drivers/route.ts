import { NextResponse } from 'next/server';
import { z } from 'zod';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { getServerSession } from '@/lib/auth/session';
import { recordOperationalAudit } from '@/lib/audit/operations';
import {
  createDriverRecord,
  listDrivers,
  listVehicles,
} from '@/lib/data/repository';

const driverSchema = z.object({
  driver_name: z.string().min(2),
  driver_phone: z.string().min(10),
  driver_dl_no: z.string().min(8).max(30),
  dl_verified_sarathi: z.boolean().default(true),
  aadhaar_last4: z.string().length(4).optional().or(z.literal('')),
  assigned_vehicle_id: z.string().optional().nullable(),
  owner_pan: z.string().length(10).optional(),
});

export async function GET() {
  try {
    const session = await getServerSession();
    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    if (session.role !== 'admin' && session.role !== 'partner') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    if (session.role === 'partner' && !session.fleetId && !session.ownerPan) {
      return NextResponse.json({ error: 'Partner account is not linked to a fleet.' }, { status: 403 });
    }
    const drivers = await listDrivers(
      session.role === 'partner'
        ? { fleetId: session.fleetId, ownerPan: session.ownerPan }
        : undefined
    );
    return NextResponse.json({ drivers });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to list drivers' },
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
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const limited = await enforceApiRateLimit(req, 'drivers-create', session.uid, 30, 900);
    if (limited) return limited;
    if (session.role === 'partner' && !session.fleetId && !session.ownerPan) {
      return NextResponse.json({ error: 'Partner account is not linked to a fleet.' }, { status: 403 });
    }

    const raw = await req.json();
    const parsed = driverSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid driver fields' },
        { status: 400 }
      );
    }

    const ownerPan =
      session.role === 'partner' ? session.ownerPan : parsed.data.owner_pan;
    if (!ownerPan) {
      return NextResponse.json(
        { error: 'Owner PAN is required to register a driver.' },
        { status: 400 }
      );
    }

    const fleetVehicles =
      session.role === 'partner'
        ? await listVehicles({
            fleetId: session.fleetId,
            ownerPan: session.ownerPan,
            ownerPhone: session.ownerPhone || session.phone,
          })
        : await listVehicles({ ownerPan });
    if (
      parsed.data.assigned_vehicle_id &&
      !fleetVehicles.some((vehicle) => vehicle.id === parsed.data.assigned_vehicle_id)
    ) {
      return NextResponse.json(
        { error: 'Assigned vehicle does not belong to this fleet.' },
        { status: 403 }
      );
    }

    const ownerPhone =
      session.role === 'partner'
        ? session.ownerPhone || session.phone || null
        : fleetVehicles.find((vehicle) => vehicle.owner_pan === ownerPan)?.owner_phone || null;
    const created = await createDriverRecord({
      fleet_id: session.role === 'partner' ? session.fleetId || null : fleetVehicles[0]?.fleet_id || null,
      owner_pan: ownerPan.toUpperCase(),
      owner_phone: ownerPhone,
      driver_name: parsed.data.driver_name.trim(),
      driver_phone: parsed.data.driver_phone.trim(),
      driver_dl_no: parsed.data.driver_dl_no.trim().toUpperCase(),
      dl_verified_sarathi: parsed.data.dl_verified_sarathi,
      aadhaar_last4: parsed.data.aadhaar_last4 || null,
      assigned_vehicle_id: parsed.data.assigned_vehicle_id || null,
    });

    await recordOperationalAudit(req, session, {
      action: 'DRIVER_CREATED',
      entityType: 'driver',
      entityId: created.id,
      details: {
        vehicleAssigned: Boolean(created.assigned_vehicle_id),
        dlVerified: created.dl_verified_sarathi,
      },
    });
    return NextResponse.json({ driver: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to add driver' },
      { status: 500 }
    );
  }
}

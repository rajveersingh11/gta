import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerSession } from '@/lib/auth/session';
import { createDriverRecord, listDrivers } from '@/lib/data/repository';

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
    const drivers = await listDrivers(
      session.role === 'partner' ? session.ownerPan : undefined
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

    const raw = await req.json();
    const parsed = driverSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid driver fields' },
        { status: 400 }
      );
    }

    const ownerPan =
      session.role === 'partner'
        ? session.ownerPan || parsed.data.owner_pan
        : parsed.data.owner_pan;
    if (!ownerPan) {
      return NextResponse.json(
        { error: 'Owner PAN is required to register a driver.' },
        { status: 400 }
      );
    }

    const created = await createDriverRecord({
      owner_pan: ownerPan.toUpperCase(),
      owner_phone: session.ownerPhone || session.phone || null,
      driver_name: parsed.data.driver_name.trim(),
      driver_phone: parsed.data.driver_phone.trim(),
      driver_dl_no: parsed.data.driver_dl_no.trim().toUpperCase(),
      dl_verified_sarathi: parsed.data.dl_verified_sarathi,
      aadhaar_last4: parsed.data.aadhaar_last4 || null,
      assigned_vehicle_id: parsed.data.assigned_vehicle_id || null,
    });

    return NextResponse.json({ driver: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to add driver' },
      { status: 500 }
    );
  }
}

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { recordOperationalAudit } from '@/lib/audit/operations';
import { getServerSession } from '@/lib/auth/session';
import { createClientLocation, listClientLocations } from '@/lib/data/repository';

const PHONE_REGEX = /^\+?\d[\d\s-]{8,18}$/;

const createLocationSchema = z.object({
  name: z.string().trim().min(2).max(100),
  address: z.string().trim().min(5).max(500),
  city: z.string().trim().min(2).max(100),
  contactName: z.string().trim().max(100).optional(),
  contactPhone: z
    .string()
    .trim()
    .refine((v) => !v || PHONE_REGEX.test(v), 'Enter a valid phone number.')
    .optional(),
  isDefault: z.boolean().optional(),
});

function getStatus(error: unknown): number {
  if (
    error &&
    typeof error === 'object' &&
    'status' in error &&
    typeof (error as { status: unknown }).status === 'number'
  ) {
    return (error as { status: number }).status;
  }
  return 500;
}

export async function GET(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  if (session.role !== 'client' || !session.clientId) {
    return NextResponse.json({ error: 'Client access required.' }, { status: 403 });
  }
  try {
    const { searchParams } = new URL(req.url);
    const includeArchived = searchParams.get('includeArchived') === 'true';
    const locations = await listClientLocations(session.clientId, { includeArchived });
    return NextResponse.json(
      { locations },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to load locations.' },
      { status: 503 }
    );
  }
}

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  if (session.role !== 'client' || !session.clientId) {
    return NextResponse.json({ error: 'Client access required.' }, { status: 403 });
  }
  const limited = await enforceApiRateLimit(req, 'client-locations', session.uid, 20, 900);
  if (limited) return limited;
  try {
    const parsed = createLocationSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid location.' },
        { status: 400 }
      );
    }
    const location = await createClientLocation({
      client_id: session.clientId,
      name: parsed.data.name,
      address: parsed.data.address,
      city: parsed.data.city,
      contact_name: parsed.data.contactName || null,
      contact_phone: parsed.data.contactPhone || null,
      is_default: Boolean(parsed.data.isDefault),
      is_archived: false,
    });
    await recordOperationalAudit(req, session, {
      action: 'CLIENT_LOCATION_CREATED',
      entityType: 'client',
      entityId: session.clientId,
      details: { locationId: location.id, isDefault: Boolean(location.is_default) },
    });
    return NextResponse.json({ location }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to create location.' },
      { status: getStatus(error) }
    );
  }
}

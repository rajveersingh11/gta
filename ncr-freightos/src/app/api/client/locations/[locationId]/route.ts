import { NextResponse } from 'next/server';
import { z } from 'zod';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { recordOperationalAudit } from '@/lib/audit/operations';
import { getServerSession } from '@/lib/auth/session';
import {
  deleteOrArchiveClientLocation,
  updateClientLocation,
} from '@/lib/data/repository';

const PHONE_REGEX = /^\+?\d[\d\s-]{8,18}$/;

const updateLocationSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  address: z.string().trim().min(5).max(500).optional(),
  city: z.string().trim().min(2).max(100).optional(),
  contactName: z.string().trim().max(100).optional().nullable(),
  contactPhone: z
    .string()
    .trim()
    .refine((v) => !v || PHONE_REGEX.test(v), 'Enter a valid phone number.')
    .optional()
    .nullable(),
  isDefault: z.boolean().optional(),
  isArchived: z.boolean().optional(),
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

export async function PATCH(
  req: Request,
  context: { params: Promise<{ locationId: string }> }
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  if (session.role !== 'client' || !session.clientId) {
    return NextResponse.json({ error: 'Client access required.' }, { status: 403 });
  }
  const limited = await enforceApiRateLimit(
    req,
    'client-locations-write',
    session.uid,
    30,
    900
  );
  if (limited) return limited;

  try {
    const { locationId } = await context.params;
    const parsed = updateLocationSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid location update.' },
        { status: 400 }
      );
    }

    const patch: {
      name?: string;
      address?: string;
      city?: string;
      contact_name?: string | null;
      contact_phone?: string | null;
      is_default?: boolean;
      is_archived?: boolean;
    } = {};
    if (parsed.data.name !== undefined) patch.name = parsed.data.name;
    if (parsed.data.address !== undefined) patch.address = parsed.data.address;
    if (parsed.data.city !== undefined) patch.city = parsed.data.city;
    if (parsed.data.contactName !== undefined)
      patch.contact_name = parsed.data.contactName || null;
    if (parsed.data.contactPhone !== undefined)
      patch.contact_phone = parsed.data.contactPhone || null;
    if (parsed.data.isDefault !== undefined) patch.is_default = parsed.data.isDefault;
    if (parsed.data.isArchived !== undefined) patch.is_archived = parsed.data.isArchived;

    if (Object.keys(patch).length === 0) {
      return NextResponse.json({ error: 'No fields provided to update.' }, { status: 400 });
    }

    const updated = await updateClientLocation(locationId, session.clientId, patch);
    if (!updated) {
      return NextResponse.json({ error: 'Pickup location not found.' }, { status: 404 });
    }

    await recordOperationalAudit(req, session, {
      action:
        parsed.data.isArchived === true
          ? 'CLIENT_LOCATION_ARCHIVED'
          : 'CLIENT_LOCATION_UPDATED',
      entityType: 'client',
      entityId: session.clientId,
      details: {
        locationId: updated.id,
        isDefault: Boolean(updated.is_default),
        isArchived: Boolean(updated.is_archived),
      },
    });

    return NextResponse.json({ location: updated });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to update location.' },
      { status: getStatus(error) }
    );
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ locationId: string }> }
) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  if (session.role !== 'client' || !session.clientId) {
    return NextResponse.json({ error: 'Client access required.' }, { status: 403 });
  }
  const limited = await enforceApiRateLimit(
    req,
    'client-locations-write',
    session.uid,
    30,
    900
  );
  if (limited) return limited;

  try {
    const { locationId } = await context.params;
    const result = await deleteOrArchiveClientLocation(locationId, session.clientId);
    if (!result) {
      return NextResponse.json({ error: 'Pickup location not found.' }, { status: 404 });
    }

    await recordOperationalAudit(req, session, {
      action: 'CLIENT_LOCATION_ARCHIVED',
      entityType: 'client',
      entityId: session.clientId,
      details: {
        locationId,
        mode: result.action,
      },
    });

    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to remove location.' },
      { status: getStatus(error) }
    );
  }
}

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerSession } from '@/lib/auth/session';
import {
  hasPartnerIdentity,
  toClientTripBundle,
  toPartnerTripBundle,
} from '@/lib/auth/authorization';
import { recordOperationalAudit } from '@/lib/audit/operations';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import {
  createTripWithFinancials,
  getClientById,
  getClientLocation,
  getDriverTripView,
  listTripBundles,
} from '@/lib/data/repository';
import { evaluateClientCreditGate } from '@/lib/utils/operations';

const createTripSchema = z.object({
  client_id: z.string().min(1),
  shipper_location_id: z.string().uuid().optional(),
  vehicle_id: z.string().optional().nullable(),
  driver_name: z.string().min(2),
  driver_phone: z.string().min(10),
  driver_dl_no: z.string().optional(),
  origin_hub: z.string().min(2),
  destination_hub: z.string().min(2),
  consignee_name: z.string().optional(),
  consignee_address: z.string().optional(),
  consignee_gstin: z.string().optional(),
  no_of_pkgs: z.number().int().min(0).optional(),
  goods_description: z.string().optional(),
  actual_weight_kg: z.number().min(0).optional(),
  charged_weight_kg: z.number().min(0).optional(),
  party_invoice_no: z.string().optional(),
  party_invoice_date: z.string().optional(),
  party_invoice_value: z.number().min(0).optional(),
  eway_bill_no: z.string().optional(),
  bolt_seal_number: z.string().optional(),
  detention_free_hours: z.number().int().min(1).max(168).optional(),
  admin_credit_override: z.boolean().optional(),
  waypoints: z
    .array(
      z.object({
        stop_type: z.enum(['PICKUP', 'DROP']),
        location_name: z.string().trim().min(2).max(160),
        address: z.string().trim().max(300).optional().nullable(),
        city: z.string().trim().max(120).optional().nullable(),
        contact_name: z.string().trim().max(120).optional().nullable(),
        contact_phone: z.string().trim().max(30).optional().nullable(),
        notes: z.string().trim().max(300).optional().nullable(),
      })
    )
    .max(10)
    .optional(),
  client_freight: z.number().min(0),
  truck_hire: z.number().min(0),
});

export async function GET(req: Request) {
  try {
    const session = await getServerSession();
    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    const { searchParams } = new URL(req.url);
    const driverTripId = searchParams.get('driverTripId');

    if (session.role === 'driver') {
      const requestedTripId = driverTripId || session.driverTripId;
      const token = searchParams.get('token') || undefined;
      if (
        !requestedTripId ||
        (session.driverTripId && requestedTripId !== session.driverTripId) ||
        (!session.driverTripId && !token)
      ) {
        return NextResponse.json({ error: 'Driver trip access is not scoped.' }, { status: 403 });
      }
      const view = await getDriverTripView(requestedTripId, token);
      return NextResponse.json({ trips: view ? [view] : [] });
    }

    if (session.role === 'client') {
      if (!session.clientId) {
        return NextResponse.json({ error: 'Client account is not linked.' }, { status: 403 });
      }
      const bundles = await listTripBundles({
        clientId: session.clientId,
      });
      const sanitized = bundles.map(toClientTripBundle);
      return NextResponse.json({ bundles: sanitized });
    }

    if (session.role === 'partner') {
      if (!hasPartnerIdentity(session)) {
        return NextResponse.json({ error: 'Partner account is not linked to a fleet.' }, { status: 403 });
      }
      const partnerBundles = (
        await listTripBundles({
          fleetId: session.fleetId,
          ownerPan: session.ownerPan,
          ownerPhone: session.ownerPhone || session.phone,
          includeUnassigned: true,
        })
      ).map(toPartnerTripBundle);
      return NextResponse.json({ bundles: partnerBundles });
    }

    const bundles = await listTripBundles();
    return NextResponse.json({ bundles });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to list trips' },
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
    if (session.role !== 'admin' && session.role !== 'client') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }
    const limit = session.role === 'client' ? 20 : 100;
    const limited = await enforceApiRateLimit(
      req,
      'trip-create',
      session.uid,
      limit,
      3600
    );
    if (limited) return limited;

    const raw = await req.json();
    const parsed = createTripSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid trip data' },
        { status: 400 }
      );
    }

    const data = parsed.data;
    if (session.role === 'client') {
      if (!session.clientId || data.client_id !== session.clientId) {
        return NextResponse.json({ error: 'Cannot book for another client' }, { status: 403 });
      }
    }
    if (
      data.shipper_location_id &&
      !(await getClientLocation(data.shipper_location_id, data.client_id))
    ) {
      return NextResponse.json({ error: 'Pickup location does not belong to this client.' }, { status: 400 });
    }

    const client = await getClientById(data.client_id);
    if (!client) {
      return NextResponse.json({ error: 'Client not found.' }, { status: 404 });
    }
    const clientBundles = await listTripBundles({ clientId: client.id });
    const creditGate = evaluateClientCreditGate({
      client,
      bundles: clientBundles,
      newFreight: data.client_freight,
    });
    let creditOverrideUsed = false;
    if (!creditGate.allowed) {
      if (session.role === 'client') {
        return NextResponse.json(
          { error: creditGate.reasons.join(' '), creditGate },
          { status: 402 }
        );
      }
      if (!data.admin_credit_override) {
        return NextResponse.json(
          {
            error: `Client credit gate triggered: ${creditGate.reasons.join(' ')} Check "Admin Credit Override" to proceed.`,
            creditGate,
            requiresOverride: true,
          },
          { status: 409 }
        );
      }
      creditOverrideUsed = true;
    }

    const bundle = await createTripWithFinancials({
      client_id: data.client_id,
      shipper_location_id: data.shipper_location_id,
      vehicle_id: data.vehicle_id,
      driver_name: data.driver_name,
      driver_phone: data.driver_phone,
      driver_dl_no: data.driver_dl_no,
      origin_hub: data.origin_hub,
      destination_hub: data.destination_hub,
      consignee_name: data.consignee_name,
      consignee_address: data.consignee_address,
      consignee_gstin: data.consignee_gstin,
      no_of_pkgs: data.no_of_pkgs,
      goods_description: data.goods_description,
      actual_weight_kg: data.actual_weight_kg,
      charged_weight_kg: data.charged_weight_kg,
      party_invoice_no: data.party_invoice_no,
      party_invoice_date: data.party_invoice_date,
      party_invoice_value: data.party_invoice_value,
      eway_bill_no: data.eway_bill_no,
      bolt_seal_number: data.bolt_seal_number,
      detention_free_hours: session.role === 'admin' ? data.detention_free_hours : undefined,
      waypoints: data.waypoints,
      client_freight: data.client_freight,
      truck_hire: session.role === 'client' ? Math.round(data.client_freight * 0.9) : data.truck_hire,
    });
    await recordOperationalAudit(req, session, {
      action: 'TRIP_CREATED',
      entityType: 'trip',
      entityId: bundle.trip.id,
      details: {
        lrNumber: bundle.trip.lr_number,
        createdByRole: session.role,
        creditOverride: creditOverrideUsed,
      },
    });
    return NextResponse.json({ bundle }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create trip' },
      { status: 500 }
    );
  }
}

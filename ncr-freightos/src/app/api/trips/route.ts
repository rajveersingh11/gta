import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerSession } from '@/lib/auth/session';
import {
  createTripWithFinancials,
  getDriverTripView,
  listTripBundles,
} from '@/lib/data/repository';

const createTripSchema = z.object({
  client_id: z.string().min(1),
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
      if (!driverTripId) {
        return NextResponse.json({ trips: [] });
      }
      const view = await getDriverTripView(driverTripId);
      return NextResponse.json({ trips: view ? [view] : [] });
    }

    if (session.role === 'client') {
      const bundles = await listTripBundles({
        clientId: session.clientId,
      });
      // Clients see freight billing & photos, never internal truck hire / margin
      const sanitized = bundles.map((b) => ({
        trip: b.trip,
        client: b.client,
        vehicle: b.vehicle
          ? {
              vehicle_number: b.vehicle.vehicle_number,
              vehicle_type: b.vehicle.vehicle_type,
              rc_verified_mparivahan: b.vehicle.rc_verified_mparivahan,
              bs6_ncr_compliant: b.vehicle.bs6_ncr_compliant,
            }
          : null,
        financials: {
          invoice_no: b.financials.invoice_no,
          invoice_date: b.financials.invoice_date,
          due_date: b.financials.due_date,
          client_freight: b.financials.client_freight,
          client_halting: b.financials.client_halting,
          extra_charges: b.financials.extra_charges,
          total_client_bill: b.financials.total_client_bill,
          client_adv_recd: b.financials.client_adv_recd,
          client_bal_recd: b.financials.client_bal_recd,
          client_pending: b.financials.client_pending,
        },
      }));
      return NextResponse.json({ bundles: sanitized });
    }

    if (session.role === 'partner') {
      const bundles = await listTripBundles();
      // Partners see open spot loads (unassigned) + their own assigned trips (no client freight!)
      const partnerBundles = bundles
        .filter(
          (b) =>
            !b.trip.vehicle_id ||
            (session.ownerPan && b.vehicle?.owner_pan === session.ownerPan) ||
            (session.ownerPhone && b.vehicle?.owner_phone === session.ownerPhone)
        )
        .map((b) => ({
          trip: b.trip,
          client: {
            company_name: b.client.company_name,
            industrial_hub: b.client.industrial_hub,
          },
          vehicle: b.vehicle,
          financials: {
            truck_hire: b.financials.truck_hire,
            truck_halting: b.financials.truck_halting,
            total_truck_pay: b.financials.total_truck_pay,
            truck_adv_paid: b.financials.truck_adv_paid,
            truck_bal_paid: b.financials.truck_bal_paid,
            truck_pending: b.financials.truck_pending,
            client_adv_ready:
              b.financials.client_adv_recd >= Math.round(b.financials.truck_hire * 0.8),
          },
          payment_events: b.payment_events.filter((e) =>
            e.event_type.startsWith('TRUCK_')
          ),
        }));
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

    const raw = await req.json();
    const parsed = createTripSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid trip data' },
        { status: 400 }
      );
    }

    const data = parsed.data;
    if (session.role === 'client' && session.clientId && data.client_id !== session.clientId) {
      return NextResponse.json({ error: 'Cannot book for another client' }, { status: 403 });
    }

    const bundle = await createTripWithFinancials({
      ...data,
      truck_hire: session.role === 'client' ? Math.round(data.client_freight * 0.9) : data.truck_hire,
    });
    return NextResponse.json({ bundle }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create trip' },
      { status: 500 }
    );
  }
}

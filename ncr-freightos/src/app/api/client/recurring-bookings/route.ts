import { NextResponse } from 'next/server';
import { z } from 'zod';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { recordOperationalAudit } from '@/lib/audit/operations';
import { getServerSession } from '@/lib/auth/session';
import { NCR_BENCHMARK_LANES } from '@/lib/constants/rateCard';
import {
  getClientById,
  getClientLocation,
  getRecurringBookingTemplate,
  createRecurringBookingTemplate,
  listRecurringBookingTemplates,
  listTripBundles,
  runRecurringBookingTemplate,
  updateRecurringBookingTemplate,
} from '@/lib/data/repository';
import { evaluateClientCreditGate } from '@/lib/utils/operations';
import { RecurringBookingTemplate, VehicleType } from '@/types/freight';

const VEHICLE_TYPES = [
  '14ft Closed',
  '17ft Closed',
  '20ft Closed',
  '32ft SXL',
  '32ft MXL',
] as const;

const createTemplateSchema = z.object({
  title: z.string().trim().min(2).max(120),
  shipperLocationId: z.string().uuid().optional().nullable(),
  vehicleType: z.enum(VEHICLE_TYPES),
  originHub: z.string().trim().min(2).max(160),
  destinationHub: z.string().trim().min(2).max(160),
  consigneeName: z.string().trim().max(160).optional().nullable(),
  goodsDescription: z.string().trim().max(300).optional().nullable(),
  chargedWeightKg: z.number().min(0).max(100000).optional().nullable(),
  clientFreight: z.number().positive().max(10000000),
  laneId: z.string().trim().max(64).optional(),
  frequency: z.enum(['DAILY', 'WEEKLY', 'BIWEEKLY', 'MONTHLY']),
  dayOfWeek: z.number().int().min(0).max(6).optional().nullable(),
  dayOfMonth: z.number().int().min(1).max(28).optional().nullable(),
  nextRunDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format.'),
});

const runNowSchema = z.object({
  action: z.literal('run_now'),
  templateId: z.string().uuid(),
  runDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

const patchTemplateSchema = z.object({
  templateId: z.string().uuid(),
  title: z.string().trim().min(2).max(120).optional(),
  shipperLocationId: z.string().uuid().optional().nullable(),
  vehicleType: z.enum(VEHICLE_TYPES).optional(),
  originHub: z.string().trim().min(2).max(160).optional(),
  destinationHub: z.string().trim().min(2).max(160).optional(),
  consigneeName: z.string().trim().max(160).optional().nullable(),
  goodsDescription: z.string().trim().max(300).optional().nullable(),
  chargedWeightKg: z.number().min(0).max(100000).optional().nullable(),
  clientFreight: z.number().positive().max(10000000).optional(),
  frequency: z.enum(['DAILY', 'WEEKLY', 'BIWEEKLY', 'MONTHLY']).optional(),
  dayOfWeek: z.number().int().min(0).max(6).optional().nullable(),
  dayOfMonth: z.number().int().min(1).max(28).optional().nullable(),
  nextRunDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  status: z.enum(['ACTIVE', 'PAUSED', 'CANCELLED']).optional(),
});

function estimateTruckHire(
  laneId: string | undefined,
  destinationHub: string,
  vehicleType: VehicleType,
  clientFreight: number
): number {
  const lane =
    (laneId && NCR_BENCHMARK_LANES.find((l) => l.id === laneId)) ||
    NCR_BENCHMARK_LANES.find(
      (l) => l.destination.toLowerCase() === destinationHub.toLowerCase()
    );
  if (lane) {
    return lane.rates[vehicleType].hire;
  }
  // Safe operational default when a custom lane is used; never exposed back to client.
  return Math.max(1000, Math.round(clientFreight * 0.85));
}

function toClientTemplateView(t: RecurringBookingTemplate) {
  return {
    id: t.id,
    client_id: t.client_id,
    shipper_location_id: t.shipper_location_id || null,
    title: t.title,
    vehicle_type: t.vehicle_type,
    origin_hub: t.origin_hub,
    destination_hub: t.destination_hub,
    consignee_name: t.consignee_name || null,
    goods_description: t.goods_description || null,
    charged_weight_kg: t.charged_weight_kg ?? null,
    client_freight: t.client_freight,
    frequency: t.frequency,
    day_of_week: t.day_of_week ?? null,
    day_of_month: t.day_of_month ?? null,
    next_run_date: t.next_run_date,
    last_run_date: t.last_run_date || null,
    status: t.status,
    created_at: t.created_at,
    updated_at: t.updated_at,
  };
}

function getHttpStatus(error: unknown): number {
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

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  if (session.role !== 'client' || !session.clientId) {
    return NextResponse.json({ error: 'Client access required.' }, { status: 403 });
  }
  try {
    const templates = await listRecurringBookingTemplates(session.clientId);
    return NextResponse.json(
      { templates: templates.map(toClientTemplateView) },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to load recurring templates.' },
      { status: 500 }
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
  const limited = await enforceApiRateLimit(
    req,
    'client-recurring-bookings',
    session.uid,
    30,
    900
  );
  if (limited) return limited;

  try {
    const body = (await req.json()) as Record<string, unknown>;

    if (body && body.action === 'run_now') {
      const parsedRun = runNowSchema.safeParse(body);
      if (!parsedRun.success) {
        return NextResponse.json(
          { error: parsedRun.error.issues[0]?.message || 'Invalid run request.' },
          { status: 400 }
        );
      }
      const [existingTemplate, client, clientBundles] = await Promise.all([
        getRecurringBookingTemplate(parsedRun.data.templateId, session.clientId),
        getClientById(session.clientId),
        listTripBundles({ clientId: session.clientId }),
      ]);
      if (!existingTemplate) {
        return NextResponse.json(
          { error: 'Recurring booking template not found.' },
          { status: 404 }
        );
      }
      if (existingTemplate.status !== 'ACTIVE') {
        return NextResponse.json(
          {
            error: `Only ACTIVE templates can create trips (current: ${existingTemplate.status}).`,
          },
          { status: 409 }
        );
      }
      const targetDate = parsedRun.data.runDate || new Date().toISOString().slice(0, 10);
      if (
        clientBundles.some(
          (b) =>
            b.trip.recurring_template_id === existingTemplate.id &&
            b.trip.trip_date === targetDate
        )
      ) {
        return NextResponse.json(
          {
            error: `A trip for this recurring template already exists on ${targetDate}.`,
          },
          { status: 409 }
        );
      }
      if (client) {
        const creditGate = evaluateClientCreditGate({
          client,
          bundles: clientBundles,
          newFreight: Number(existingTemplate.client_freight || 0),
        });
        if (!creditGate.allowed) {
          return NextResponse.json(
            { error: creditGate.reasons.join(' '), creditGate },
            { status: 402 }
          );
        }
      }
      const { template, bundle } = await runRecurringBookingTemplate(
        parsedRun.data.templateId,
        session.clientId,
        parsedRun.data.runDate
      );
      await recordOperationalAudit(req, session, {
        action: 'RECURRING_TEMPLATE_TRIGGERED',
        entityType: 'trip',
        entityId: bundle.trip.id,
        details: {
          templateId: template.id,
          lrNumber: bundle.trip.lr_number,
          runDate: bundle.trip.trip_date,
        },
      });
      return NextResponse.json(
        {
          template: toClientTemplateView(template),
          trip: {
            id: bundle.trip.id,
            lr_number: bundle.trip.lr_number,
            trip_date: bundle.trip.trip_date,
            pod_status: bundle.trip.pod_status,
          },
        },
        { status: 201 }
      );
    }

    const parsed = createTemplateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid recurring booking template.' },
        { status: 400 }
      );
    }
    if (parsed.data.shipperLocationId) {
      const loc = await getClientLocation(parsed.data.shipperLocationId, session.clientId);
      if (!loc || loc.is_archived) {
        return NextResponse.json(
          { error: 'Selected pickup location was not found or is archived.' },
          { status: 400 }
        );
      }
    }

    const template = await createRecurringBookingTemplate({
      client_id: session.clientId,
      shipper_location_id: parsed.data.shipperLocationId || null,
      title: parsed.data.title,
      vehicle_type: parsed.data.vehicleType,
      origin_hub: parsed.data.originHub,
      destination_hub: parsed.data.destinationHub,
      consignee_name: parsed.data.consigneeName || null,
      goods_description: parsed.data.goodsDescription || null,
      charged_weight_kg: parsed.data.chargedWeightKg ?? null,
      client_freight: parsed.data.clientFreight,
      truck_hire: estimateTruckHire(
        parsed.data.laneId,
        parsed.data.destinationHub,
        parsed.data.vehicleType,
        parsed.data.clientFreight
      ),
      frequency: parsed.data.frequency,
      day_of_week:
        parsed.data.frequency === 'WEEKLY' || parsed.data.frequency === 'BIWEEKLY'
          ? (parsed.data.dayOfWeek ?? 1)
          : null,
      day_of_month:
        parsed.data.frequency === 'MONTHLY' ? (parsed.data.dayOfMonth ?? 1) : null,
      next_run_date: parsed.data.nextRunDate,
    });

    await recordOperationalAudit(req, session, {
      action: 'RECURRING_TEMPLATE_CREATED',
      entityType: 'client',
      entityId: session.clientId,
      details: {
        templateId: template.id,
        frequency: template.frequency,
        vehicleType: template.vehicle_type,
        destinationHub: template.destination_hub,
      },
    });

    return NextResponse.json(
      { template: toClientTemplateView(template) },
      { status: 201 }
    );
  } catch (error) {
    const status = getHttpStatus(error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to save recurring template.' },
      { status }
    );
  }
}

export async function PATCH(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  if (session.role !== 'client' || !session.clientId) {
    return NextResponse.json({ error: 'Client access required.' }, { status: 403 });
  }
  const limited = await enforceApiRateLimit(
    req,
    'client-recurring-bookings',
    session.uid,
    30,
    900
  );
  if (limited) return limited;

  try {
    const parsed = patchTemplateSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid template update.' },
        { status: 400 }
      );
    }

    if (parsed.data.shipperLocationId) {
      const loc = await getClientLocation(parsed.data.shipperLocationId, session.clientId);
      if (!loc || loc.is_archived) {
        return NextResponse.json(
          { error: 'Selected pickup location was not found or is archived.' },
          { status: 400 }
        );
      }
    }

    const patch: Partial<RecurringBookingTemplate> = {};
    if (parsed.data.title !== undefined) patch.title = parsed.data.title;
    if (parsed.data.shipperLocationId !== undefined)
      patch.shipper_location_id = parsed.data.shipperLocationId;
    if (parsed.data.vehicleType !== undefined) patch.vehicle_type = parsed.data.vehicleType;
    if (parsed.data.originHub !== undefined) patch.origin_hub = parsed.data.originHub;
    if (parsed.data.destinationHub !== undefined)
      patch.destination_hub = parsed.data.destinationHub;
    if (parsed.data.consigneeName !== undefined)
      patch.consignee_name = parsed.data.consigneeName;
    if (parsed.data.goodsDescription !== undefined)
      patch.goods_description = parsed.data.goodsDescription;
    if (parsed.data.chargedWeightKg !== undefined)
      patch.charged_weight_kg = parsed.data.chargedWeightKg;
    if (parsed.data.clientFreight !== undefined) {
      patch.client_freight = parsed.data.clientFreight;
    }
    if (parsed.data.frequency !== undefined) patch.frequency = parsed.data.frequency;
    if (parsed.data.dayOfWeek !== undefined) patch.day_of_week = parsed.data.dayOfWeek;
    if (parsed.data.dayOfMonth !== undefined) patch.day_of_month = parsed.data.dayOfMonth;
    if (parsed.data.nextRunDate !== undefined) patch.next_run_date = parsed.data.nextRunDate;
    if (parsed.data.status !== undefined) patch.status = parsed.data.status;

    if (Object.keys(patch).length === 0) {
      return NextResponse.json({ error: 'No fields provided to update.' }, { status: 400 });
    }

    const updated = await updateRecurringBookingTemplate(
      parsed.data.templateId,
      session.clientId,
      patch
    );
    if (!updated) {
      return NextResponse.json({ error: 'Recurring booking template not found.' }, { status: 404 });
    }

    await recordOperationalAudit(req, session, {
      action: 'RECURRING_TEMPLATE_UPDATED',
      entityType: 'client',
      entityId: session.clientId,
      details: {
        templateId: updated.id,
        status: updated.status,
        frequency: updated.frequency,
      },
    });

    return NextResponse.json({ template: toClientTemplateView(updated) });
  } catch (error) {
    const status = getHttpStatus(error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to update recurring template.' },
      { status }
    );
  }
}

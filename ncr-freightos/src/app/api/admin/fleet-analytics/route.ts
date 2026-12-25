import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { recordOperationalAudit } from '@/lib/audit/operations';
import { getServerSession } from '@/lib/auth/session';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { matchesDeclaredMime } from '@/lib/utils/fileSignatures';
import { scanComplianceExpiries } from '@/lib/compliance/expiryScanner';
import { createSupabaseAdminClient, isSupabaseAdminConfigured } from '@/lib/supabase/server';
import {
  deletePrivateObject,
  uploadPrivateObject,
} from '@/lib/supabase/storage';

const costSchema = z.object({
  action: z.literal('cost'),
  tripId: z.string().uuid(),
  category: z.enum(['FUEL', 'TOLL', 'DETENTION', 'MAINTENANCE', 'OTHER']),
  amount: z.number().positive().max(100_000_000),
  description: z.string().trim().min(3).max(500),
  evidenceRef: z.string().trim().max(500).optional(),
});
const downtimeSchema = z.object({
  action: z.literal('downtime'),
  vehicleId: z.string().uuid(),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime().optional(),
  reason: z.string().trim().min(3).max(300),
});
const closeDowntimeSchema = z.object({
  action: z.literal('closeDowntime'),
  id: z.string().uuid(),
});
const reviewCostSchema = z.object({
  action: z.enum(['approveCost', 'rejectCost', 'voidCost']),
  id: z.string().uuid(),
  note: z.string().trim().max(500).optional(),
});

type Interval = { start: number; end: number };

function clippedInterval(startValue: string, endValue: string, start: number, end: number): Interval | null {
  const intervalStart = Math.max(Date.parse(startValue), start);
  const intervalEnd = Math.min(Date.parse(endValue), end);
  return intervalEnd > intervalStart
    ? { start: intervalStart, end: intervalEnd }
    : null;
}

function unionHours(intervals: Interval[]): number {
  const sorted = [...intervals].sort((a, b) => a.start - b.start);
  let total = 0;
  let current: Interval | null = null;
  for (const interval of sorted) {
    if (!current) current = { ...interval };
    else if (interval.start <= current.end) current.end = Math.max(current.end, interval.end);
    else {
      total += current.end - current.start;
      current = { ...interval };
    }
  }
  if (current) total += current.end - current.start;
  return total / 3_600_000;
}

function isTripCostEvidenceRef(value: string, tripId: string): boolean {
  const prefix = 'sandbox:trip-cost-evidence:';
  const ref = value.startsWith(prefix)
    ? value.slice(prefix.length)
    : value.startsWith('trip-cost-evidence:')
      ? value.slice('trip-cost-evidence:'.length)
      : '';
  return (
    ref.startsWith(`trips/${tripId}/cost-evidence/`) &&
    /^[a-zA-Z0-9_-]+\.(pdf|jpg|png|webp)$/i.test(ref.slice(`trips/${tripId}/cost-evidence/`.length))
  );
}

async function adminSession() {
  const session = await getServerSession();
  return session?.role === 'admin' ? session : null;
}

export async function GET(req: Request) {
  const session = await adminSession();
  if (!session) return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  try {
    if (!isSupabaseAdminConfigured()) {
      return NextResponse.json({ error: 'Persistent fleet analytics storage is required.' }, { status: 503 });
    }
    const url = new URL(req.url);
    const rawDays = Number(url.searchParams.get('days') || 30);
    if (![7, 30, 90].includes(rawDays)) {
      return NextResponse.json({ error: 'days must be 7, 30, or 90.' }, { status: 400 });
    }
    const client = createSupabaseAdminClient();
    const end = Date.now();
    const start = end - rawDays * 24 * 60 * 60 * 1000;
    const startIso = new Date(start).toISOString();
    const startDate = startIso.slice(0, 10);
    const nowIso = new Date(end).toISOString();

    const [
      vehiclesResult,
      recentTripsResult,
      activeTripsResult,
      overlappingFinishedResult,
      costsResult,
      downtimeResult,
    ] = await Promise.all([
        client
          .from('vehicles')
          .select('id, vehicle_number, puc_expiry, insurance_expiry, fitness_expiry, created_at')
          .order('vehicle_number')
          .limit(1000),
        client.from('trips')
          .select('id, lr_number, vehicle_id, trip_date, departed_at, unloaded_at, pod_status, cancellation_status')
          .gte('trip_date', startDate)
          .not('vehicle_id', 'is', null)
          .limit(5000),
        client.from('trips')
          .select('id, lr_number, vehicle_id, trip_date, departed_at, unloaded_at, pod_status, cancellation_status')
          .eq('pod_status', 'In Transit')
          .not('vehicle_id', 'is', null)
          .limit(1000),
        client.from('trips')
          .select('id, lr_number, vehicle_id, trip_date, departed_at, unloaded_at, pod_status, cancellation_status')
          .lt('trip_date', startDate)
          .gte('unloaded_at', startIso)
          .not('vehicle_id', 'is', null)
          .limit(2000),
        client.from('trip_costs')
          .select('id, trip_id, category, amount, description, evidence_ref, status, approved_by, approved_at, review_note, created_at')
          .gte('created_at', startIso)
          .order('created_at', { ascending: false })
          .limit(2000),
        client.from('vehicle_downtime')
          .select('id, vehicle_id, starts_at, ends_at, reason, created_at')
          .lte('starts_at', nowIso)
          .order('starts_at', { ascending: true })
          .limit(5000),
      ]);
    const failed = [
      vehiclesResult.error,
      recentTripsResult.error,
      activeTripsResult.error,
      overlappingFinishedResult.error,
      costsResult.error,
      downtimeResult.error,
    ].find(Boolean);
    if (failed) throw new Error(`Unable to load fleet analytics: ${failed.message}`);

    const trips = new Map<string, NonNullable<typeof recentTripsResult.data>[number]>();
    for (const trip of [
      ...(recentTripsResult.data || []),
      ...(activeTripsResult.data || []),
      ...(overlappingFinishedResult.data || []),
    ]) {
      trips.set(trip.id, trip);
    }
    const truncationWarning =
      (vehiclesResult.data?.length || 0) >= 1000 ||
      (recentTripsResult.data?.length || 0) >= 5000 ||
      (activeTripsResult.data?.length || 0) >= 1000 ||
      (overlappingFinishedResult.data?.length || 0) >= 2000 ||
      (costsResult.data?.length || 0) >= 2000 ||
      (downtimeResult.data?.length || 0) >= 5000;
    const downtime = downtimeResult.data || [];
    const metrics = (vehiclesResult.data || []).map((vehicle) => {
      const availableStart = Math.max(start, Date.parse(vehicle.created_at));
      const vehicleTrips = [...trips.values()].filter(
        (trip) => trip.vehicle_id === vehicle.id && trip.cancellation_status === 'ACTIVE'
      );
      const missingDepartures = vehicleTrips.filter((trip) => !trip.departed_at).length;
      const busyIntervals = vehicleTrips
        .filter((trip) => trip.departed_at)
        .map((trip) =>
          clippedInterval(
            trip.departed_at!,
            trip.unloaded_at || nowIso,
            availableStart,
            end
          )
        )
        .filter((interval): interval is Interval => Boolean(interval));
      const downtimeIntervals = downtime
        .filter((item) => item.vehicle_id === vehicle.id)
        .map((item) => clippedInterval(item.starts_at, item.ends_at || nowIso, availableStart, end))
        .filter((interval): interval is Interval => Boolean(interval));
      const busyHours = unionHours(busyIntervals);
      const downHours = unionHours(downtimeIntervals);
      const overlapHours = unionHours(
        busyIntervals.flatMap((busy) =>
          downtimeIntervals.flatMap((down) => {
            const overlap = {
              start: Math.max(busy.start, down.start),
              end: Math.min(busy.end, down.end),
            };
            return overlap.end > overlap.start ? [overlap] : [];
          })
        )
      );
      const availableHours = Math.max(0, (end - availableStart) / 3_600_000 - downHours);
      const activeHours = Math.max(0, busyHours - overlapHours);
      return {
        vehicleId: vehicle.id,
        vehicleNumber: vehicle.vehicle_number,
        tripCount: vehicleTrips.length,
        tripsMissingDeparture: missingDepartures,
        activeHours: Number(activeHours.toFixed(1)),
        downtimeHours: Number(downHours.toFixed(1)),
        availableHours: Number(availableHours.toFixed(1)),
        utilizationPercent: availableHours
          ? Number(Math.min(100, (activeHours / availableHours) * 100).toFixed(1))
          : 0,
      };
    });

    const tripIds = [...new Set((costsResult.data || []).map((cost) => cost.trip_id))];
    const tripLabelResult = tripIds.length
      ? await client.from('trips').select('id, lr_number').in('id', tripIds)
      : { data: [], error: null };
    if (tripLabelResult.error) throw new Error(`Unable to load trip labels: ${tripLabelResult.error.message}`);
    const labels = new Map((tripLabelResult.data || []).map((trip) => [trip.id, trip.lr_number]));
    const costs = (costsResult.data || []).map((cost) => ({
      ...cost,
      trip_number: labels.get(cost.trip_id) || cost.trip_id,
    }));
    const vehicleLabels = new Map(
      (vehiclesResult.data || []).map((vehicle) => [vehicle.id, vehicle.vehicle_number])
    );
    const costByCategory: Record<string, number> = {};
    for (const cost of costs) {
      if (cost.status === 'REJECTED' || cost.status === 'VOID') continue;
      costByCategory[cost.category] =
        (costByCategory[cost.category] || 0) + Number(cost.amount);
    }
    const complianceScan = scanComplianceExpiries({
      vehicles: vehiclesResult.data || [],
      trips: [],
    });
    return NextResponse.json({
      days: rawDays,
      truncationWarning,
      vehicles: metrics,
      expiringVehicleDocs: complianceScan.expiringVehicleDocs,
      costs,
      costByCategory,
      vehicleOptions: vehiclesResult.data || [],
      tripOptions: [...trips.values()].map((trip) => ({
        id: trip.id,
        lrNumber: trip.lr_number,
      })),
      downtime: downtime.map((item) => ({
        ...item,
        vehicleNumber: vehicleLabels.get(item.vehicle_id) || item.vehicle_id,
      })),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to load fleet analytics.' },
      { status: 503 }
    );
  }
}

export async function POST(req: Request) {
  const session = await adminSession();
  if (!session) return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  try {
    const limited = await enforceApiRateLimit(
      req,
      'fleet-operations-write',
      session.uid,
      60,
      900
    );
    if (limited) return limited;
    const contentType = req.headers.get('content-type') || '';
    let evidenceFile: File | null = null;
    let body: unknown;
    if (contentType.includes('multipart/form-data')) {
      const form = await req.formData();
      const fileEntry = form.get('evidence');
      if (fileEntry !== null && !(fileEntry instanceof File)) {
        return NextResponse.json({ error: 'Evidence must be an uploaded file.' }, { status: 400 });
      }
      evidenceFile = fileEntry instanceof File ? fileEntry : null;
      body = {
        action: String(form.get('action') || ''),
        tripId: String(form.get('tripId') || ''),
        category: String(form.get('category') || ''),
        amount: Number(form.get('amount')),
        description: String(form.get('description') || ''),
      };
    } else {
      body = await req.json();
    }
    const cost = costSchema.safeParse(body);
    const downtime = downtimeSchema.safeParse(body);
    if (evidenceFile && !cost.success) {
      return NextResponse.json({ error: 'Evidence can only be attached to a trip cost.' }, { status: 400 });
    }
    if (
      evidenceFile &&
      (!['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].includes(evidenceFile.type) ||
        evidenceFile.size === 0 ||
        evidenceFile.size > 5 * 1024 * 1024)
    ) {
      return NextResponse.json(
        { error: 'Evidence must be a non-empty PDF, JPEG, PNG, or WebP under 5 MB.' },
        { status: 400 }
      );
    }
    if (cost.success && cost.data.evidenceRef && !isTripCostEvidenceRef(cost.data.evidenceRef, cost.data.tripId)) {
      return NextResponse.json({ error: 'Evidence must be an uploaded file for this trip.' }, { status: 400 });
    }
    if (!isSupabaseAdminConfigured()) {
      return NextResponse.json({ error: 'Persistent fleet operations storage is required.' }, { status: 503 });
    }
    const client = createSupabaseAdminClient();
    if (cost.success) {
      const { data: trip, error: tripError } = await client
        .from('trips')
        .select('id')
        .eq('id', cost.data.tripId)
        .maybeSingle();
      if (tripError) throw new Error(`Unable to validate trip: ${tripError.message}`);
      if (!trip) return NextResponse.json({ error: 'Trip not found.' }, { status: 404 });
      let evidenceRef = cost.data.evidenceRef || null;
      let evidenceObjectPath: string | null = null;
      if (evidenceFile) {
        const evidenceBytes = Buffer.from(await evidenceFile.arrayBuffer());
        if (!matchesDeclaredMime(evidenceBytes, evidenceFile.type)) {
          return NextResponse.json(
            { error: 'Evidence file contents do not match the declared file type.' },
            { status: 400 }
          );
        }
        const extension =
          evidenceFile.type === 'application/pdf'
            ? 'pdf'
            : evidenceFile.type === 'image/png'
              ? 'png'
              : evidenceFile.type === 'image/webp'
                ? 'webp'
                : 'jpg';
        evidenceObjectPath =
          `trips/${cost.data.tripId}/cost-evidence/${cost.data.category.toLowerCase()}_${randomUUID()}.${extension}`;
        evidenceRef = await uploadPrivateObject(
          'trip-cost-evidence',
          evidenceObjectPath,
          evidenceBytes,
          evidenceFile.type
        );
      }
      const { data, error } = await client
        .from('trip_costs')
        .insert({
          trip_id: cost.data.tripId,
          category: cost.data.category,
          amount: cost.data.amount,
          description: cost.data.description,
          evidence_ref: evidenceRef,
          recorded_by: session.uid,
        })
        .select('id')
        .single();
      if (error) {
        if (evidenceObjectPath) {
          try {
            await deletePrivateObject('trip-cost-evidence', evidenceObjectPath);
          } catch (cleanupError) {
            throw new Error(
              `Unable to record trip cost (${error.message}); evidence cleanup failed: ${cleanupError instanceof Error ? cleanupError.message : String(cleanupError)}`
            );
          }
        }
        throw new Error(`Unable to record trip cost: ${error.message}`);
      }
      await recordOperationalAudit(req, session, {
        action: 'TRIP_COST_RECORDED',
        entityType: 'trip',
        entityId: cost.data.tripId,
        details: {
          category: cost.data.category,
          amount: cost.data.amount,
          costId: data.id,
          hasEvidence: Boolean(evidenceRef),
        },
      });
      return NextResponse.json({ success: true, costId: data.id }, { status: 201 });
    }
    if (downtime.success) {
      const start = Date.parse(downtime.data.startsAt);
      const end = downtime.data.endsAt ? Date.parse(downtime.data.endsAt) : null;
      if (start > Date.now() || (end !== null && end <= start)) {
        return NextResponse.json({ error: 'Downtime must start in the past and end after it starts.' }, { status: 400 });
      }
      const { data: vehicle, error: vehicleError } = await client
        .from('vehicles')
        .select('id')
        .eq('id', downtime.data.vehicleId)
        .maybeSingle();
      if (vehicleError) throw new Error(`Unable to validate vehicle: ${vehicleError.message}`);
      if (!vehicle) return NextResponse.json({ error: 'Vehicle not found.' }, { status: 404 });
      const { data, error } = await client
        .from('vehicle_downtime')
        .insert({
          vehicle_id: downtime.data.vehicleId,
          starts_at: downtime.data.startsAt,
          ends_at: downtime.data.endsAt || null,
          reason: downtime.data.reason,
          recorded_by: session.uid,
        })
        .select('id')
        .single();
      if (error) throw new Error(`Unable to record vehicle downtime: ${error.message}`);
      await recordOperationalAudit(req, session, {
        action: 'VEHICLE_DOWNTIME_RECORDED',
        entityType: 'vehicle',
        entityId: downtime.data.vehicleId,
        details: { downtimeId: data.id },
      });
      return NextResponse.json({ success: true, downtimeId: data.id }, { status: 201 });
    }
    return NextResponse.json({ error: 'Invalid trip cost or downtime payload.' }, { status: 400 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to record fleet operation.' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const session = await adminSession();
  if (!session) return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  try {
    const limited = await enforceApiRateLimit(
      req,
      'fleet-operations-write',
      session.uid,
      60,
      900
    );
    if (limited) return limited;
    const rawBody = await req.json();
    const parsedClose = closeDowntimeSchema.safeParse(rawBody);
    const parsedReview = reviewCostSchema.safeParse(rawBody);
    if (!parsedClose.success && !parsedReview.success) {
      return NextResponse.json({ error: 'Invalid fleet update request.' }, { status: 400 });
    }
    if (!isSupabaseAdminConfigured()) {
      return NextResponse.json({ error: 'Persistent fleet operations storage is required.' }, { status: 503 });
    }
    const now = new Date().toISOString();
    if (parsedReview.success) {
      const nextStatus =
        parsedReview.data.action === 'approveCost'
          ? 'APPROVED'
          : parsedReview.data.action === 'rejectCost'
            ? 'REJECTED'
            : 'VOID';
      const allowedFrom =
        nextStatus === 'VOID' ? ['PENDING', 'APPROVED'] : ['PENDING'];
      const { data, error } = await createSupabaseAdminClient()
        .from('trip_costs')
        .update({
          status: nextStatus,
          approved_by: session.uid,
          approved_at: now,
          review_note: parsedReview.data.note || null,
        })
        .eq('id', parsedReview.data.id)
        .in('status', allowedFrom)
        .select('trip_id')
        .maybeSingle();
      if (error) throw new Error(`Unable to update trip cost status: ${error.message}`);
      if (!data) {
        return NextResponse.json(
          { error: 'Trip cost cannot transition from its current status.' },
          { status: 409 }
        );
      }
      await recordOperationalAudit(req, session, {
        action: 'TRIP_COST_REVIEWED',
        entityType: 'trip',
        entityId: data.trip_id,
        details: { costId: parsedReview.data.id, status: nextStatus },
      });
      return NextResponse.json({ success: true, status: nextStatus });
    }
    const { data, error } = await createSupabaseAdminClient()
      .from('vehicle_downtime')
      .update({ ends_at: now })
      .eq('id', parsedClose.data!.id)
      .is('ends_at', null)
      .select('vehicle_id')
      .maybeSingle();
    if (error) throw new Error(`Unable to close downtime record: ${error.message}`);
    if (!data) return NextResponse.json({ error: 'Downtime record is not open.' }, { status: 409 });
    await recordOperationalAudit(req, session, {
      action: 'VEHICLE_DOWNTIME_CLOSED',
      entityType: 'vehicle',
      entityId: data.vehicle_id,
      details: { downtimeId: parsedClose.data!.id },
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to close downtime.' },
      { status: 500 }
    );
  }
}

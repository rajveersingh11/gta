import { createSupabaseAdminClient, isSupabaseAdminConfigured } from '@/lib/supabase/server';
import { enqueueTripLifecycleNotice } from '@/lib/notifications/delivery';

export interface VehiclePucExpiryItem {
  id: string;
  vehicle_number: string;
  puc_expiry: string;
  daysRemaining: number;
  expired: boolean;
}

export interface VehicleDocExpiryItem {
  id: string;
  vehicle_number: string;
  docType: 'PUC' | 'INSURANCE' | 'FITNESS';
  expiryDate: string;
  daysRemaining: number;
  expired: boolean;
}

export interface TripEwayBillExpiryItem {
  id: string;
  lr_number: string;
  client_id: string;
  destination_hub: string;
  eway_bill_no?: string | null;
  eway_bill_valid_until: string;
  hoursRemaining: number;
  expired: boolean;
}

export interface ComplianceExpiryScanResult {
  expiringPuc: VehiclePucExpiryItem[];
  expiringVehicleDocs: VehicleDocExpiryItem[];
  expiringEwayBills: TripEwayBillExpiryItem[];
}

export function scanComplianceExpiries(input: {
  vehicles: Array<{
    id: string;
    vehicle_number: string;
    puc_expiry?: string | null;
    insurance_expiry?: string | null;
    fitness_expiry?: string | null;
  }>;
  trips: Array<{
    id: string;
    lr_number: string;
    client_id: string;
    destination_hub: string;
    pod_status?: string;
    cancellation_status?: string;
    eway_bill_no?: string | null;
    eway_bill_valid_until?: string | null;
  }>;
  nowMs?: number;
}): ComplianceExpiryScanResult {
  const nowMs = input.nowMs ?? Date.now();
  const pucHorizonMs = nowMs + 7 * 24 * 60 * 60 * 1000;
  const ewbHorizonMs = nowMs + 24 * 60 * 60 * 1000;

  const expiringPuc: VehiclePucExpiryItem[] = [];
  const expiringVehicleDocs: VehicleDocExpiryItem[] = [];
  for (const v of input.vehicles) {
    const docChecks: Array<['PUC' | 'INSURANCE' | 'FITNESS', string | null | undefined]> = [
      ['PUC', v.puc_expiry],
      ['INSURANCE', v.insurance_expiry],
      ['FITNESS', v.fitness_expiry],
    ];
    for (const [docType, rawDate] of docChecks) {
      if (!rawDate) continue;
      const expiryMs = Date.parse(rawDate);
      if (Number.isNaN(expiryMs) || expiryMs > pucHorizonMs) continue;
      const daysRemaining = Math.ceil((expiryMs - nowMs) / (24 * 60 * 60 * 1000));
      const expired = expiryMs < nowMs;
      expiringVehicleDocs.push({
        id: v.id,
        vehicle_number: v.vehicle_number,
        docType,
        expiryDate: rawDate,
        daysRemaining,
        expired,
      });
      if (docType === 'PUC') {
        expiringPuc.push({
          id: v.id,
          vehicle_number: v.vehicle_number,
          puc_expiry: rawDate,
          daysRemaining,
          expired,
        });
      }
    }
  }

  const expiringEwayBills: TripEwayBillExpiryItem[] = [];
  for (const t of input.trips) {
    if (
      t.pod_status === 'Digital POD' ||
      t.pod_status === 'Hard Copy POD' ||
      t.pod_status === 'Settled'
    ) {
      continue;
    }
    if (t.cancellation_status && t.cancellation_status !== 'ACTIVE') continue;
    if (!t.eway_bill_valid_until) continue;
    const expiryMs = Date.parse(t.eway_bill_valid_until);
    if (Number.isNaN(expiryMs) || expiryMs > ewbHorizonMs) continue;
    const hoursRemaining = Math.ceil((expiryMs - nowMs) / (60 * 60 * 1000));
    expiringEwayBills.push({
      id: t.id,
      lr_number: t.lr_number,
      client_id: t.client_id,
      destination_hub: t.destination_hub,
      eway_bill_no: t.eway_bill_no,
      eway_bill_valid_until: t.eway_bill_valid_until,
      hoursRemaining,
      expired: expiryMs < nowMs,
    });
  }

  return { expiringPuc, expiringVehicleDocs, expiringEwayBills };
}

export async function queueComplianceExpiryAlerts(): Promise<{
  expiringPucCount: number;
  expiringEwayBillCount: number;
  queuedEwayAlerts: number;
}> {
  if (!isSupabaseAdminConfigured()) {
    return { expiringPucCount: 0, expiringEwayBillCount: 0, queuedEwayAlerts: 0 };
  }
  const client = createSupabaseAdminClient();
  const [vehiclesRes, tripsRes] = await Promise.all([
    client
      .from('vehicles')
      .select('id, vehicle_number, puc_expiry')
      .not('puc_expiry', 'is', null)
      .limit(1000),
    client
      .from('trips')
      .select(
        'id, lr_number, client_id, destination_hub, pod_status, cancellation_status, eway_bill_no, eway_bill_valid_until'
      )
      .not('pod_status', 'in', '("Digital POD","Hard Copy POD","Settled")')
      .eq('cancellation_status', 'ACTIVE')
      .not('eway_bill_valid_until', 'is', null)
      .limit(1000),
  ]);

  if (vehiclesRes.error) {
    throw new Error(`Unable to scan vehicle PUC expiries: ${vehiclesRes.error.message}`);
  }
  if (tripsRes.error) {
    throw new Error(`Unable to scan E-Way Bill expiries: ${tripsRes.error.message}`);
  }

  const scan = scanComplianceExpiries({
    vehicles: vehiclesRes.data || [],
    trips: tripsRes.data || [],
  });

  const today = new Date().toISOString().slice(0, 10);
  let queuedEwayAlerts = 0;
  for (const trip of scan.expiringEwayBills) {
    const statusLabel = trip.expired
      ? 'has EXPIRED'
      : `expires in ${Math.max(1, trip.hoursRemaining)}h`;
    await enqueueTripLifecycleNotice({
      tripId: trip.id,
      clientId: trip.client_id,
      eventType: 'TRIP_EXCEPTION',
      message: `Compliance Alert: E-Way Bill ${trip.eway_bill_no || ''} for ${trip.lr_number} (${trip.destination_hub}) ${statusLabel}. Please extend validity to avoid checkpost detention.`,
      idempotencyKey: `compliance:ewb:${trip.id}:${today}`,
    });
    queuedEwayAlerts += 1;
  }

  return {
    expiringPucCount: scan.expiringPuc.length,
    expiringEwayBillCount: scan.expiringEwayBills.length,
    queuedEwayAlerts,
  };
}

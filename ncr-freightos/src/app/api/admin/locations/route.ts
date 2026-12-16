import { NextResponse } from 'next/server';
import { getServerSession } from '@/lib/auth/session';
import { createSupabaseAdminClient, isSupabaseAdminConfigured } from '@/lib/supabase/server';

export async function GET() {
  const session = await getServerSession();
  if (!session || session.role !== 'admin') {
    return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  }
  try {
    if (!isSupabaseAdminConfigured()) {
      return NextResponse.json({ error: 'Persistent location storage is required.' }, { status: 503 });
    }
    const now = new Date().toISOString();
    const client = createSupabaseAdminClient();
    const { data: locations, error } = await client
      .from('trip_driver_locations')
      .select('trip_id, latitude, longitude, accuracy_m, recorded_at, expires_at')
      .gt('expires_at', now)
      .order('recorded_at', { ascending: false })
      .limit(100);
    if (error) throw new Error(`Unable to load active trip locations: ${error.message}`);

    const tripIds = (locations || []).map((location) => location.trip_id);
    if (!tripIds.length) return NextResponse.json({ locations: [] });
    const { data: trips, error: tripError } = await client
      .from('trips')
      .select('id, lr_number, origin_hub, destination_hub, pod_status, cancellation_status, vehicles(vehicle_number)')
      .in('id', tripIds)
      .eq('pod_status', 'In Transit');
    if (tripError) throw new Error(`Unable to load active trips: ${tripError.message}`);
    const tripsById = new Map((trips || []).map((trip) => [trip.id, trip]));
    const activeLocations = (locations || []).flatMap((location) => {
      const trip = tripsById.get(location.trip_id);
      if (!trip || trip.cancellation_status !== 'ACTIVE') return [];
      const vehicle = Array.isArray(trip.vehicles)
        ? trip.vehicles[0]
        : trip.vehicles;
      return [{
        tripId: location.trip_id,
        lrNumber: trip.lr_number,
        origin: trip.origin_hub,
        destination: trip.destination_hub,
        vehicleNumber: vehicle?.vehicle_number || 'Unassigned',
        latitude: location.latitude,
        longitude: location.longitude,
        accuracyMeters: location.accuracy_m,
        recordedAt: location.recorded_at,
        ageMinutes: Math.max(0, Math.floor((Date.now() - Date.parse(location.recorded_at)) / 60_000)),
      }];
    });
    return NextResponse.json({ locations: activeLocations });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to load active trip locations.' },
      { status: 503 }
    );
  }
}

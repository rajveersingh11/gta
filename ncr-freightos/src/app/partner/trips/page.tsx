import React from 'react';
import { getServerSession } from '@/lib/auth/session';
import { listDrivers, listTripBundles } from '@/lib/data/repository';
import { PartnerTripsClient } from '@/app/partner/trips/PartnerTripsClient';

export const dynamic = 'force-dynamic';

export default async function PartnerTripsPage() {
  const session = await getServerSession();
  const [bundles, drivers] = await Promise.all([
    listTripBundles(session?.ownerPan ? { ownerPan: session.ownerPan } : undefined),
    listDrivers(session?.ownerPan),
  ]);
  const myTrips = bundles.filter((b) => Boolean(b.trip.vehicle_id));

  return (
    <PartnerTripsClient
      initialTrips={myTrips}
      initialDrivers={drivers}
      ownerPan={session?.ownerPan || 'ABFPS4512K'}
    />
  );
}

import React from 'react';
import { getServerSession } from '@/lib/auth/session';
import { listDrivers, listTripBundles, listVehicles } from '@/lib/data/repository';
import { PartnerLoadsClient } from '@/app/partner/loads/PartnerLoadsClient';

export const dynamic = 'force-dynamic';

export default async function PartnerLoadsPage() {
  const session = await getServerSession();
  const [bundles, vehicles, drivers] = await Promise.all([
    listTripBundles(),
    listVehicles(),
    listDrivers(session?.ownerPan),
  ]);

  const myVehicles = session?.ownerPan
    ? vehicles.filter((v) => v.owner_pan === session.ownerPan)
    : vehicles;

  const openLoads = bundles.filter((b) => !b.trip.vehicle_id);

  return (
    <PartnerLoadsClient
      openLoads={openLoads}
      myVehicles={myVehicles}
      myDrivers={drivers}
      ownerPan={session?.ownerPan || myVehicles[0]?.owner_pan || 'ABFPS4512K'}
    />
  );
}

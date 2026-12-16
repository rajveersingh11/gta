import React from 'react';
import { redirect } from 'next/navigation';
import { getServerSession } from '@/lib/auth/session';
import { listDrivers, listTripBundles, listVehicles } from '@/lib/data/repository';
import { PartnerLoadsClient } from '@/app/partner/loads/PartnerLoadsClient';
import { hasPartnerIdentity } from '@/lib/auth/authorization';

export const dynamic = 'force-dynamic';

export default async function PartnerLoadsPage() {
  const session = await getServerSession();
  if (!session || session.role !== 'partner' || !hasPartnerIdentity(session)) {
    redirect('/login?portal=partner&next=/partner/loads');
  }
  const [bundles, vehicles, drivers] = await Promise.all([
    listTripBundles({
      fleetId: session.fleetId,
      ownerPan: session.ownerPan,
      ownerPhone: session.ownerPhone || session.phone,
      includeUnassigned: true,
    }),
    listVehicles({
      fleetId: session.fleetId,
      ownerPan: session.ownerPan,
      ownerPhone: session.ownerPhone || session.phone,
    }),
    session.fleetId || session.ownerPan
      ? listDrivers({ fleetId: session.fleetId, ownerPan: session.ownerPan })
      : Promise.resolve([]),
  ]);

  const myVehicles = vehicles;
  const openLoads = bundles.filter((b) => !b.trip.vehicle_id);

  return (
    <PartnerLoadsClient
      openLoads={openLoads}
      myVehicles={myVehicles}
      myDrivers={drivers}
      ownerPan={session.ownerPan || ''}
    />
  );
}

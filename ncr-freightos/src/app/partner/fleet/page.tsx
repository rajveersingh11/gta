import React from 'react';
import { redirect } from 'next/navigation';
import { getServerSession } from '@/lib/auth/session';
import { listDrivers, listTripBundles, listVehicles } from '@/lib/data/repository';
import { PartnerFleetClient } from '@/app/partner/fleet/PartnerFleetClient';
import { hasPartnerIdentity } from '@/lib/auth/authorization';

export const dynamic = 'force-dynamic';

export default async function PartnerFleetPage() {
  const session = await getServerSession();
  if (!session || session.role !== 'partner' || !hasPartnerIdentity(session)) {
    redirect('/login?portal=partner&next=/partner/fleet');
  }
  const [vehicles, drivers, tripBundles] = await Promise.all([
    listVehicles({
      fleetId: session.fleetId,
      ownerPan: session.ownerPan,
      ownerPhone: session.ownerPhone || session.phone,
    }),
    session.fleetId || session.ownerPan
      ? listDrivers({ fleetId: session.fleetId, ownerPan: session.ownerPan })
      : Promise.resolve([]),
    listTripBundles({
      fleetId: session.fleetId,
      ownerPan: session.ownerPan,
      ownerPhone: session.ownerPhone || session.phone,
    }),
  ]);

  const myFleet = vehicles;
  const vehicleHistory = tripBundles
    .flatMap(({ trip, vehicle }) => vehicle ? [{
      vehicleId: vehicle.id,
      lrNumber: trip.lr_number,
      tripDate: trip.trip_date,
      driverName: trip.driver_name,
      origin: trip.origin_hub,
      destination: trip.destination_hub,
      status: trip.pod_status,
    }] : [])
    .sort((a, b) => b.tripDate.localeCompare(a.tripDate))
    .slice(0, 100);

  const first = myFleet[0];

  return (
    <PartnerFleetClient
      initialVehicles={myFleet}
      initialDrivers={drivers}
      vehicleHistory={vehicleHistory}
      ownerPan={session.ownerPan || ''}
      ownerName={session.displayName || first?.owner_name || 'Fleet Partner'}
      ownerPhone={session.ownerPhone || session.phone || ''}
      bankAccountNo={first?.bank_account_no || ''}
      bankIfsc={first?.bank_ifsc || ''}
    />
  );
}

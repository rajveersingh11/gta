import React from 'react';
import { getServerSession } from '@/lib/auth/session';
import { listDrivers, listVehicles } from '@/lib/data/repository';
import { PartnerFleetClient } from '@/app/partner/fleet/PartnerFleetClient';

export const dynamic = 'force-dynamic';

export default async function PartnerFleetPage() {
  const session = await getServerSession();
  const [vehicles, drivers] = await Promise.all([
    listVehicles(),
    listDrivers(session?.ownerPan),
  ]);

  const myFleet = session?.ownerPan
    ? vehicles.filter((v) => v.owner_pan === session.ownerPan)
    : vehicles;

  const first = myFleet[0];

  return (
    <PartnerFleetClient
      initialVehicles={myFleet}
      initialDrivers={drivers}
      ownerPan={session?.ownerPan || first?.owner_pan || 'ABFPS4512K'}
      ownerName={session?.displayName || first?.owner_name || 'Fleet Partner'}
      ownerPhone={session?.ownerPhone || session?.phone || first?.owner_phone || '+919811002233'}
      bankAccountNo={first?.bank_account_no || '50100234891234'}
      bankIfsc={first?.bank_ifsc || 'HDFC0001204'}
    />
  );
}

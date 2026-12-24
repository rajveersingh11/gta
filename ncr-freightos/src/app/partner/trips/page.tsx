import React from 'react';
import { redirect } from 'next/navigation';
import { getServerSession } from '@/lib/auth/session';
import { listDrivers, listTripBundles } from '@/lib/data/repository';
import { PartnerTripsClient } from '@/app/partner/trips/PartnerTripsClient';
import { hasPartnerIdentity } from '@/lib/auth/authorization';

export const dynamic = 'force-dynamic';

export default async function PartnerTripsPage() {
  const session = await getServerSession();
  if (!session || session.role !== 'partner' || !hasPartnerIdentity(session)) {
    redirect('/login?portal=partner&next=/partner/trips');
  }
  const [bundles, drivers] = await Promise.all([
    listTripBundles({
      fleetId: session.fleetId,
      ownerPan: session.ownerPan,
      ownerPhone: session.ownerPhone || session.phone,
    }),
    session.fleetId || session.ownerPan
      ? listDrivers({ fleetId: session.fleetId, ownerPan: session.ownerPan })
      : Promise.resolve([]),
  ]);
  const myTrips = bundles
    .filter((b) => Boolean(b.trip.vehicle_id))
    .map((b) => ({
      ...b,
      trip: {
        ...b.trip,
        pod_otp_code: undefined,
        pod_otp_attempts: undefined,
      },
    }));

  return (
    <PartnerTripsClient
      initialTrips={myTrips}
      initialDrivers={drivers}
      ownerPan={session.ownerPan || ''}
    />
  );
}

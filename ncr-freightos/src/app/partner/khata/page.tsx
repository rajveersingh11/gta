import React from 'react';
import { redirect } from 'next/navigation';
import { getServerSession } from '@/lib/auth/session';
import { listHaltingClaims, listTripBundles } from '@/lib/data/repository';
import { PartnerKhataClient } from '@/app/partner/khata/PartnerKhataClient';
import { hasPartnerIdentity } from '@/lib/auth/authorization';

export const dynamic = 'force-dynamic';

export default async function PartnerKhataPage() {
  const session = await getServerSession();
  if (!session || session.role !== 'partner' || !hasPartnerIdentity(session)) {
    redirect('/login?portal=partner&next=/partner/khata');
  }
  const [bundles, claims] = await Promise.all([
    listTripBundles({
      fleetId: session.fleetId,
      ownerPan: session.ownerPan,
      ownerPhone: session.ownerPhone || session.phone,
    }),
    listHaltingClaims({
      fleetId: session.fleetId,
      ownerPan: session.ownerPan,
    }),
  ]);

  return <PartnerKhataClient bundles={bundles} initialClaims={claims} />;
}

import React from 'react';
import { getServerSession } from '@/lib/auth/session';
import { listHaltingClaims, listTripBundles } from '@/lib/data/repository';
import { PartnerKhataClient } from '@/app/partner/khata/PartnerKhataClient';

export const dynamic = 'force-dynamic';

export default async function PartnerKhataPage() {
  const session = await getServerSession();
  const [bundles, claims] = await Promise.all([
    listTripBundles(session?.ownerPan ? { ownerPan: session.ownerPan } : undefined),
    listHaltingClaims({ ownerPan: session?.ownerPan }),
  ]);

  return <PartnerKhataClient bundles={bundles} initialClaims={claims} />;
}

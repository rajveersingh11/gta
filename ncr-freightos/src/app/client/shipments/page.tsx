import React from 'react';
import { redirect } from 'next/navigation';
import { getServerSession } from '@/lib/auth/session';
import { listTripBundles } from '@/lib/data/repository';
import { ClientShipmentsView } from '@/app/client/shipments/ClientShipmentsView';

export const dynamic = 'force-dynamic';

export default async function ClientShipmentsPage() {
  const session = await getServerSession();
  if (!session || session.role !== 'client' || !session.clientId) {
    redirect('/login?portal=client&next=/client/shipments');
  }
  const bundles = (await listTripBundles({ clientId: session.clientId })).map((b) => ({
    ...b,
    trip: {
      ...b.trip,
      driver_token: '',
    },
  }));

  return <ClientShipmentsView bundles={bundles} />;
}

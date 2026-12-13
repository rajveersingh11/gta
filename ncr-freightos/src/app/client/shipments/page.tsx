import React from 'react';
import { getServerSession } from '@/lib/auth/session';
import { listClients, listTripBundles } from '@/lib/data/repository';
import { ClientShipmentsView } from '@/app/client/shipments/ClientShipmentsView';

export const dynamic = 'force-dynamic';

export default async function ClientShipmentsPage() {
  const [session, clients] = await Promise.all([getServerSession(), listClients()]);
  const clientId = session?.clientId || clients[0]?.id;
  const bundles = await listTripBundles({ clientId });

  return <ClientShipmentsView bundles={bundles} />;
}

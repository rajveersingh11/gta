import React from 'react';
import { redirect } from 'next/navigation';
import {
  getClientById,
  listClientAccountChangeRequests,
  listTripBundles,
} from '@/lib/data/repository';
import { getServerSession } from '@/lib/auth/session';
import { ClientAccountChanges } from '@/app/client/account/ClientAccountChanges';

export const dynamic = 'force-dynamic';

export default async function ClientAccountPage() {
  const session = await getServerSession();
  if (!session || session.role !== 'client' || !session.clientId) {
    redirect('/login?portal=client&next=/client/account');
  }
  const [client, requests, bundles] = await Promise.all([
    getClientById(session.clientId),
    listClientAccountChangeRequests(session.clientId),
    listTripBundles({ clientId: session.clientId }),
  ]);
  if (!client) redirect('/login?portal=client&next=/client/account');
  return <ClientAccountChanges client={client} initialRequests={requests} bundles={bundles} />;
}

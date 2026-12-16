import React from 'react';
import { redirect } from 'next/navigation';
import { getServerSession } from '@/lib/auth/session';
import {
  getClientById,
  getFirmSettings,
  listTripBundles,
} from '@/lib/data/repository';
import { ClientVaultView } from '@/app/client/vault/ClientVaultView';

export const dynamic = 'force-dynamic';

export default async function ClientVaultPage() {
  const session = await getServerSession();
  if (!session || session.role !== 'client' || !session.clientId) {
    redirect('/login?portal=client&next=/client/vault');
  }
  const [client, firm, bundles] = await Promise.all([
    getClientById(session.clientId),
    getFirmSettings(),
    listTripBundles({ clientId: session.clientId }),
  ]);
  if (!client) redirect('/login?portal=client&next=/client/vault');

  return <ClientVaultView client={client} bundles={bundles} firm={firm} />;
}

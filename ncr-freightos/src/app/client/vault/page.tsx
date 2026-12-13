import React from 'react';
import { getServerSession } from '@/lib/auth/session';
import {
  getFirmSettings,
  listClients,
  listTripBundles,
} from '@/lib/data/repository';
import { ClientVaultView } from '@/app/client/vault/ClientVaultView';

export const dynamic = 'force-dynamic';

export default async function ClientVaultPage() {
  const [session, clients, firm] = await Promise.all([
    getServerSession(),
    listClients(),
    getFirmSettings(),
  ]);
  const client = clients.find((c) => c.id === session?.clientId) || clients[0];
  const bundles = await listTripBundles({ clientId: client?.id });

  return <ClientVaultView client={client} bundles={bundles} firm={firm} />;
}

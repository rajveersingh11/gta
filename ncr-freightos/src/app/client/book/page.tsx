import React from 'react';
import { getServerSession } from '@/lib/auth/session';
import { getFirmSettings, listClients } from '@/lib/data/repository';
import { ClientBookView } from '@/app/client/book/ClientBookView';

export const dynamic = 'force-dynamic';

export default async function ClientBookPage() {
  const [session, clients, firm] = await Promise.all([
    getServerSession(),
    listClients(),
    getFirmSettings(),
  ]);
  const client = clients.find((c) => c.id === session?.clientId) || clients[0];

  return <ClientBookView client={client} firm={firm} />;
}

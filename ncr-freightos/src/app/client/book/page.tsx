import React from 'react';
import { redirect } from 'next/navigation';
import { getServerSession } from '@/lib/auth/session';
import { getClientById, getFirmSettings, listTripBundles } from '@/lib/data/repository';
import { evaluateClientCreditGate } from '@/lib/utils/operations';
import { ClientBookView } from '@/app/client/book/ClientBookView';

export const dynamic = 'force-dynamic';

export default async function ClientBookPage() {
  const session = await getServerSession();
  if (!session || session.role !== 'client' || !session.clientId) {
    redirect('/login?portal=client&next=/client/book');
  }
  const [client, firm, bundles] = await Promise.all([
    getClientById(session.clientId),
    getFirmSettings(),
    listTripBundles({ clientId: session.clientId }),
  ]);
  if (!client) redirect('/login?portal=client&next=/client/book');
  const creditGate = evaluateClientCreditGate({ client, bundles });

  return <ClientBookView client={client} firm={firm} creditGate={creditGate} />;
}

import React from 'react';
import { redirect } from 'next/navigation';
import { getServerSession } from '@/lib/auth/session';
import { getClientById, getFirmSettings } from '@/lib/data/repository';
import { ClientBookView } from '@/app/client/book/ClientBookView';

export const dynamic = 'force-dynamic';

export default async function ClientBookPage() {
  const session = await getServerSession();
  if (!session || session.role !== 'client' || !session.clientId) {
    redirect('/login?portal=client&next=/client/book');
  }
  const [client, firm] = await Promise.all([
    getClientById(session.clientId),
    getFirmSettings(),
  ]);
  if (!client) redirect('/login?portal=client&next=/client/book');

  return <ClientBookView client={client} firm={firm} />;
}

import React from 'react';
import { redirect } from 'next/navigation';
import { getServerSession } from '@/lib/auth/session';
import {
  getClientById,
  getFirmSettings,
  listInvoiceDisputes,
  listTripBundles,
} from '@/lib/data/repository';
import { buildClientInvoiceRows } from '@/lib/billing/clientInvoices';
import { ClientInvoiceHistory } from '@/app/client/invoices/ClientInvoiceHistory';

export const dynamic = 'force-dynamic';

export default async function ClientInvoicesPage() {
  const session = await getServerSession();
  if (!session || session.role !== 'client' || !session.clientId) {
    redirect('/login?portal=client&next=/client/invoices');
  }
  const [client, firm, bundles, disputes] = await Promise.all([
    getClientById(session.clientId),
    getFirmSettings(),
    listTripBundles({ clientId: session.clientId }),
    listInvoiceDisputes({ clientId: session.clientId }),
  ]);
  if (!client) redirect('/login?portal=client&next=/client/invoices');

  const invoices = buildClientInvoiceRows(bundles, disputes);
  const generatedAt = new Date().toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
  });

  return (
    <ClientInvoiceHistory
      initialInvoices={invoices}
      client={{
        company_name: client.company_name,
        gstin: client.gstin,
        billing_address: client.billing_address,
      }}
      firm={firm}
      generatedAt={generatedAt}
    />
  );
}

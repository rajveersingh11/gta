import React from 'react';
import { redirect } from 'next/navigation';
import { getServerSession } from '@/lib/auth/session';
import { listTripBundles } from '@/lib/data/repository';
import { ClientInvoiceHistory, InvoiceHistoryRow } from '@/app/client/invoices/ClientInvoiceHistory';

export const dynamic = 'force-dynamic';

export default async function ClientInvoicesPage() {
  const session = await getServerSession();
  if (!session || session.role !== 'client' || !session.clientId) {
    redirect('/login?portal=client&next=/client/invoices');
  }
  const bundles = await listTripBundles({ clientId: session.clientId });
  const today = new Date().toISOString().slice(0, 10);
  const invoices: InvoiceHistoryRow[] = bundles.map((bundle) => {
    const balance = Math.max(0, Number(bundle.financials.client_pending));
    const dueDate = bundle.financials.due_date || null;
    return {
      tripId: bundle.trip.id,
      lrNumber: bundle.trip.lr_number,
      invoiceNumber: bundle.financials.invoice_no || '',
      invoiceDate: bundle.financials.invoice_date || '',
      dueDate,
      total: Number(bundle.financials.total_client_bill),
      received:
        Number(bundle.financials.client_adv_recd) +
        Number(bundle.financials.client_bal_recd),
      balance,
      status:
        balance <= 0
          ? 'PAID'
          : dueDate && dueDate < today
            ? 'OVERDUE'
            : 'OUTSTANDING',
      payments: bundle.payment_events
        .filter(
          (event) =>
            event.status === 'SUCCESS' &&
            (event.event_type === 'CLIENT_ADV_IN' || event.event_type === 'CLIENT_BAL_IN')
        )
        .map((event) => ({
          date: event.created_at,
          type: event.event_type === 'CLIENT_ADV_IN' ? 'Advance received' : 'Balance received',
          rail: event.rail,
          amount: Number(event.amount),
        }))
        .sort((a, b) => a.date.localeCompare(b.date)),
    };
  });
  return <ClientInvoiceHistory invoices={invoices} />;
}

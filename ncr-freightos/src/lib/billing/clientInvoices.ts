import { InvoiceDispute, TripBundle } from '@/types/freight';

export type ClientInvoiceStatus = 'PAID' | 'DISPUTED' | 'OVERDUE' | 'OUTSTANDING';

export interface ClientInvoiceRow {
  tripId: string;
  lrNumber: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string | null;
  total: number;
  received: number;
  balance: number;
  status: ClientInvoiceStatus;
  pendingPaymentsCount: number;
  dispute: {
    id: string;
    status: InvoiceDispute['status'];
    reason: string;
    resolutionNote: string | null;
    createdAt: string;
    resolvedAt: string | null;
  } | null;
  payments: Array<{
    date: string;
    type: string;
    rail: string;
    amount: number;
  }>;
}

export function buildClientInvoiceRows(
  bundles: TripBundle[],
  disputes: InvoiceDispute[],
  today = new Date().toISOString().slice(0, 10)
): ClientInvoiceRow[] {
  const disputeByTrip = new Map<string, InvoiceDispute>();
  for (const dispute of disputes) {
    const existing = disputeByTrip.get(dispute.trip_id);
    if (!existing) {
      disputeByTrip.set(dispute.trip_id, dispute);
      continue;
    }
    if (dispute.status === 'OPEN' && existing.status !== 'OPEN') {
      disputeByTrip.set(dispute.trip_id, dispute);
    } else if (
      dispute.status === existing.status &&
      dispute.created_at > existing.created_at
    ) {
      disputeByTrip.set(dispute.trip_id, dispute);
    }
  }

  return bundles.map((bundle) => {
    const balance = Math.max(0, Number(bundle.financials.client_pending));
    const dueDate = bundle.financials.due_date || null;
    const latestDispute = disputeByTrip.get(bundle.trip.id) || null;
    const clientEvents = bundle.payment_events.filter(
      (event) =>
        event.event_type === 'CLIENT_ADV_IN' || event.event_type === 'CLIENT_BAL_IN'
    );
    const pendingPaymentsCount = clientEvents.filter(
      (event) => event.status === 'PENDING'
    ).length;

    let status: ClientInvoiceStatus;
    if (latestDispute?.status === 'OPEN') {
      status = 'DISPUTED';
    } else if (balance <= 0) {
      status = 'PAID';
    } else if (dueDate && dueDate < today) {
      status = 'OVERDUE';
    } else {
      status = 'OUTSTANDING';
    }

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
      status,
      pendingPaymentsCount,
      dispute: latestDispute
        ? {
            id: latestDispute.id,
            status: latestDispute.status,
            reason: latestDispute.reason,
            resolutionNote: latestDispute.resolution_note || null,
            createdAt: latestDispute.created_at,
            resolvedAt: latestDispute.resolved_at || null,
          }
        : null,
      payments: clientEvents
        .filter((event) => event.status === 'SUCCESS')
        .map((event) => ({
          date: event.created_at,
          type:
            event.event_type === 'CLIENT_ADV_IN'
              ? 'Advance received'
              : 'Balance received',
          rail: event.rail,
          amount: Number(event.amount),
        }))
        .sort((a, b) => a.date.localeCompare(b.date)),
    };
  });
}

export function filterClientInvoiceRows(
  rows: ClientInvoiceRow[],
  filters: {
    q?: string | null;
    status?: string | null;
    from?: string | null;
    to?: string | null;
  }
): ClientInvoiceRow[] {
  const q = (filters.q || '').trim().toLowerCase();
  const status = (filters.status || '').trim().toUpperCase();
  const from = (filters.from || '').trim();
  const to = (filters.to || '').trim();

  return rows.filter((row) => {
    if (
      q &&
      !row.invoiceNumber.toLowerCase().includes(q) &&
      !row.lrNumber.toLowerCase().includes(q)
    ) {
      return false;
    }
    if (
      status &&
      ['PAID', 'DISPUTED', 'OVERDUE', 'OUTSTANDING'].includes(status) &&
      row.status !== status
    ) {
      return false;
    }
    if (from && row.invoiceDate && row.invoiceDate < from) {
      return false;
    }
    if (to && row.invoiceDate && row.invoiceDate > to) {
      return false;
    }
    return true;
  });
}

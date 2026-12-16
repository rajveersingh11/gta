'use client';

import React, { FormEvent, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  Download,
  FileDown,
  FileText,
  Search,
  X,
} from 'lucide-react';
import { Client, FirmSettings } from '@/types/freight';
import {
  ClientInvoiceRow,
  ClientInvoiceStatus,
} from '@/lib/billing/clientInvoices';
import { formatINR } from '@/lib/utils/compliance';
import { downloadClientStatementPdf } from '@/components/pdf/pdfDownload';
import { useToast } from '@/components/ui/ToastProvider';

export type InvoiceHistoryRow = ClientInvoiceRow;

function csvCell(value: string | number): string {
  const text = String(value).replace(/\0/g, '');
  const safeText = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safeText.replace(/"/g, '""')}"`;
}

function downloadCsv(filename: string, rows: string[][]) {
  const content = rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
  const url = URL.createObjectURL(
    new Blob([content], { type: 'text/csv;charset=utf-8' })
  );
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ClientInvoiceHistory({
  initialInvoices,
  client,
  firm,
  generatedAt,
}: {
  initialInvoices: ClientInvoiceRow[];
  client: Pick<Client, 'company_name' | 'gstin' | 'billing_address'>;
  firm: FirmSettings;
  generatedAt: string;
}) {
  const { pushToast } = useToast();
  const [invoices, setInvoices] = useState<ClientInvoiceRow[]>(initialInvoices);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ClientInvoiceStatus>('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [loading, setLoading] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);

  const [disputeTarget, setDisputeTarget] = useState<ClientInvoiceRow | null>(null);
  const [disputeReason, setDisputeReason] = useState('');
  const [disputeBusy, setDisputeBusy] = useState(false);
  const [disputeError, setDisputeError] = useState('');

  async function applyFilters(next?: {
    q?: string;
    status?: 'ALL' | ClientInvoiceStatus;
    from?: string;
    to?: string;
  }) {
    const q = next?.q ?? query;
    const status = next?.status ?? statusFilter;
    const from = next?.from ?? fromDate;
    const to = next?.to ?? toDate;
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (status !== 'ALL') params.set('status', status);
    if (from) params.set('from', from);
    if (to) params.set('to', to);

    setLoading(true);
    try {
      const res = await fetch(`/api/client/invoices?${params.toString()}`, {
        cache: 'no-store',
      });
      const body = (await res.json()) as {
        invoices?: ClientInvoiceRow[];
        error?: string;
      };
      if (!res.ok || !body.invoices) {
        throw new Error(body.error || 'Unable to filter invoices.');
      }
      setInvoices(body.invoices);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Unable to refresh invoices.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleFilterSubmit(e: FormEvent) {
    e.preventDefault();
    await applyFilters();
  }

  async function handleStatementPdf() {
    setPdfBusy(true);
    try {
      const parts: string[] = [];
      if (statusFilter !== 'ALL') parts.push(`Status: ${statusFilter}`);
      if (fromDate) parts.push(`From: ${fromDate}`);
      if (toDate) parts.push(`To: ${toDate}`);
      if (query.trim()) parts.push(`Search: ${query.trim()}`);
      await downloadClientStatementPdf({
        firm,
        client,
        invoices,
        generatedAt,
        filterLabel: parts.length ? parts.join(' | ') : 'All invoices',
      });
      pushToast('Consolidated statement PDF downloaded.', 'success');
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Unable to generate PDF statement.',
        'error'
      );
    } finally {
      setPdfBusy(false);
    }
  }

  async function submitDispute(e: FormEvent) {
    e.preventDefault();
    if (!disputeTarget) return;
    setDisputeBusy(true);
    setDisputeError('');
    try {
      const res = await fetch('/api/client/invoices/dispute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tripId: disputeTarget.tripId,
          reason: disputeReason,
        }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error || 'Unable to raise dispute.');
      pushToast(`Dispute submitted for ${disputeTarget.lrNumber}.`, 'success');
      setDisputeTarget(null);
      setDisputeReason('');
      await applyFilters();
    } catch (err) {
      setDisputeError(
        err instanceof Error ? err.message : 'Unable to submit dispute.'
      );
    } finally {
      setDisputeBusy(false);
    }
  }

  const payments = invoices.flatMap((invoice) =>
    invoice.payments.map((payment) => ({
      ...payment,
      lrNumber: invoice.lrNumber,
      invoiceNumber: invoice.invoiceNumber,
    }))
  );
  const totalOutstanding = invoices.reduce((sum, inv) => sum + inv.balance, 0);
  const overdueCount = invoices.filter((inv) => inv.status === 'OVERDUE').length;
  const disputedCount = invoices.filter((inv) => inv.status === 'DISPUTED').length;
  const pendingPaymentsCount = invoices.reduce(
    (sum, inv) => sum + inv.pendingPaymentsCount,
    0
  );

  const invoiceCsv = [
    [
      'Invoice number',
      'LR number',
      'Invoice date',
      'Due date',
      'Billed',
      'Received',
      'Outstanding',
      'Pending payments',
      'Status',
    ],
    ...invoices.map((invoice) => [
      invoice.invoiceNumber,
      invoice.lrNumber,
      invoice.invoiceDate,
      invoice.dueDate || '',
      invoice.total.toFixed(2),
      invoice.received.toFixed(2),
      invoice.balance.toFixed(2),
      String(invoice.pendingPaymentsCount),
      invoice.status,
    ]),
  ];

  const paymentCsv = [
    ['Invoice number', 'LR number', 'Payment date', 'Payment type', 'Payment rail', 'Amount'],
    ...payments.map((payment) => [
      payment.invoiceNumber,
      payment.lrNumber,
      payment.date,
      payment.type,
      payment.rail,
      payment.amount.toFixed(2),
    ]),
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#24211f]">
            Invoices &amp; payments
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            Reconciled client-side billing ledger, dispute status, and consolidated statements.{' '}
            <Link href="/client/vault" className="font-semibold text-[#a83b27] underline">
              Download individual RCM Invoice PDFs in Vault
            </Link>
            .
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={pdfBusy || invoices.length === 0}
            onClick={handleStatementPdf}
            className="inline-flex items-center gap-2 rounded-lg bg-[#e85d3f] px-3 py-2 text-xs font-bold text-white hover:bg-[#d14f33] disabled:opacity-50"
          >
            <FileDown className="h-4 w-4" />
            {pdfBusy ? 'Building PDF...' : 'Statement PDF'}
          </button>
          <button
            type="button"
            onClick={() => downloadCsv('client-invoices.csv', invoiceCsv)}
            className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-bold text-stone-800"
          >
            <Download className="h-4 w-4" /> Invoice CSV
          </button>
          <button
            type="button"
            onClick={() => downloadCsv('client-payments.csv', paymentCsv)}
            className="inline-flex items-center gap-2 rounded-lg bg-[#24211f] px-3 py-2 text-xs font-bold text-white"
          >
            <Download className="h-4 w-4" /> Payment CSV
          </button>
        </div>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-stone-200 bg-white p-4">
          <div className="text-[10px] font-bold uppercase text-stone-500">Invoices</div>
          <div className="mt-1 text-xl font-extrabold text-[#24211f]">
            {invoices.length}
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-4">
          <div className="text-[10px] font-bold uppercase text-stone-500">
            Outstanding
          </div>
          <div className="mt-1 font-mono text-xl font-extrabold text-[#24211f]">
            {formatINR(totalOutstanding)}
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-4">
          <div className="text-[10px] font-bold uppercase text-stone-500">
            Overdue / Disputed
          </div>
          <div className="mt-1 text-xl font-extrabold text-[#24211f]">
            <span className={overdueCount ? 'text-red-700' : 'text-emerald-700'}>
              {overdueCount}
            </span>
            <span className="mx-1.5 text-stone-300">/</span>
            <span className={disputedCount ? 'text-amber-700' : 'text-stone-600'}>
              {disputedCount}
            </span>
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-4">
          <div className="text-[10px] font-bold uppercase text-stone-500">
            Pending Payments
          </div>
          <div
            className={`mt-1 text-xl font-extrabold ${
              pendingPaymentsCount ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {pendingPaymentsCount}
          </div>
        </div>
      </div>

      <form
        onSubmit={handleFilterSubmit}
        className="grid gap-3 rounded-2xl border border-stone-200 bg-white p-4 text-xs sm:grid-cols-2 lg:grid-cols-5"
      >
        <label className="space-y-1 font-semibold text-stone-700 lg:col-span-2">
          Search Invoice / LR
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-stone-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="INV/26-27/0001 or GTA/26-27/0001"
              className="w-full rounded-lg border border-stone-300 py-2 pl-8 pr-3 text-xs font-normal"
            />
          </div>
        </label>
        <label className="space-y-1 font-semibold text-stone-700">
          Status
          <select
            value={statusFilter}
            onChange={(e) => {
              const nextStatus = e.target.value as 'ALL' | ClientInvoiceStatus;
              setStatusFilter(nextStatus);
              void applyFilters({ status: nextStatus });
            }}
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs font-normal"
          >
            <option value="ALL">All Statuses</option>
            <option value="OUTSTANDING">Outstanding</option>
            <option value="OVERDUE">Overdue</option>
            <option value="DISPUTED">Disputed</option>
            <option value="PAID">Paid</option>
          </select>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1 font-semibold text-stone-700">
            From
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-2 py-2 text-xs font-normal"
            />
          </label>
          <label className="space-y-1 font-semibold text-stone-700">
            To
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-2 py-2 text-xs font-normal"
            />
          </label>
        </div>
        <div className="flex items-end gap-2">
          <button
            type="submit"
            disabled={loading}
            className="flex-1 rounded-lg bg-[#24211f] px-3 py-2 font-bold text-white disabled:opacity-50"
          >
            {loading ? 'Filtering...' : 'Apply'}
          </button>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setStatusFilter('ALL');
              setFromDate('');
              setToDate('');
              void applyFilters({ q: '', status: 'ALL', from: '', to: '' });
            }}
            className="rounded-lg border border-stone-300 px-3 py-2 font-semibold text-stone-700"
          >
            Reset
          </button>
        </div>
      </form>

      <p className="font-mono text-[10px] font-semibold uppercase text-stone-500 md:hidden">
        Swipe table horizontally to see all billing columns ↔
      </p>
      <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white shadow-sm">
        <table className="w-full min-w-[960px] text-left text-xs">
          <thead className="bg-stone-100 text-[10px] uppercase text-stone-600">
            <tr>
              <th className="px-4 py-3">Invoice / LR</th>
              <th className="px-4 py-3">Invoice date</th>
              <th className="px-4 py-3">Due date</th>
              <th className="px-4 py-3 text-right">Billed</th>
              <th className="px-4 py-3 text-right">Received</th>
              <th className="px-4 py-3 text-right">Balance</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {invoices.map((invoice) => (
              <React.Fragment key={invoice.tripId}>
                <tr>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2 font-bold text-[#24211f]">
                      <FileText className="h-4 w-4 text-[#e85d3f]" />
                      {invoice.invoiceNumber || 'Not issued'}
                    </div>
                    <div className="mt-1 font-mono text-[10px] text-stone-500">
                      {invoice.lrNumber}
                    </div>
                  </td>
                  <td className="px-4 py-3">{invoice.invoiceDate || '-'}</td>
                  <td className="px-4 py-3">{invoice.dueDate || '-'}</td>
                  <td className="px-4 py-3 text-right font-mono">
                    {formatINR(invoice.total)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono">
                    {formatINR(invoice.received)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-bold">
                    {formatINR(invoice.balance)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${
                          invoice.status === 'PAID'
                            ? 'bg-emerald-100 text-emerald-800'
                            : invoice.status === 'DISPUTED'
                              ? 'bg-orange-100 text-orange-900'
                              : invoice.status === 'OVERDUE'
                                ? 'bg-red-100 text-red-800'
                                : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {invoice.status}
                      </span>
                      {invoice.pendingPaymentsCount > 0 && (
                        <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-800">
                          {invoice.pendingPaymentsCount} PENDING
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {invoice.dispute?.status === 'OPEN' ? (
                      <span className="text-[11px] font-semibold text-orange-800">
                        Under review
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setDisputeTarget(invoice);
                          setDisputeReason('');
                          setDisputeError('');
                        }}
                        className="inline-flex min-h-[34px] items-center rounded-lg border border-stone-300 px-3 py-1.5 text-[11px] font-semibold text-stone-700 hover:border-[#e85d3f] hover:text-[#24211f]"
                      >
                        Raise Dispute
                      </button>
                    )}
                  </td>
                </tr>
                {(invoice.payments.length > 0 || invoice.dispute) && (
                  <tr>
                    <td colSpan={8} className="space-y-2 px-4 pb-3 pt-0">
                      {invoice.dispute && (
                        <div className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 text-[11px] text-orange-950">
                          <div className="flex items-start gap-2">
                            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#e85d3f]" />
                            <div>
                              <span className="font-bold">
                                Dispute ({invoice.dispute.status}):
                              </span>{' '}
                              {invoice.dispute.reason}
                              {invoice.dispute.resolutionNote && (
                                <span className="block text-stone-700">
                                  Accounts desk note: {invoice.dispute.resolutionNote}
                                </span>
                              )}
                            </div>
                          </div>
                          <span className="font-mono text-[10px] text-stone-600">
                            {new Date(invoice.dispute.createdAt).toLocaleString(
                              'en-IN',
                              { timeZone: 'Asia/Kolkata' }
                            )}
                          </span>
                        </div>
                      )}
                      {invoice.payments.length > 0 && (
                        <details>
                          <summary className="cursor-pointer text-[11px] font-semibold text-stone-600">
                            {invoice.payments.length} successful payment
                            {invoice.payments.length === 1 ? '' : 's'}
                          </summary>
                          <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                            {invoice.payments.map((payment, index) => (
                              <div
                                key={`${payment.date}-${index}`}
                                className="rounded-lg bg-stone-50 p-2.5 text-[11px]"
                              >
                                <div className="flex justify-between gap-2 font-bold text-stone-800">
                                  <span>{payment.type}</span>
                                  <span className="font-mono">
                                    {formatINR(payment.amount)}
                                  </span>
                                </div>
                                <div className="mt-1 text-stone-500">
                                  {new Date(payment.date).toLocaleString('en-IN', {
                                    timeZone: 'Asia/Kolkata',
                                  })}{' '}
                                  · {payment.rail}
                                </div>
                              </div>
                            ))}
                          </div>
                        </details>
                      )}
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
            {invoices.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-stone-500">
                  No invoice records match the current filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-stone-500">
        Payment rows include only reconciled client-side ledger entries; supplier payouts and private banking references are never shown.
      </p>

      {disputeTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="dispute-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 p-4"
        >
          <form
            onSubmit={submitDispute}
            className="w-full max-w-md space-y-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-md"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2
                  id="dispute-modal-title"
                  className="text-base font-extrabold text-[#24211f]"
                >
                  Raise Invoice Dispute
                </h2>
                <p className="mt-0.5 font-mono text-xs text-stone-500">
                  {disputeTarget.invoiceNumber || 'Not issued'} •{' '}
                  {disputeTarget.lrNumber}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close dispute dialog"
                onClick={() => setDisputeTarget(null)}
                className="rounded-lg p-1 text-stone-500 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <label className="block space-y-1 text-xs font-semibold text-stone-700">
              Explain the billing discrepancy (10–500 characters)
              <textarea
                required
                minLength={10}
                maxLength={500}
                rows={4}
                value={disputeReason}
                onChange={(e) => setDisputeReason(e.target.value)}
                placeholder="e.g. Halting detention hours billed do not match gate stamp time."
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-normal"
              />
            </label>
            {disputeError && (
              <p role="alert" className="text-xs font-semibold text-red-700">
                {disputeError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDisputeTarget(null)}
                className="rounded-lg border border-stone-300 px-3.5 py-2 text-xs font-semibold text-stone-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={disputeBusy}
                className="rounded-lg bg-[#e85d3f] px-4 py-2 text-xs font-bold text-white hover:bg-[#d14f33] disabled:opacity-50"
              >
                {disputeBusy ? 'Submitting...' : 'Submit Dispute'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

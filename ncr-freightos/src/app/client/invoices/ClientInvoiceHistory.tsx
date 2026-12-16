'use client';

import React from 'react';
import { Download, FileText } from 'lucide-react';
import { formatINR } from '@/lib/utils/compliance';

export interface InvoiceHistoryRow {
  tripId: string;
  lrNumber: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string | null;
  total: number;
  received: number;
  balance: number;
  status: 'PAID' | 'OVERDUE' | 'OUTSTANDING';
  payments: Array<{
    date: string;
    type: string;
    rail: string;
    amount: number;
  }>;
}

function csvCell(value: string | number): string {
  const text = String(value).replace(/\0/g, '');
  const safeText = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safeText.replace(/"/g, '""')}"`;
}

function downloadCsv(filename: string, rows: string[][]) {
  const content = rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ClientInvoiceHistory({ invoices }: { invoices: InvoiceHistoryRow[] }) {
  const payments = invoices.flatMap((invoice) =>
    invoice.payments.map((payment) => ({
      ...payment,
      lrNumber: invoice.lrNumber,
      invoiceNumber: invoice.invoiceNumber,
    }))
  );
  const totalOutstanding = invoices.reduce((sum, invoice) => sum + invoice.balance, 0);
  const overdueCount = invoices.filter((invoice) => invoice.status === 'OVERDUE').length;
  const invoiceCsv = [
    ['Invoice number', 'LR number', 'Invoice date', 'Due date', 'Billed', 'Received', 'Outstanding', 'Status'],
    ...invoices.map((invoice) => [
      invoice.invoiceNumber,
      invoice.lrNumber,
      invoice.invoiceDate,
      invoice.dueDate || '',
      invoice.total.toFixed(2),
      invoice.received.toFixed(2),
      invoice.balance.toFixed(2),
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
          <h1 className="text-2xl font-extrabold text-[#24211f]">Invoices &amp; payments</h1>
          <p className="mt-1 text-sm text-stone-600">
            Invoice balances and successful client payments from the reconciled ledger.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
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

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-stone-200 bg-white p-4">
          <div className="text-[10px] font-bold uppercase text-stone-500">Invoices</div>
          <div className="mt-1 text-xl font-extrabold text-[#24211f]">{invoices.length}</div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-4">
          <div className="text-[10px] font-bold uppercase text-stone-500">Outstanding</div>
          <div className="mt-1 font-mono text-xl font-extrabold text-[#24211f]">{formatINR(totalOutstanding)}</div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-4">
          <div className="text-[10px] font-bold uppercase text-stone-500">Overdue invoices</div>
          <div className={`mt-1 text-xl font-extrabold ${overdueCount ? 'text-red-700' : 'text-emerald-700'}`}>
            {overdueCount}
          </div>
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white shadow-sm">
        <table className="w-full min-w-[900px] text-left text-xs">
          <thead className="bg-stone-100 text-[10px] uppercase text-stone-600">
            <tr>
              <th className="px-4 py-3">Invoice / LR</th>
              <th className="px-4 py-3">Invoice date</th>
              <th className="px-4 py-3">Due date</th>
              <th className="px-4 py-3 text-right">Billed</th>
              <th className="px-4 py-3 text-right">Received</th>
              <th className="px-4 py-3 text-right">Balance</th>
              <th className="px-4 py-3">Status</th>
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
                    <div className="mt-1 font-mono text-[10px] text-stone-500">{invoice.lrNumber}</div>
                  </td>
                  <td className="px-4 py-3">{invoice.invoiceDate || '-'}</td>
                  <td className="px-4 py-3">{invoice.dueDate || '-'}</td>
                  <td className="px-4 py-3 text-right font-mono">{formatINR(invoice.total)}</td>
                  <td className="px-4 py-3 text-right font-mono">{formatINR(invoice.received)}</td>
                  <td className="px-4 py-3 text-right font-mono font-bold">{formatINR(invoice.balance)}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${
                      invoice.status === 'PAID'
                        ? 'bg-emerald-100 text-emerald-800'
                        : invoice.status === 'OVERDUE'
                          ? 'bg-red-100 text-red-800'
                          : 'bg-amber-100 text-amber-800'
                    }`}>
                      {invoice.status}
                    </span>
                  </td>
                </tr>
                {invoice.payments.length > 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 pb-3 pt-0">
                      <details>
                        <summary className="cursor-pointer text-[11px] font-semibold text-stone-600">
                          {invoice.payments.length} successful payment{invoice.payments.length === 1 ? '' : 's'}
                        </summary>
                        <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                          {invoice.payments.map((payment, index) => (
                            <div key={`${payment.date}-${index}`} className="rounded-lg bg-stone-50 p-2.5 text-[11px]">
                              <div className="flex justify-between gap-2 font-bold text-stone-800">
                                <span>{payment.type}</span>
                                <span className="font-mono">{formatINR(payment.amount)}</span>
                              </div>
                              <div className="mt-1 text-stone-500">
                                {new Date(payment.date).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} · {payment.rail}
                              </div>
                            </div>
                          ))}
                        </div>
                      </details>
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
            {invoices.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-stone-500">
                  No invoice records are available.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-stone-500">
        Payment rows include only successful client-side ledger entries; supplier payouts and private banking references are not shown.
      </p>
    </div>
  );
}

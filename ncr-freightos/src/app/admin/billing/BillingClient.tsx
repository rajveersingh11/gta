'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Share2,
} from 'lucide-react';
import { Client, FirmSettings, TripBundle } from '@/types/freight';
import {
  amountInIndianWords,
  formatINR,
  formatWhatsAppUrl,
} from '@/lib/utils/compliance';
import {
  downloadLorryReceiptPdf,
  downloadRcmInvoicePdf,
  downloadTdsDeclarationPdf,
} from '@/components/pdf/pdfDownload';
import { PodStatusBadge } from '@/components/ui/StatusBadge';

const TODAY_ISO = new Date().toISOString().slice(0, 10);

export function BillingClient({
  bundles,
  clients,
  firm,
}: {
  bundles: TripBundle[];
  clients: Client[];
  firm: FirmSettings;
}) {
  const [selectedMonth, setSelectedMonth] = useState('all');
  const [selectedClientId, setSelectedClientId] = useState(clients[0]?.id || '');
  const [previewTripId, setPreviewTripId] = useState(bundles[0]?.trip.id || '');

  const selectedClient = clients.find((c) => c.id === selectedClientId) || null;
  const previewBundle =
    bundles.find((b) => b.trip.id === previewTripId) || bundles[0] || null;
  const overdueBundles = bundles.filter((b) => {
    if (b.financials.client_pending <= 0) return false;
    if (!b.financials.due_date) return false;
    return b.financials.due_date < TODAY_ISO;
  });
  const overdueAmount = overdueBundles.reduce(
    (sum, b) => sum + Math.max(0, b.financials.client_pending),
    0
  );

  function buildWhatsAppShare(b: TripBundle): string {
    const msg = `Namaste ${b.client.dispatch_contact || 'Sir'},\n\nLR & Dispatch Confirmation (${firm.trade_name}):\n• LR No: ${b.trip.lr_number}\n• Route: ${b.trip.origin_hub} -> ${b.trip.destination_hub}\n• Vehicle: ${b.vehicle?.vehicle_number || 'Assigned'} (${b.vehicle?.vehicle_type || 'Closed'})\n• Bolt Seal: ${b.trip.bolt_seal_number || 'Pending'}\n• E-Way Bill: ${b.trip.eway_bill_no || 'Part-B Pending'}\n• Total Freight (5% RCM): ${formatINR(b.financials.total_client_bill)}\n• 80% Advance on Gate-Out (base freight): ${formatINR(Math.round(b.financials.client_freight * 0.8))}\n\n0% TDS Exempt u/s 393(4).`;
    return formatWhatsAppUrl(b.client.dispatch_whatsapp, msg);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#24211f]">
          CGST Rule 54(3) LR, 5% RCM Billing &amp; GSTR-1 Export
        </h1>
        <p className="text-xs text-stone-600">
          Zero-server browser PDFs + CA-ready monthly GSTR-1 Table 4B CSV. Click any trip to
          preview its statutory particulars before downloading.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-stone-200 bg-white p-4">
          <div className="text-[11px] font-bold uppercase text-stone-500">Overdue Receivables</div>
          <div className="mt-1 font-mono text-xl font-extrabold text-rose-700">
            {formatINR(overdueAmount)}
          </div>
          <div className="mt-1 text-xs text-stone-500">{overdueBundles.length} invoice(s)</div>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-4">
          <div className="text-[11px] font-bold uppercase text-stone-500">Pending Reconciliation</div>
          <div className="mt-1 font-mono text-xl font-extrabold text-amber-700">
            {bundles.filter((b) => b.financials.client_pending > 0).length}
          </div>
          <div className="mt-1 text-xs text-stone-500">Trips with outstanding client value</div>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-4">
          <div className="text-[11px] font-bold uppercase text-stone-500">Fully Reconciled</div>
          <div className="mt-1 font-mono text-xl font-extrabold text-emerald-700">
            {bundles.filter((b) => b.financials.client_pending <= 0).length}
          </div>
          <div className="mt-1 text-xs text-stone-500">Trips with no client balance</div>
        </div>
      </div>

      {/* GSTR-1 & 0% TDS Declaration Tooling */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
          <h2 className="flex items-center gap-2 text-sm font-bold text-[#24211f]">
            <FileSpreadsheet className="h-4 w-4 shrink-0 text-[#e85d3f]" />
            <span>Monthly CA Compliance Export (GSTR-1 Table 4B)</span>
          </h2>
          <p className="mt-1 text-xs text-stone-600">
            Exports all 5% RCM invoices with recipient GSTIN, SAC {firm.sac_code}, and taxable
            value so factory clients&apos; GSTR-2B auto-populates cleanly.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="w-full min-w-0 rounded-lg border border-stone-300 px-3 py-2 font-mono text-xs sm:w-auto"
            >
              <option value="all">All Periods (FY 2026–27)</option>
              <option value="2026-12">December 2026 (2026-12)</option>
              <option value="2026-11">November 2026 (2026-11)</option>
            </select>
            <a
              href={`/api/reports/gstr1?format=b2b&month=${encodeURIComponent(selectedMonth || 'all')}`}
              className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#24211f] px-4 py-2 text-xs font-bold text-white hover:bg-stone-800 sm:w-auto"
            >
              <Download className="h-3.5 w-3.5 shrink-0 text-[#f4d06f]" /> Download B2B CSV
            </a>
            <a
              href={`/api/reports/gstr1?format=hsn&month=${encodeURIComponent(selectedMonth || 'all')}`}
              className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-bold text-[#24211f] hover:bg-stone-50 sm:w-auto"
            >
              <Download className="h-3.5 w-3.5 shrink-0 text-[#e85d3f]" /> Table 12 HSN/SAC CSV
            </a>
          </div>
        </div>

        <div className="min-w-0 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
          <h2 className="flex items-center gap-2 text-sm font-bold text-[#24211f]">
            <FileText className="h-4 w-4 shrink-0 text-[#e85d3f]" />
            <span>0% TDS Declaration Generator (Sec 393(4) / 194C(6))</span>
          </h2>
          <p className="mt-1 text-xs text-stone-600">
            Generate a client-addressed 0% TDS exemption certificate on your letterhead (0 owned
            trucks; PAN: <span className="font-mono">{firm.pan}</span>).
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <select
              value={selectedClientId}
              onChange={(e) => setSelectedClientId(e.target.value)}
              className="w-full min-w-0 flex-1 rounded-lg border border-stone-300 px-3 py-2 text-xs"
            >
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.company_name} ({c.gstin})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => downloadTdsDeclarationPdf(firm, selectedClient)}
              className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#e85d3f] px-4 py-2 text-xs font-bold text-white hover:bg-[#d14c30] sm:w-auto"
            >
              <Download className="h-3.5 w-3.5 shrink-0" /> 0% TDS PDF
            </button>
          </div>
        </div>
      </div>

      {/* Split View: Trip Selector + Live Statutory Preview */}
      <div className="grid gap-6 lg:grid-cols-5">
        <div className="min-w-0 lg:col-span-3 rounded-2xl border border-stone-200 bg-white shadow-sm">
          <div className="border-b border-stone-200 px-5 py-3.5">
            <h2 className="text-sm font-bold text-[#24211f]">
              Trip Consignment Notes (4-Copy LR) &amp; 5% RCM Freight Invoices
            </h2>
          </div>
          <div className="divide-y divide-stone-200">
            {bundles.map((b) => {
              const selected = previewBundle?.trip.id === b.trip.id;
              return (
                <div
                  key={b.trip.id}
                  onClick={() => setPreviewTripId(b.trip.id)}
                  className={`cursor-pointer px-5 py-4 transition ${
                    selected ? 'bg-amber-50/60' : 'hover:bg-stone-50'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-extrabold text-[#24211f]">
                          {b.trip.lr_number}
                        </span>
                        <span className="rounded bg-stone-100 px-2 py-0.5 font-mono text-[11px] font-semibold">
                          {b.financials.invoice_no || 'Draft Inv'}
                        </span>
                        <PodStatusBadge status={b.trip.pod_status} />
                      </div>
                      <div className="mt-1 text-xs text-stone-700">
                        <strong>{b.client.company_name}</strong> ({b.client.gstin}) •{' '}
                        {b.trip.origin_hub} → {b.trip.destination_hub}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-stone-500">
                        Bill: {formatINR(b.financials.total_client_bill)} | Recd:{' '}
                        {formatINR(
                          b.financials.client_adv_recd + b.financials.client_bal_recd
                        )}{' '}
                        | Bal: {formatINR(b.financials.client_pending)}
                      </div>
                    </div>

                    <div
                      className="flex flex-wrap gap-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => downloadLorryReceiptPdf(b, firm, true)}
                        className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-[11px] font-bold hover:bg-stone-100"
                      >
                        <FileText className="h-3.5 w-3.5 text-[#e85d3f]" /> 4-Copy LR
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadRcmInvoicePdf(b, firm)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#24211f] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-stone-800"
                      >
                        <Download className="h-3.5 w-3.5 text-[#f4d06f]" /> RCM Inv
                      </button>
                      <a
                        href={buildWhatsAppShare(b)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                      >
                        <Share2 className="h-3.5 w-3.5" /> WA
                      </a>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Live On-Screen Invoice & Rule 54(3) Preview */}
        {previewBundle && (
          <div className="lg:col-span-2 rounded-2xl border border-stone-300 bg-white p-5 shadow-sm text-xs">
            <div className="border-b-2 border-[#24211f] pb-3 text-center">
              <div className="font-extrabold text-sm text-[#24211f]">
                {firm.trade_name}
              </div>
              <div className="font-mono text-[10px] text-stone-500">
                GSTIN: {firm.gstin} • PAN: {firm.pan}
              </div>
              <div className="mt-1.5 rounded bg-[#24211f] py-1 font-mono text-[10px] font-bold text-[#f4d06f]">
                CGST RULE 54(3) RCM INVOICE PREVIEW
              </div>
            </div>

            <div className="mt-3 space-y-2 border-b border-stone-200 pb-3">
              <div className="flex justify-between">
                <span className="text-stone-500">Invoice / LR:</span>
                <span className="font-mono font-bold">
                  {previewBundle.financials.invoice_no || 'Draft'} /{' '}
                  {previewBundle.trip.lr_number}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-500">Recipient (5% RCM):</span>
                <span className="font-semibold text-right">
                  {previewBundle.client.company_name}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-500">Recipient GSTIN:</span>
                <span className="font-mono">{previewBundle.client.gstin}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-500">Vehicle / Seal:</span>
                <span className="font-mono">
                  {previewBundle.vehicle?.vehicle_number || '-'} •{' '}
                  {previewBundle.trip.bolt_seal_number || '-'}
                </span>
              </div>
            </div>

            <div className="mt-3 space-y-1.5 rounded-xl bg-stone-50 p-3 font-mono">
              <div className="flex justify-between">
                <span>Freight (SAC {firm.sac_code}):</span>
                <span>{formatINR(previewBundle.financials.client_freight)}</span>
              </div>
              {previewBundle.financials.client_halting > 0 && (
                <div className="flex justify-between">
                  <span>Halting / Detention:</span>
                  <span>{formatINR(previewBundle.financials.client_halting)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-stone-200 pt-1.5 font-bold">
                <span>Taxable Value:</span>
                <span>{formatINR(previewBundle.financials.total_client_bill)}</span>
              </div>
              <div className="flex justify-between text-emerald-700">
                <span>GST (5% RCM by Client):</span>
                <span>₹0.00</span>
              </div>
              <div className="flex justify-between text-stone-600">
                <span>Less Advance Received:</span>
                <span>
                  -
                  {formatINR(
                    previewBundle.financials.client_adv_recd +
                      previewBundle.financials.client_bal_recd
                  )}
                </span>
              </div>
              <div className="flex justify-between border-t border-stone-300 pt-1.5 text-sm font-extrabold text-[#e85d3f]">
                <span>Net Balance Payable:</span>
                <span>{formatINR(previewBundle.financials.client_pending)}</span>
              </div>
            </div>

            <div className="mt-3 rounded-lg bg-stone-100 p-2.5 text-[11px] text-stone-700">
              <strong>In Words:</strong>{' '}
              {amountInIndianWords(previewBundle.financials.client_pending)}
            </div>

            <div className="mt-3 flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" />
              0% TDS Exempt u/s 393(4) • No ITC Availed by GTA
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

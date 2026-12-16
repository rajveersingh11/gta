'use client';

import React from 'react';
import { CheckCircle2, Clock, Download, FileCheck2, FileText } from 'lucide-react';
import { Client, FirmSettings, TripBundle } from '@/types/freight';
import { VENDOR_ONBOARDING_DOCS } from '@/lib/constants/rateCard';
import { formatINR } from '@/lib/utils/compliance';
import {
  downloadLorryReceiptPdf,
  downloadRcmInvoicePdf,
  downloadTdsDeclarationPdf,
} from '@/components/pdf/pdfDownload';

export function ClientVaultView({
  client,
  bundles,
  firm,
}: {
  client: Client;
  bundles: TripBundle[];
  firm: FirmSettings;
}) {
  const staticDocUrls: Record<number, string | null | undefined> = {
    1: firm.doc_gst_reg06_url,
    2: firm.doc_pan_card_url,
    3: firm.doc_cancelled_cheque_url,
    4: firm.doc_udyam_cert_url,
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#24211f]">
          5% RCM Invoices, LRs &amp; 5-Document Vendor Compliance Vault
        </h1>
        <p className="text-xs text-stone-600">
          Audit-ready CGST Rule 54(3) LRs, 5% RCM Freight Invoices, and Section 393(4) 0% TDS
          onboarding packet for {client.company_name}.
        </p>
      </div>

      {/* 5-Document Vendor Onboarding Packet */}
      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 pb-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-[#24211f]">
              <FileCheck2 className="h-4 w-4 text-[#e85d3f]" />
              5-Document Factory Vendor Onboarding Packet ({firm.trade_name})
            </h2>
            <p className="text-xs text-stone-500">
              GSTIN: {firm.gstin} • PAN: {firm.pan} • Udyam: {firm.udyam_no} • Bank:{' '}
              {firm.bank_account_no} ({firm.bank_ifsc})
            </p>
          </div>
          <button
            type="button"
            onClick={() => downloadTdsDeclarationPdf(firm, client)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#e85d3f] px-4 py-2 text-xs font-bold text-white hover:bg-[#d14c30]"
          >
            <Download className="h-3.5 w-3.5" /> Doc #5: 0% TDS Declaration PDF
          </button>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {VENDOR_ONBOARDING_DOCS.map((doc) => {
            const signedUrl = staticDocUrls[doc.number];
            const isDynamicTds = doc.number === 5;
            return (
              <div
                key={doc.number}
                className="flex flex-col justify-between rounded-xl border border-stone-200 bg-stone-50 p-3.5 text-xs"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-bold text-[#24211f]">
                      {doc.number}. {doc.name}
                    </span>
                    {isDynamicTds || signedUrl ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-800">
                        <CheckCircle2 className="h-3 w-3" /> READY
                      </span>
                    ) : (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-800">
                        <Clock className="h-3 w-3" /> PENDING
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-stone-700">{doc.requirement}</p>
                  <p className="mt-1 text-[11px] text-stone-500">{doc.purpose}</p>
                </div>

                <div className="mt-3 pt-2 border-t border-stone-200">
                  {isDynamicTds ? (
                    <button
                      type="button"
                      onClick={() => downloadTdsDeclarationPdf(firm, client)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#24211f] px-3 py-2 text-[11px] font-bold text-[#f4d06f]"
                    >
                      <Download className="h-3 w-3" /> Download Declaration PDF (Unsigned)
                    </button>
                  ) : signedUrl ? (
                    <a
                      href={signedUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#24211f] px-3 py-2 text-[11px] font-bold text-white hover:bg-stone-800"
                    >
                      <Download className="h-3 w-3 text-[#f4d06f]" /> Download / View File
                    </a>
                  ) : (
                    <span className="text-[11px] font-semibold text-stone-500">
                      Awaiting GTA Admin upload in Firm Settings
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Invoices & LRs */}
      <div className="rounded-2xl border border-stone-200 bg-white shadow-sm">
        <div className="border-b border-stone-200 px-5 py-3.5">
          <h2 className="text-sm font-bold text-[#24211f]">
            Trip LRs &amp; 5% RCM Freight Tax Invoices
          </h2>
        </div>
        <div className="divide-y divide-stone-200">
          {bundles.map((b) => (
            <div
              key={b.trip.id}
              className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-xs"
            >
              <div>
                <div className="font-mono text-sm font-bold text-[#24211f]">
                  {b.trip.lr_number} • {b.financials.invoice_no || 'Pending Inv'}
                </div>
                <div className="text-stone-600">
                  {b.trip.origin_hub} → {b.trip.destination_hub} | Total Bill:{' '}
                  <strong>{formatINR(b.financials.total_client_bill)}</strong> (5% RCM)
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => downloadLorryReceiptPdf(b, firm, false)}
                  className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-3 py-1.5 font-bold hover:bg-stone-100"
                >
                  <FileText className="h-3.5 w-3.5 text-[#e85d3f]" /> Consignor LR PDF
                </button>
                <button
                  type="button"
                  onClick={() => downloadRcmInvoicePdf(b, firm)}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#24211f] px-3 py-1.5 font-bold text-white"
                >
                  <Download className="h-3.5 w-3.5 text-[#f4d06f]" /> RCM Invoice PDF
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

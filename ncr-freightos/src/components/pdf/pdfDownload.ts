'use client';

import type React from 'react';
import type { DocumentProps } from '@react-pdf/renderer';
import { Client, FirmSettings, TripBundle } from '@/types/freight';
import type { ClientInvoiceRow } from '@/lib/billing/clientInvoices';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadLorryReceiptPdf(
  bundle: TripBundle,
  firm: FirmSettings,
  fourCopies = true
) {
  const [{ pdf }, { LorryReceiptPDF }, React] = await Promise.all([
    import('@react-pdf/renderer'),
    import('@/components/pdf/LorryReceiptPDF'),
    import('react'),
  ]);
  const doc = React.createElement(LorryReceiptPDF, {
    bundle,
    firm,
    fourCopies,
  }) as unknown as React.ReactElement<DocumentProps>;
  const blob = await pdf(doc).toBlob();
  const safeLr = bundle.trip.lr_number.replace(/[^A-Za-z0-9-_]/g, '_');
  triggerDownload(blob, `LR_${safeLr}.pdf`);
}

export async function downloadRcmInvoicePdf(
  bundle: TripBundle,
  firm: FirmSettings
) {
  const [{ pdf }, { RcmInvoicePDF }, React] = await Promise.all([
    import('@react-pdf/renderer'),
    import('@/components/pdf/RcmInvoicePDF'),
    import('react'),
  ]);
  const doc = React.createElement(RcmInvoicePDF, {
    bundle,
    firm,
  }) as unknown as React.ReactElement<DocumentProps>;
  const blob = await pdf(doc).toBlob();
  const safeInv = (bundle.financials.invoice_no || bundle.trip.lr_number).replace(
    /[^A-Za-z0-9-_]/g,
    '_'
  );
  triggerDownload(blob, `RCM_Invoice_${safeInv}.pdf`);
}

export async function downloadTdsDeclarationPdf(
  firm: FirmSettings,
  client?: Client | null
) {
  const [{ pdf }, { TdsDeclarationPDF }, React] = await Promise.all([
    import('@react-pdf/renderer'),
    import('@/components/pdf/TdsDeclarationPDF'),
    import('react'),
  ]);
  const doc = React.createElement(TdsDeclarationPDF, {
    firm,
    client,
  }) as unknown as React.ReactElement<DocumentProps>;
  const blob = await pdf(doc).toBlob();
  triggerDownload(blob, `0Pct_TDS_Declaration_Sec393_4.pdf`);
}

export async function downloadClientStatementPdf(input: {
  firm: FirmSettings;
  client: Pick<Client, 'company_name' | 'gstin' | 'billing_address'>;
  invoices: ClientInvoiceRow[];
  generatedAt: string;
  filterLabel?: string;
}) {
  const [{ pdf }, { ClientStatementPDF }, React] = await Promise.all([
    import('@react-pdf/renderer'),
    import('@/components/pdf/ClientStatementPDF'),
    import('react'),
  ]);
  const doc = React.createElement(ClientStatementPDF, input) as unknown as React.ReactElement<DocumentProps>;
  const blob = await pdf(doc).toBlob();
  const safeName = input.client.company_name.replace(/[^A-Za-z0-9-_]/g, '_').slice(0, 32);
  triggerDownload(blob, `Statement_${safeName}.pdf`);
}

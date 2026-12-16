import { NextResponse } from 'next/server';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { getServerSession } from '@/lib/auth/session';
import { getFirmSettings, listTripBundles } from '@/lib/data/repository';
import {
  formatGstInvoiceDate,
  formatGstPlaceOfSupply,
} from '@/lib/utils/compliance';

function csvEscape(val: string | number | null | undefined): string {
  const raw = String(val ?? '').replace(/\0/g, '');
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (
    safe.includes(',') ||
    safe.includes('"') ||
    safe.includes('\n') ||
    safe.includes('\r')
  ) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export async function GET(req: Request) {
  try {
    const session = await getServerSession();
    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    if (session.role !== 'admin') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }
    const limited = await enforceApiRateLimit(req, 'gstr1-export', session.uid, 20, 900);
    if (limited) return limited;

    const { searchParams } = new URL(req.url);
    const month = searchParams.get('month'); // Optional YYYY-MM filter
    const format = (searchParams.get('format') || 'b2b').toLowerCase();

    const [bundles, firm] = await Promise.all([
      listTripBundles(),
      getFirmSettings(),
    ]);

    const rcmRows = bundles.filter((b) => {
      if (!b.client.is_rcm_applicable) return false;
      if (b.trip.cancellation_status === 'CANCELLED') return false;
      const dateStr = b.financials.invoice_date || b.trip.trip_date;
      if (month && month !== 'all' && !dateStr.startsWith(month)) return false;
      return b.financials.total_client_bill > 0;
    });

    const fileLabel = month && month !== 'all' ? month : 'ALL';

    if (format === 'hsn') {
      const totalValue = rcmRows
        .reduce((sum, b) => sum + Number(b.financials.total_client_bill || 0), 0)
        .toFixed(2);
      const hsnHeaders = [
        'HSN',
        'Description',
        'UQC',
        'Total Quantity',
        'Total Value',
        'Rate',
        'Taxable Value',
        'Integrated Tax Amount',
        'Central Tax Amount',
        'State/UT Tax Amount',
        'Cess Amount',
      ];
      const hsnRow = [
        firm.sac_code || '996511',
        'Goods Transport Agency Services (5% RCM - Tax Payable by Recipient)',
        'OTH-OTHERS',
        String(rcmRows.length),
        totalValue,
        '5',
        totalValue,
        '0.00',
        '0.00',
        '0.00',
        '0.00',
      ]
        .map(csvEscape)
        .join(',');
      const csv = [hsnHeaders.join(','), hsnRow].join('\r\n');
      return new NextResponse(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="GSTR1_Table12_HSN_${fileLabel}.csv"`,
        },
      });
    }

    // Exact 13-column GST Portal Offline Tool B2B CSV schema (SAC belongs in Table 12 HSN CSV).
    const headers = [
      'GSTIN/UIN of Recipient',
      'Receiver Name',
      'Invoice Number',
      'Invoice date',
      'Invoice Value',
      'Place Of Supply',
      'Reverse Charge',
      'Applicable % of Tax Rate',
      'Invoice Type',
      'E-Commerce GSTIN',
      'Rate',
      'Taxable Value',
      'Cess Amount',
    ];

    const lines = [headers.join(',')];
    for (const b of rcmRows) {
      const invNo = b.financials.invoice_no || b.trip.lr_number;
      const invDate = formatGstInvoiceDate(b.financials.invoice_date || b.trip.trip_date);
      const posCode = b.client.state_code || b.client.gstin.slice(0, 2);
      const rcmGstin =
        b.trip.gst_payable_by === 'Consignee' && b.trip.consignee_gstin
          ? b.trip.consignee_gstin
          : b.client.gstin;
      const rcmName =
        b.trip.gst_payable_by === 'Consignee' && b.trip.consignee_name
          ? b.trip.consignee_name
          : b.client.company_name;
      const taxable = b.financials.total_client_bill.toFixed(2);
      lines.push(
        [
          rcmGstin,
          rcmName,
          invNo,
          invDate,
          taxable,
          formatGstPlaceOfSupply(rcmGstin.slice(0, 2) || posCode),
          'Y',
          '',
          'Regular B2B',
          '',
          '5',
          taxable,
          '0.00',
        ]
          .map(csvEscape)
          .join(',')
      );
    }

    const csv = lines.join('\r\n');
    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="GSTR1_B2B_RCM_${fileLabel}.csv"`,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Export failed' },
      { status: 500 }
    );
  }
}

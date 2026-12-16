import { NextResponse } from 'next/server';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { getServerSession } from '@/lib/auth/session';
import { getFirmSettings, listTripBundles } from '@/lib/data/repository';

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

    const [bundles, firm] = await Promise.all([
      listTripBundles(),
      getFirmSettings(),
    ]);

    const rcmRows = bundles.filter((b) => {
      if (!b.client.is_rcm_applicable) return false;
      const dateStr = b.financials.invoice_date || b.trip.trip_date;
      if (month && month !== 'all' && !dateStr.startsWith(month)) return false;
      return b.financials.total_client_bill > 0;
    });

    const headers = [
      'GSTIN/UIN of Recipient',
      'Receiver Name',
      'Invoice Number',
      'Invoice Date',
      'Invoice Value',
      'Place Of Supply',
      'Reverse Charge',
      'Applicable % of Tax Rate',
      'Invoice Type',
      'E-Commerce GSTIN',
      'SAC Code',
      'Rate',
      'Taxable Value',
      'Cess Amount',
    ];

    const lines = [headers.join(',')];
    for (const b of rcmRows) {
      const invNo = b.financials.invoice_no || b.trip.lr_number;
      const invDate = b.financials.invoice_date || b.trip.trip_date;
      const posCode = b.client.state_code || b.client.gstin.slice(0, 2);
      const taxable = b.financials.total_client_bill.toFixed(2);
      lines.push(
        [
          b.client.gstin,
          b.client.company_name,
          invNo,
          invDate,
          taxable,
          `${posCode}-State`,
          'Y',
          '100',
          'Regular B2B',
          '',
          firm.sac_code || '996511',
          '5',
          taxable,
          '0.00',
        ]
          .map(csvEscape)
          .join(',')
      );
    }

    const csv = lines.join('\r\n');
    const fileLabel = month && month !== 'all' ? month : 'ALL';
    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="GSTR1_Table4B_RCM_${fileLabel}.csv"`,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Export failed' },
      { status: 500 }
    );
  }
}

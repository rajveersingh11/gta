import { NextResponse } from 'next/server';
import { getServerSession } from '@/lib/auth/session';
import { listInvoiceDisputes, listTripBundles } from '@/lib/data/repository';
import {
  buildClientInvoiceRows,
  filterClientInvoiceRows,
} from '@/lib/billing/clientInvoices';

export async function GET(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  if (session.role !== 'client' || !session.clientId) {
    return NextResponse.json({ error: 'Client access required.' }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const [bundles, disputes] = await Promise.all([
      listTripBundles({ clientId: session.clientId }),
      listInvoiceDisputes({ clientId: session.clientId }),
    ]);

    const allRows = buildClientInvoiceRows(bundles, disputes);
    const filtered = filterClientInvoiceRows(allRows, {
      q: searchParams.get('q'),
      status: searchParams.get('status'),
      from: searchParams.get('from'),
      to: searchParams.get('to'),
    });

    const summary = {
      count: filtered.length,
      totalBilled: filtered.reduce((sum, r) => sum + r.total, 0),
      totalReceived: filtered.reduce((sum, r) => sum + r.received, 0),
      totalOutstanding: filtered.reduce((sum, r) => sum + r.balance, 0),
      overdueCount: filtered.filter((r) => r.status === 'OVERDUE').length,
      disputedCount: filtered.filter((r) => r.status === 'DISPUTED').length,
      pendingPaymentsCount: filtered.reduce((sum, r) => sum + r.pendingPaymentsCount, 0),
    };

    return NextResponse.json(
      { invoices: filtered, summary },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to load invoices.' },
      { status: 500 }
    );
  }
}

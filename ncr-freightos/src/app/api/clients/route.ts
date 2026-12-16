import { NextResponse } from 'next/server';
import { z } from 'zod';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { getServerSession } from '@/lib/auth/session';
import { recordOperationalAudit } from '@/lib/audit/operations';
import {
  createClientRecord,
  getClientById,
  listClients,
} from '@/lib/data/repository';

const clientSchema = z.object({
  company_name: z.string().min(2),
  gstin: z.string().length(15),
  state_code: z.string().length(2).optional(),
  industrial_hub: z.string().optional(),
  billing_address: z.string().min(5),
  dispatch_contact: z.string().optional(),
  dispatch_whatsapp: z.string().min(10),
  accounts_email: z.string().email().optional().or(z.literal('')),
  virtual_account_no: z.string().optional(),
  payment_terms: z.string().default('80% Advance / 20% POD'),
  credit_days: z.number().int().min(0).default(7),
  is_rcm_applicable: z.boolean().default(true),
});

export async function GET() {
  try {
    const session = await getServerSession();
    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    if (session.role === 'client') {
      if (!session.clientId) {
        return NextResponse.json({ error: 'Client account is not linked.' }, { status: 403 });
      }
      const client = await getClientById(session.clientId);
      return NextResponse.json({
        clients: client ? [client] : [],
      });
    }
    if (session.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const clients = await listClients();
    return NextResponse.json({ clients });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load clients' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession();
    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    if (session.role !== 'admin') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }
    const limited = await enforceApiRateLimit(req, 'clients-create', session.uid, 30, 900);
    if (limited) return limited;
    const raw = await req.json();
    const parsed = clientSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid client payload' },
        { status: 400 }
      );
    }

    const gstin = parsed.data.gstin.toUpperCase();
    const created = await createClientRecord({
      ...parsed.data,
      gstin,
      state_code: parsed.data.state_code || gstin.slice(0, 2),
      accounts_email: parsed.data.accounts_email || null,
      virtual_account_no: parsed.data.virtual_account_no || null,
    });
    await recordOperationalAudit(req, session, {
      action: 'CLIENT_CREATED',
      entityType: 'client',
      entityId: created.id,
      details: { gstinStateCode: created.state_code },
    });
    return NextResponse.json({ client: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create client' },
      { status: 500 }
    );
  }
}

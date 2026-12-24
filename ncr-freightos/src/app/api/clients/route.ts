import { NextResponse } from 'next/server';
import { z } from 'zod';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { getServerSession } from '@/lib/auth/session';
import { recordOperationalAudit } from '@/lib/audit/operations';
import {
  createClientRecord,
  getClientById,
  listClients,
  listTripBundles,
  updateClientCreditControls,
} from '@/lib/data/repository';
import {
  ClientCreditGateResult,
  evaluateClientCreditGate,
} from '@/lib/utils/operations';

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
  credit_limit_inr: z.number().min(0).max(100_000_000).nullable().optional(),
  credit_hold: z.boolean().default(false),
  is_rcm_applicable: z.boolean().default(true),
});

const patchCreditSchema = z
  .object({
    client_id: z.string().min(1),
    credit_limit_inr: z.number().min(0).max(100_000_000).nullable().optional(),
    credit_hold: z.boolean().optional(),
  })
  .refine(
    (val) => val.credit_limit_inr !== undefined || val.credit_hold !== undefined,
    { message: 'Provide credit_limit_inr or credit_hold to update.' }
  );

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
      const [client, bundles] = await Promise.all([
        getClientById(session.clientId),
        listTripBundles({ clientId: session.clientId }),
      ]);
      const creditStatus: Record<string, ClientCreditGateResult> = {};
      if (client) {
        creditStatus[client.id] = evaluateClientCreditGate({ client, bundles });
      }
      return NextResponse.json({
        clients: client ? [client] : [],
        creditStatus,
      });
    }
    if (session.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const [clients, bundles] = await Promise.all([listClients(), listTripBundles()]);
    const creditStatus: Record<string, ClientCreditGateResult> = {};
    for (const c of clients) {
      creditStatus[c.id] = evaluateClientCreditGate({ client: c, bundles });
    }
    return NextResponse.json({ clients, creditStatus });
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
      credit_limit_inr:
        parsed.data.credit_limit_inr === undefined ? null : parsed.data.credit_limit_inr,
      credit_hold: Boolean(parsed.data.credit_hold),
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

export async function PATCH(req: Request) {
  try {
    const session = await getServerSession();
    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    if (session.role !== 'admin') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }
    const limited = await enforceApiRateLimit(req, 'clients-credit-update', session.uid, 40, 900);
    if (limited) return limited;

    const raw = await req.json();
    const parsed = patchCreditSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid credit control update' },
        { status: 400 }
      );
    }

    const updated = await updateClientCreditControls(parsed.data.client_id, {
      credit_limit_inr: parsed.data.credit_limit_inr,
      credit_hold: parsed.data.credit_hold,
    });
    const bundles = await listTripBundles({ clientId: updated.id });
    const creditGate = evaluateClientCreditGate({ client: updated, bundles });

    await recordOperationalAudit(req, session, {
      action: 'CLIENT_CREDIT_UPDATED',
      entityType: 'client',
      entityId: updated.id,
      details: {
        creditHold: Boolean(updated.credit_hold),
        hasCreditLimit: updated.credit_limit_inr !== null && updated.credit_limit_inr !== undefined,
        creditLimitInr:
          updated.credit_limit_inr !== null && updated.credit_limit_inr !== undefined
            ? Number(updated.credit_limit_inr)
            : null,
      },
    });
    return NextResponse.json({ client: updated, creditGate });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update client credit controls';
    return NextResponse.json(
      { error: message },
      { status: message.includes('not found') ? 404 : 500 }
    );
  }
}

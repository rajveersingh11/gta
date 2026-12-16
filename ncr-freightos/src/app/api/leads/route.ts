import { NextResponse } from 'next/server';
import { z } from 'zod';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { recordOperationalAudit } from '@/lib/audit/operations';
import { getServerSession } from '@/lib/auth/session';
import {
  createQuoteLead,
  listQuoteLeads,
  updateQuoteLeadStatus,
} from '@/lib/data/repository';

const leadSchema = z.object({
  contact_name: z.string().min(2),
  company_name: z.string().min(2),
  phone_whatsapp: z.string().min(10),
  origin_hub: z.string().min(2),
  destination_hub: z.string().min(2),
  vehicle_type: z.string().min(2),
  request_type: z.enum(['SPOT_QUOTE', 'VENDOR_PACKET']).default('SPOT_QUOTE'),
  notes: z.string().max(400).optional(),
});

export async function GET() {
  try {
    const session = await getServerSession();
    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    if (session.role !== 'admin') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }
    const leads = await listQuoteLeads();
    return NextResponse.json({ leads });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load leads' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const limited = await enforceApiRateLimit(req, 'leads-submit', 'public', 15, 900);
    if (limited) return limited;
    const raw = await req.json();
    const parsed = leadSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Please complete all required fields' },
        { status: 400 }
      );
    }
    const lead = await createQuoteLead({
      ...parsed.data,
      notes: parsed.data.notes || null,
    });
    return NextResponse.json({ lead }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to submit inquiry' },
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
    const limited = await enforceApiRateLimit(req, 'leads-update', session.uid, 60, 900);
    if (limited) return limited;
    const body = (await req.json()) as {
      id?: string;
      status?: 'NEW' | 'QUOTED' | 'CONVERTED';
    };
    if (!body.id || !body.status) {
      return NextResponse.json({ error: 'id and status required' }, { status: 400 });
    }
    const lead = await updateQuoteLeadStatus(body.id, body.status);
    await recordOperationalAudit(req, session, {
      action: 'QUOTE_LEAD_UPDATED',
      entityType: 'quote_lead',
      entityId: body.id,
      details: { status: body.status },
    });
    return NextResponse.json({ lead });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update lead' },
      { status: 500 }
    );
  }
}

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { recordOperationalAudit } from '@/lib/audit/operations';
import { getServerSession } from '@/lib/auth/session';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { listTripBundles } from '@/lib/data/repository';
import { parseBankStatementCsv, BankStatementRow } from '@/lib/reconciliation/bankCsv';
import { createSupabaseAdminClient, isSupabaseAdminConfigured } from '@/lib/supabase/server';

const previewSchema = z.object({
  action: z.literal('preview'),
  filename: z.string().trim().min(1).max(255),
  csv: z.string().min(1),
});
const commitSchema = z.object({
  action: z.literal('commit'),
  importId: z.string().uuid(),
  rowIds: z.array(z.string().uuid()).min(1).max(200),
});
const updateSchema = z.object({
  rowId: z.string().uuid(),
  action: z.enum(['map', 'reject']),
  tripId: z.string().uuid().optional(),
  eventType: z.enum(['CLIENT_ADV_IN', 'CLIENT_BAL_IN', 'TRUCK_ADV_OUT', 'TRUCK_BAL_OUT']).optional(),
  note: z.string().trim().max(500).optional(),
});

type Candidate = {
  tripId: string;
  lrNumber: string;
  eventType: 'CLIENT_ADV_IN' | 'CLIENT_BAL_IN' | 'TRUCK_ADV_OUT' | 'TRUCK_BAL_OUT';
  exact: boolean;
  hint?: string;
};

const candidateSchema = z.object({
  tripId: z.string().uuid(),
  lrNumber: z.string(),
  eventType: z.enum(['CLIENT_ADV_IN', 'CLIENT_BAL_IN', 'TRUCK_ADV_OUT', 'TRUCK_BAL_OUT']),
  exact: z.boolean(),
  hint: z.string().optional(),
});

function money(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function daysBetween(isoA: string, isoB: string): number {
  const a = Date.parse(isoA);
  const b = Date.parse(isoB);
  if (Number.isNaN(a) || Number.isNaN(b)) return Number.POSITIVE_INFINITY;
  return Math.abs(a - b) / 86_400_000;
}

function findCandidates(row: BankStatementRow, bundles: Awaited<ReturnType<typeof listTripBundles>>): Candidate[] {
  const candidates: Candidate[] = [];
  const normNarration = (row.narration || '').toUpperCase();
  for (const bundle of bundles) {
    if (bundle.trip.cancellation_status && bundle.trip.cancellation_status !== 'ACTIVE') continue;
    const lrHit =
      normNarration.length > 0 &&
      normNarration.includes(bundle.trip.lr_number.toUpperCase());
    const dateNear = daysBetween(row.transactionDate, bundle.trip.trip_date) <= 14;
    const hintParts: string[] = [];
    if (lrHit) hintParts.push('LR in narration');
    if (dateNear) hintParts.push('date <=14d');
    const hint = hintParts.length ? hintParts.join(', ') : undefined;
    if (row.direction === 'CREDIT') {
      const target = money(Number(bundle.financials.client_freight) * 0.8);
      const advanceRemaining = money(target - Number(bundle.financials.client_adv_recd));
      if (advanceRemaining > 0 && row.amount <= advanceRemaining) {
        candidates.push({
          tripId: bundle.trip.id,
          lrNumber: bundle.trip.lr_number,
          eventType: 'CLIENT_ADV_IN',
          exact: row.amount === advanceRemaining,
          hint,
        });
      } else if (
        Number(bundle.financials.client_adv_recd) >= target &&
        Number(bundle.financials.client_pending) > 0 &&
        row.amount <= Number(bundle.financials.client_pending)
      ) {
        candidates.push({
          tripId: bundle.trip.id,
          lrNumber: bundle.trip.lr_number,
          eventType: 'CLIENT_BAL_IN',
          exact: row.amount === money(Number(bundle.financials.client_pending)),
          hint,
        });
      }
    } else {
      const target = money(Number(bundle.financials.truck_hire) * 0.8);
      const advanceRemaining = money(target - Number(bundle.financials.truck_adv_paid));
      if (advanceRemaining > 0 && row.amount <= advanceRemaining) {
        candidates.push({
          tripId: bundle.trip.id,
          lrNumber: bundle.trip.lr_number,
          eventType: 'TRUCK_ADV_OUT',
          exact: row.amount === advanceRemaining,
          hint,
        });
      } else if (
        Number(bundle.financials.truck_adv_paid) >= target &&
        Number(bundle.financials.truck_pending) > 0 &&
        row.amount <= Number(bundle.financials.truck_pending)
      ) {
        candidates.push({
          tripId: bundle.trip.id,
          lrNumber: bundle.trip.lr_number,
          eventType: 'TRUCK_BAL_OUT',
          exact: row.amount === money(Number(bundle.financials.truck_pending)),
          hint,
        });
      }
    }
  }
  return candidates.sort((a, b) => {
    const score = (c: Candidate) =>
      (c.exact ? 4 : 0) +
      (c.hint?.includes('LR in narration') ? 2 : 0) +
      (c.hint?.includes('date <=14d') ? 1 : 0);
    return score(b) - score(a);
  });
}

async function requireAdmin() {
  const session = await getServerSession();
  return session?.role === 'admin' ? session : null;
}

export async function GET() {
  const session = await requireAdmin();
  if (!session) return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  try {
    if (!isSupabaseAdminConfigured()) {
      return NextResponse.json({ error: 'Persistent reconciliation storage is required.' }, { status: 503 });
    }
    const client = createSupabaseAdminClient();
    const { data: imports, error: importError } = await client
      .from('bank_reconciliation_imports')
      .select('id, filename, row_count, status, created_at')
      .order('created_at', { ascending: false })
      .limit(20);
    if (importError) throw new Error(`Unable to load reconciliation batches: ${importError.message}`);
    const importIds = (imports || []).map((item) => item.id);
    if (!importIds.length) return NextResponse.json({ imports: [], rows: [] });
    const { data: rows, error: rowError } = await client
      .from('bank_reconciliation_rows')
      .select('id, import_id, row_number, utr_number, transaction_date, amount, direction, status, match_type, trip_id, event_type, candidates, review_note')
      .in('import_id', importIds)
      .order('row_number', { ascending: true })
      .limit(2000);
    if (rowError) throw new Error(`Unable to load reconciliation rows: ${rowError.message}`);
    return NextResponse.json({ imports: imports || [], rows: rows || [] });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to load reconciliation data.' },
      { status: 503 }
    );
  }
}

export async function POST(req: Request) {
  const session = await requireAdmin();
  if (!session) return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  try {
    const limited = await enforceApiRateLimit(
      req,
      'bank-reconciliation',
      session.uid,
      20,
      900
    );
    if (limited) return limited;
    const body = await req.json();
    if (body?.action === 'preview') {
      const parsed = previewSchema.safeParse(body);
      if (!parsed.success) return NextResponse.json({ error: 'Invalid reconciliation upload.' }, { status: 400 });
      if (!isSupabaseAdminConfigured()) {
        return NextResponse.json({ error: 'Persistent reconciliation storage is required.' }, { status: 503 });
      }
      const statementRows = parseBankStatementCsv(parsed.data.csv);
      const client = createSupabaseAdminClient();
      const { data: existingUtRs, error: duplicateError } = await client.rpc(
        'find_successful_payment_utrs',
        { utr_numbers: [...new Set(statementRows.map((row) => row.utrNumber))] }
      );
      if (duplicateError) throw new Error(`Unable to check previously posted UTRs: ${duplicateError.message}`);
      const postedUtrs = new Set(
        (existingUtRs || []).map((item: { normalized_utr: string }) => item.normalized_utr)
      );
      const counts = new Map<string, number>();
      for (const row of statementRows) counts.set(row.utrNumber, (counts.get(row.utrNumber) || 0) + 1);
      const bundles = await listTripBundles();
      const rows = statementRows.map((row) => {
        const duplicate = counts.get(row.utrNumber)! > 1 || postedUtrs.has(row.utrNumber);
        const candidates = duplicate ? [] : findCandidates(row, bundles);
        const exactCandidates = candidates.filter((candidate) => candidate.exact);
        const uniqueExact = exactCandidates.length === 1;
        const chosen = uniqueExact ? exactCandidates[0] : null;
        const reviewCandidates = uniqueExact ? exactCandidates : candidates.slice(0, 50);
        return {
          row_number: row.rowNumber,
          utr_number: row.utrNumber,
          transaction_date: row.transactionDate,
          amount: row.amount,
          direction: row.direction,
          status: duplicate ? 'DUPLICATE' : chosen ? 'MATCHED' : 'REVIEW',
          match_type: chosen ? 'EXACT' : null,
          trip_id: chosen?.tripId || null,
          event_type: chosen?.eventType || null,
          candidates: reviewCandidates,
          review_note: duplicate
            ? 'Duplicate UTR in this import or a previously posted payment.'
            : exactCandidates.length > 1
              ? 'Multiple exact matches require manual selection.'
              : candidates.length
                ? 'Select a candidate for manual review; no exact amount match.'
                : 'No eligible outstanding balance matched this amount and direction.',
        };
      });

      const { data: batch, error: batchError } = await client
        .from('bank_reconciliation_imports')
        .insert({
          uploaded_by: session.uid,
          filename: parsed.data.filename,
          row_count: rows.length,
        })
        .select('id')
        .single();
      if (batchError || !batch) throw new Error(`Unable to save reconciliation batch: ${batchError?.message || 'No batch returned.'}`);
      const { data: savedRows, error: rowsError } = await client
        .from('bank_reconciliation_rows')
        .insert(rows.map((row) => ({ ...row, import_id: batch.id })))
        .select('id, import_id, row_number, utr_number, transaction_date, amount, direction, status, match_type, trip_id, event_type, candidates, review_note');
      if (rowsError) {
        const { error: cleanupError } = await client
          .from('bank_reconciliation_imports')
          .delete()
          .eq('id', batch.id);
        const cleanupNote = cleanupError ? ` Batch cleanup also failed: ${cleanupError.message}` : '';
        throw new Error(`Unable to save reconciliation rows: ${rowsError.message}.${cleanupNote}`);
      }
      await recordOperationalAudit(req, session, {
        action: 'BANK_RECONCILIATION_PREVIEWED',
        entityType: 'bank_reconciliation_import',
        entityId: batch.id,
        details: { rowCount: rows.length },
      });
      return NextResponse.json({ importId: batch.id, rows: savedRows || [] }, { status: 201 });
    }

    const parsed = commitSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: 'Invalid reconciliation commit request.' }, { status: 400 });
    if (!isSupabaseAdminConfigured()) {
      return NextResponse.json({ error: 'Persistent reconciliation storage is required.' }, { status: 503 });
    }
    const client = createSupabaseAdminClient();
    const { data: rows, error: rowsError } = await client
      .from('bank_reconciliation_rows')
      .select('id, status, utr_number, trip_id, event_type')
      .eq('import_id', parsed.data.importId)
      .in('id', parsed.data.rowIds);
    if (rowsError) throw new Error(`Unable to load selected reconciliation rows: ${rowsError.message}`);
    if (!rows || rows.length !== parsed.data.rowIds.length || rows.some((row) => row.status !== 'MATCHED')) {
      return NextResponse.json({ error: 'Only matched rows from this batch can be posted.' }, { status: 409 });
    }

    const posted: string[] = [];
    const conflicts: Array<{ rowId: string; error: string }> = [];
    for (const row of rows) {
      try {
        const { data, error } = await client.rpc('commit_bank_reconciliation_row', {
          reconciliation_row_id: row.id,
          administrator_id: session.uid,
        });
        if (error) throw new Error(error.message);
        const result = Array.isArray(data) ? data[0] : data;
        if (result?.status !== 'POSTED') {
          conflicts.push({ rowId: row.id, error: 'UTR is already posted; row was marked duplicate.' });
          continue;
        }
        await recordOperationalAudit(req, session, {
          action: 'BANK_RECONCILIATION_POSTED',
          entityType: 'payment_event',
          entityId: row.trip_id,
          details: { rowId: row.id, eventType: row.event_type },
        });
        posted.push(row.id);
      } catch (error) {
        conflicts.push({
          rowId: row.id,
          error: error instanceof Error ? error.message : 'Unable to post reconciliation row.',
        });
      }
    }
    return NextResponse.json(
      { posted, conflicts },
      { status: conflicts.length ? 207 : 200 }
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Reconciliation request failed.' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const session = await requireAdmin();
  if (!session) return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  try {
    const limited = await enforceApiRateLimit(
      req,
      'bank-reconciliation-review',
      session.uid,
      60,
      900
    );
    if (limited) return limited;
    const parsed = updateSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: 'Invalid reconciliation review decision.' }, { status: 400 });
    if (!isSupabaseAdminConfigured()) {
      return NextResponse.json({ error: 'Persistent reconciliation storage is required.' }, { status: 503 });
    }
    const client = createSupabaseAdminClient();
    const { data: row, error: rowError } = await client
      .from('bank_reconciliation_rows')
      .select('id, import_id, status, direction, candidates')
      .eq('id', parsed.data.rowId)
      .maybeSingle();
    if (rowError) throw new Error(`Unable to load reconciliation row: ${rowError.message}`);
    if (!row || row.status !== 'REVIEW') {
      return NextResponse.json({ error: 'Only review rows can be changed.' }, { status: 409 });
    }

    if (parsed.data.action === 'map') {
      if (!parsed.data.tripId || !parsed.data.eventType) {
        return NextResponse.json({ error: 'Choose a candidate trip and payment type.' }, { status: 400 });
      }
      const candidateResult = candidateSchema.array().safeParse(row.candidates);
      if (!candidateResult.success) {
        throw new Error('Stored reconciliation candidates are invalid.');
      }
      const candidates: Candidate[] = candidateResult.data;
      const selected = candidates.find(
        (candidate) =>
          candidate.tripId === parsed.data.tripId &&
          candidate.eventType === parsed.data.eventType
      );
      let resolvedTripId = selected?.tripId || parsed.data.tripId;
      let resolvedEventType = selected?.eventType || parsed.data.eventType;
      if (!selected) {
        if (candidates.length > 0) {
          return NextResponse.json({ error: 'Selected trip is not a candidate for this row.' }, { status: 400 });
        }
        const bundles = await listTripBundles();
        const manualBundle = bundles.find(
          (b) =>
            b.trip.id === parsed.data.tripId &&
            (!b.trip.cancellation_status || b.trip.cancellation_status === 'ACTIVE')
        );
        if (!manualBundle) {
          return NextResponse.json({ error: 'Active trip not found for manual mapping.' }, { status: 404 });
        }
        const isCredit = row.direction === 'CREDIT';
        const allowedEvent =
          isCredit
            ? parsed.data.eventType === 'CLIENT_ADV_IN' || parsed.data.eventType === 'CLIENT_BAL_IN'
            : parsed.data.eventType === 'TRUCK_ADV_OUT' || parsed.data.eventType === 'TRUCK_BAL_OUT';
        if (!allowedEvent) {
          return NextResponse.json(
            { error: `Event type does not match bank row direction (${row.direction}).` },
            { status: 400 }
          );
        }
        resolvedTripId = manualBundle.trip.id;
        resolvedEventType = parsed.data.eventType;
      }
      const { data: updatedRow, error } = await client
        .from('bank_reconciliation_rows')
        .update({
          status: 'MATCHED',
          match_type: 'MANUAL',
          trip_id: resolvedTripId,
          event_type: resolvedEventType,
          review_note: parsed.data.note || 'Manually matched by administrator.',
        })
        .eq('id', row.id)
        .eq('status', 'REVIEW')
        .select('id')
        .maybeSingle();
      if (error) throw new Error(`Unable to save manual reconciliation match: ${error.message}`);
      if (!updatedRow) return NextResponse.json({ error: 'Row was already changed by another reviewer.' }, { status: 409 });
      await recordOperationalAudit(req, session, {
        action: 'BANK_RECONCILIATION_MANUALLY_MATCHED',
        entityType: 'payment_event',
        entityId: resolvedTripId,
        details: { rowId: row.id, eventType: resolvedEventType, zeroCandidateFallback: !selected },
      });
      return NextResponse.json({ success: true });
    }

    const { data: updatedRow, error } = await client
      .from('bank_reconciliation_rows')
      .update({
        status: 'REJECTED',
        review_note: parsed.data.note || 'Rejected by administrator after manual review.',
      })
      .eq('id', row.id)
      .eq('status', 'REVIEW')
      .select('id')
      .maybeSingle();
    if (error) throw new Error(`Unable to reject reconciliation row: ${error.message}`);
    if (!updatedRow) return NextResponse.json({ error: 'Row was already changed by another reviewer.' }, { status: 409 });
    await recordOperationalAudit(req, session, {
      action: 'BANK_RECONCILIATION_ROW_REJECTED',
      entityType: 'bank_reconciliation_import',
      entityId: row.import_id,
      details: { rowId: row.id },
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to update reconciliation review.' },
      { status: 500 }
    );
  }
}

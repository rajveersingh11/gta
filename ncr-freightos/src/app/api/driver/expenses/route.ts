import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { recordOperationalAudit } from '@/lib/audit/operations';
import { safeEqualString } from '@/lib/auth/security';
import { getTripBundle } from '@/lib/data/repository';
import {
  createSupabaseAdminClient,
  isSupabaseAdminConfigured,
} from '@/lib/supabase/server';
import {
  deletePrivateObject,
  uploadPrivateObject,
} from '@/lib/supabase/storage';
import { matchesDeclaredMime } from '@/lib/utils/fileSignatures';

const expenseSchema = z.object({
  tripId: z.string().uuid(),
  driverToken: z.string().trim().min(10).max(200),
  category: z.enum(['FUEL', 'TOLL', 'OTHER']),
  amount: z.number().positive().max(250_000),
  description: z.string().trim().min(3).max(500),
});

const ALLOWED_EVIDENCE_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);
const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024;

export async function POST(req: Request) {
  try {
    const contentType = req.headers.get('content-type') || '';
    let evidenceFile: File | null = null;
    let captureMode: string | null = null;
    let rawBody: unknown;

    if (contentType.includes('multipart/form-data')) {
      const form = await req.formData();
      captureMode = String(form.get('captureMode') || '').trim() || null;
      const fileEntry = form.get('evidence');
      if (fileEntry !== null && fileEntry !== '' && !(fileEntry instanceof File)) {
        return NextResponse.json(
          { error: 'Receipt evidence must be an uploaded file.' },
          { status: 400 }
        );
      }
      evidenceFile = fileEntry instanceof File && fileEntry.size > 0 ? fileEntry : null;
      rawBody = {
        tripId: String(form.get('tripId') || ''),
        driverToken: String(form.get('driverToken') || ''),
        category: String(form.get('category') || '').toUpperCase(),
        amount: Number(form.get('amount')),
        description: String(form.get('description') || ''),
      };
    } else {
      rawBody = await req.json();
    }

    const parsed = expenseSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Valid tripId, driverToken, category, amount, and description (3–500 chars) are required.' },
        { status: 400 }
      );
    }

    const { tripId, driverToken, category, amount, description } = parsed.data;
    const limited = await enforceApiRateLimit(
      req,
      'driver-expense-claim',
      tripId,
      20,
      900
    );
    if (limited) return limited;

    const bundle = await getTripBundle(tripId);
    if (!bundle) {
      return NextResponse.json({ error: 'Trip not found.' }, { status: 404 });
    }
    if (!bundle.trip.driver_token || !safeEqualString(bundle.trip.driver_token, driverToken)) {
      return NextResponse.json({ error: 'Valid driver token is required.' }, { status: 403 });
    }
    if (
      bundle.trip.pod_status === 'Digital POD' ||
      bundle.trip.pod_status === 'Hard Copy POD' ||
      bundle.trip.pod_status === 'Settled' ||
      bundle.trip.cancellation_status !== 'ACTIVE'
    ) {
      return NextResponse.json(
        { error: 'Expense claims can only be submitted on active in-progress trips.' },
        { status: 409 }
      );
    }

    let evidenceBytes: Buffer | null = null;
    if (evidenceFile) {
      if (
        !ALLOWED_EVIDENCE_TYPES.has(evidenceFile.type) ||
        evidenceFile.size > MAX_EVIDENCE_BYTES
      ) {
        return NextResponse.json(
          { error: 'Receipt must be a PDF, JPEG, PNG, or WebP under 5 MB.' },
          { status: 400 }
        );
      }
      evidenceBytes = Buffer.from(await evidenceFile.arrayBuffer());
      if (!matchesDeclaredMime(evidenceBytes, evidenceFile.type)) {
        return NextResponse.json(
          { error: 'Receipt file contents do not match the declared file type.' },
          { status: 400 }
        );
      }
    }

    if (!isSupabaseAdminConfigured()) {
      await recordOperationalAudit(
        req,
        { uid: `driver:${tripId}`, role: 'driver', isDemo: false },
        {
          action: 'DRIVER_COST_SUBMITTED',
          entityType: 'trip_cost',
          entityId: tripId,
          details: {
            category,
            amount,
            hasEvidence: Boolean(evidenceBytes),
            captureMode,
            mode: 'SANDBOX',
          },
        }
      );
      return NextResponse.json(
        {
          cost: {
            id: randomUUID(),
            trip_id: tripId,
            category,
            amount,
            description,
            evidence_ref: evidenceBytes ? `sandbox:trip-cost-evidence:trips/${tripId}/cost-evidence/${category.toLowerCase()}_${randomUUID()}.jpg` : null,
            status: 'PENDING',
            created_at: new Date().toISOString(),
          },
          mode: 'SANDBOX',
        },
        { status: 201 }
      );
    }

    let evidenceRef: string | null = null;
    let evidenceObjectPath: string | null = null;
    if (evidenceFile && evidenceBytes) {
      const extension =
        evidenceFile.type === 'application/pdf'
          ? 'pdf'
          : evidenceFile.type === 'image/png'
            ? 'png'
            : evidenceFile.type === 'image/webp'
              ? 'webp'
              : 'jpg';
      evidenceObjectPath = `trips/${tripId}/cost-evidence/${category.toLowerCase()}_${randomUUID()}.${extension}`;
      evidenceRef = await uploadPrivateObject(
        'trip-cost-evidence',
        evidenceObjectPath,
        evidenceBytes,
        evidenceFile.type
      );
    }

    const client = createSupabaseAdminClient();
    const { data, error } = await client
      .from('trip_costs')
      .insert({
        trip_id: tripId,
        category,
        amount,
        description,
        evidence_ref: evidenceRef,
        recorded_by: `driver:${bundle.trip.driver_name}`,
        status: 'PENDING',
      })
      .select('id, trip_id, category, amount, description, evidence_ref, status, created_at')
      .single();

    if (error) {
      if (evidenceObjectPath) {
        try {
          await deletePrivateObject('trip-cost-evidence', evidenceObjectPath);
        } catch {
          // Best-effort cleanup if cost insert fails.
        }
      }
      throw new Error(`Unable to submit expense claim: ${error.message}`);
    }

    await recordOperationalAudit(
      req,
      { uid: `driver:${tripId}`, role: 'driver', isDemo: false },
      {
        action: 'DRIVER_COST_SUBMITTED',
        entityType: 'trip_cost',
        entityId: data.id,
        details: { tripId, category, amount, hasEvidence: Boolean(evidenceRef), captureMode },
      }
    );

    return NextResponse.json({ cost: data }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to submit expense claim.' },
      { status: 503 }
    );
  }
}

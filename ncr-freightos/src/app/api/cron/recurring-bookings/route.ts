import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { recordOperationalAudit } from '@/lib/audit/operations';
import {
  getClientById,
  listRecurringBookingTemplates,
  listTripBundles,
  runRecurringBookingTemplate,
} from '@/lib/data/repository';
import { evaluateClientCreditGate } from '@/lib/utils/operations';

function isAuthorizedCron(req: Request): boolean {
  const secret =
    process.env.RECURRING_CRON_SECRET?.trim() ||
    process.env.NOTIFICATION_CRON_SECRET?.trim() ||
    '';
  if (!secret) return process.env.NODE_ENV !== 'production';
  const supplied = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || '';
  const a = Buffer.from(supplied);
  const b = Buffer.from(secret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function getHttpStatus(error: unknown): number {
  if (
    error &&
    typeof error === 'object' &&
    'status' in error &&
    typeof (error as { status: unknown }).status === 'number'
  ) {
    return (error as { status: number }).status;
  }
  return 500;
}

export async function POST(req: Request) {
  try {
    const limited = await enforceApiRateLimit(req, 'recurring-cron', 'cron', 12, 300);
    if (limited) return limited;
    if (!isAuthorizedCron(req)) {
      return NextResponse.json({ error: 'Cron authorization failed.' }, { status: 401 });
    }

    const todayIst = new Date().toLocaleDateString('en-CA', {
      timeZone: 'Asia/Kolkata',
    });
    const templates = await listRecurringBookingTemplates();
    const due = templates.filter(
      (t) => t.status === 'ACTIVE' && t.next_run_date <= todayIst
    );

    let created = 0;
    let skippedCredit = 0;
    let skippedDuplicate = 0;

    for (const template of due) {
      const [client, clientBundles] = await Promise.all([
        getClientById(template.client_id),
        listTripBundles({ clientId: template.client_id }),
      ]);
      if (!client) continue;
      const creditGate = evaluateClientCreditGate({
        client,
        bundles: clientBundles,
        newFreight: template.client_freight,
      });
      if (!creditGate.allowed) {
        skippedCredit += 1;
        await recordOperationalAudit(
          req,
          { uid: 'cron:recurring-bookings', role: 'admin', isDemo: false },
          {
            action: 'RECURRING_CRON_CREDIT_BLOCKED',
            entityType: 'recurring_booking_template',
            entityId: template.id,
            details: {
              clientId: template.client_id,
              reason: creditGate.reasons[0] || 'Credit gate blocked',
              runDate: todayIst,
            },
          }
        );
        continue;
      }

      try {
        const result = await runRecurringBookingTemplate(
          template.id,
          template.client_id,
          todayIst
        );
        created += 1;
        await recordOperationalAudit(
          req,
          { uid: 'cron:recurring-bookings', role: 'admin', isDemo: false },
          {
            action: 'RECURRING_CRON_TRIP_CREATED',
            entityType: 'trip',
            entityId: result.bundle.trip.id,
            details: {
              templateId: template.id,
              lrNumber: result.bundle.trip.lr_number,
              runDate: todayIst,
            },
          }
        );
      } catch (err) {
        if (getHttpStatus(err) === 409) {
          skippedDuplicate += 1;
          continue;
        }
        throw err;
      }
    }

    return NextResponse.json({
      ok: true,
      date: todayIst,
      processed: due.length,
      created,
      skippedCredit,
      skippedDuplicate,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Recurring cron failed.' },
      { status: 503 }
    );
  }
}

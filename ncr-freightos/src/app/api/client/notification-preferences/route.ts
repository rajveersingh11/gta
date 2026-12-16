import { NextResponse } from 'next/server';
import { z } from 'zod';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { getServerSession } from '@/lib/auth/session';
import { recordOperationalAudit } from '@/lib/audit/operations';
import { createSupabaseAdminClient, isSupabaseAdminConfigured } from '@/lib/supabase/server';

const preferenceSchema = z.object({
  eventType: z.enum([
    'ETA_UPDATE',
    'POD_REMINDER',
    'TRIP_EXCEPTION',
    'DRIVER_ASSIGNED',
    'TRIP_CANCELLATION',
    'CLIENT_CHANGE',
    'HALTING_CLAIM',
  ]),
  channel: z.enum(['EMAIL', 'WHATSAPP']),
  enabled: z.boolean(),
});

async function getClientId() {
  const session = await getServerSession();
  if (!session || session.role !== 'client' || !session.clientId) return null;
  return { session, clientId: session.clientId };
}

export async function GET() {
  try {
    const identity = await getClientId();
    if (!identity) {
      return NextResponse.json({ error: 'Client access required.' }, { status: 403 });
    }
    if (!isSupabaseAdminConfigured()) {
      return NextResponse.json({ preferences: [] });
    }
    const { data, error } = await createSupabaseAdminClient()
      .from('notification_preferences')
      .select('event_type, channel, enabled')
      .eq('client_id', identity.clientId);
    if (error) throw new Error(`Unable to load notification preferences: ${error.message}`);
    return NextResponse.json({ preferences: data || [] });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to load preferences.' },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request) {
  try {
    const identity = await getClientId();
    if (!identity) {
      return NextResponse.json({ error: 'Client access required.' }, { status: 403 });
    }
    const limited = await enforceApiRateLimit(
      req,
      'client-notif-prefs',
      identity.session.uid,
      30,
      900
    );
    if (limited) return limited;
    const parsed = preferenceSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid notification preference.' }, { status: 400 });
    }
    if (!isSupabaseAdminConfigured()) {
      return NextResponse.json(
        { error: 'Persistent notification preferences are not configured.' },
        { status: 503 }
      );
    }
    const { eventType, channel, enabled } = parsed.data;
    const { error } = await createSupabaseAdminClient()
      .from('notification_preferences')
      .upsert(
        {
          client_id: identity.clientId,
          event_type: eventType,
          channel,
          enabled,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'client_id,event_type,channel' }
      );
    if (error) throw new Error(`Unable to save notification preference: ${error.message}`);
    await recordOperationalAudit(req, identity.session, {
      action: 'NOTIFICATION_PREFERENCE_UPDATED',
      entityType: 'notification_preference',
      entityId: identity.clientId,
      details: { eventType, channel, enabled },
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to save preference.' },
      { status: 500 }
    );
  }
}

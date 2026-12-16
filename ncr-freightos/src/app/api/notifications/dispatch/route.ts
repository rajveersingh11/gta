import { NextResponse } from 'next/server';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { dispatchQueuedNotifications } from '@/lib/notifications/delivery';

export async function POST(req: Request) {
  try {
    const limited = await enforceApiRateLimit(req, 'notif-dispatch', 'cron', 12, 300);
    if (limited) return limited;
    return NextResponse.json(await dispatchQueuedNotifications(req));
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Notification dispatch failed.';
    const status = message.includes('authorization') ? 401 : 503;
    return NextResponse.json({ error: message }, { status });
  }
}

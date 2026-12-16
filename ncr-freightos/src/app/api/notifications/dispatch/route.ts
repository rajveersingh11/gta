import { NextResponse } from 'next/server';
import { dispatchQueuedNotifications } from '@/lib/notifications/delivery';

export async function POST(req: Request) {
  try {
    return NextResponse.json(await dispatchQueuedNotifications(req));
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Notification dispatch failed.';
    const status = message.includes('authorization') ? 401 : 503;
    return NextResponse.json({ error: message }, { status });
  }
}

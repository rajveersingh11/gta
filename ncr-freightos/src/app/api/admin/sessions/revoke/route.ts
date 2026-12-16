import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerSession, revokeUserSessions } from '@/lib/auth/session';
import { consumeAuthRateLimit, recordAuthEvent } from '@/lib/auth/security';
import { recordOperationalAudit } from '@/lib/audit/operations';

const revokeSchema = z.object({
  userId: z.string().min(1).max(128),
});

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session || session.role !== 'admin') {
    return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  }

  try {
    if (!(await consumeAuthRateLimit(req, 'session-revoke', session.uid, 20, 900))) {
      await recordAuthEvent(req, 'SESSION_REVOKE', 'THROTTLED', session.uid, session);
      return NextResponse.json(
        { error: 'Too many session revocation requests.' },
        { status: 429, headers: { 'Retry-After': '900' } }
      );
    }

    const parsed = revokeSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: 'A valid userId is required.' }, { status: 400 });
    }

    await revokeUserSessions(parsed.data.userId);
    await recordAuthEvent(
      req,
      'SESSION_REVOKE',
      'SUCCESS',
      parsed.data.userId,
      session
    );
    await recordOperationalAudit(req, session, {
      action: 'USER_SESSIONS_REVOKED',
      entityType: 'portal_user',
      entityId: parsed.data.userId,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Session revocation failed.' },
      { status: 500 }
    );
  }
}

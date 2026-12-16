import { NextResponse } from 'next/server';
import { z } from 'zod';
import { enforceApiRateLimit } from '@/lib/api/rateLimit';
import { recordOperationalAudit } from '@/lib/audit/operations';
import { getServerSession, revokeUserSessions } from '@/lib/auth/session';
import {
  findPortalUserById,
  listPortalUsers,
  updatePortalUserAccess,
} from '@/lib/data/repository';

const patchUserSchema = z
  .object({
    userId: z.string().min(1).max(128),
    isActive: z.boolean().optional(),
    role: z.enum(['admin', 'client', 'partner']).optional(),
    reason: z.string().trim().max(300).optional(),
  })
  .refine(
    (value) => value.isActive !== undefined || value.role !== undefined,
    'Provide isActive or role to update.'
  );

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  if (session.role !== 'admin') {
    return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  }
  try {
    const users = await listPortalUsers();
    return NextResponse.json(
      { users },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to load users.' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  if (session.role !== 'admin') {
    return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  }
  const limited = await enforceApiRateLimit(req, 'admin-users-write', session.uid, 30, 900);
  if (limited) return limited;

  try {
    const parsed = patchUserSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid user update.' },
        { status: 400 }
      );
    }

    const { userId, isActive, role, reason } = parsed.data;
    const target = await findPortalUserById(userId);
    if (!target) {
      return NextResponse.json({ error: 'User not found.' }, { status: 404 });
    }

    if (userId === session.uid && (isActive === false || (role && role !== 'admin'))) {
      return NextResponse.json(
        { error: 'You cannot deactivate or demote your own admin account.' },
        { status: 409 }
      );
    }

    const currentlyActive = target.is_active ?? true;
    const removesActiveAdmin =
      target.role === 'admin' &&
      currentlyActive &&
      (isActive === false || (role !== undefined && role !== 'admin'));

    if (removesActiveAdmin) {
      const allUsers = await listPortalUsers();
      const activeAdmins = allUsers.filter(
        (u) => u.role === 'admin' && (u.is_active ?? true)
      );
      if (activeAdmins.length <= 1) {
        return NextResponse.json(
          { error: 'Cannot deactivate or demote the last active administrator.' },
          { status: 409 }
        );
      }
    }

    const updated = await updatePortalUserAccess(userId, { isActive, role, reason });
    const shouldRevoke =
      isActive === false || (role !== undefined && role !== target.role);
    if (shouldRevoke) {
      await revokeUserSessions(userId);
    }

    await recordOperationalAudit(req, session, {
      action: 'USER_ACCESS_UPDATED',
      entityType: 'portal_user',
      entityId: userId,
      details: {
        previousRole: target.role,
        nextRole: updated.role,
        previousActive: currentlyActive,
        nextActive: updated.is_active ?? true,
        sessionsRevoked: shouldRevoke,
      },
    });

    return NextResponse.json({ user: updated, sessionsRevoked: shouldRevoke });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to update user.' },
      { status: 500 }
    );
  }
}

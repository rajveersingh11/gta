import React from 'react';
import { getServerSession } from '@/lib/auth/session';
import { UsersAdminClient } from '@/app/admin/users/UsersAdminClient';

export const dynamic = 'force-dynamic';

export default async function AdminUsersPage() {
  const session = await getServerSession();
  return <UsersAdminClient currentUserId={session?.uid || ''} />;
}

import React from 'react';
import { redirect } from 'next/navigation';
import { AdminAccountChangesLoader } from '@/app/admin/account-changes/AdminAccountChangesLoader';
import { getServerSession } from '@/lib/auth/session';
import { listClientAccountChangeRequests } from '@/lib/data/repository';

export const dynamic = 'force-dynamic';

export default async function AdminAccountChangesPage() {
  const session = await getServerSession();
  if (!session || session.role !== 'admin') redirect('/login?portal=admin&next=/admin/account-changes');
  const requests = await listClientAccountChangeRequests();
  return <AdminAccountChangesLoader initialRequests={requests} />;
}

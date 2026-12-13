import React from 'react';
import { getServerSession } from '@/lib/auth/session';
import { getFirmSettings } from '@/lib/data/repository';
import { PublicHomeClient } from '@/components/website/PublicHomeClient';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const [session, firm] = await Promise.all([
    getServerSession(),
    getFirmSettings(),
  ]);

  return <PublicHomeClient firm={firm} session={session} />;
}

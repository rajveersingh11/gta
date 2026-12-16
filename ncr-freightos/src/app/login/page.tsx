import React from 'react';
import { redirect } from 'next/navigation';
import { getServerSession } from '@/lib/auth/session';
import { isFirebaseConfigured } from '@/lib/firebase/auth';
import { LoginClient } from '@/components/auth/LoginClient';

export const dynamic = 'force-dynamic';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ portal?: string; next?: string }>;
}) {
  const [params, session] = await Promise.all([searchParams, getServerSession()]);

  if (session && !params.portal) {
    const destMap = {
      admin: '/admin/dispatch',
      client: '/client/book',
      partner: '/partner/loads',
      driver: '/',
    };
    redirect(destMap[session.role]);
  }

  const initialPortal =
    params.portal === 'admin' || params.portal === 'partner'
      ? params.portal
      : 'client';

  return (
    <LoginClient
      initialPortal={initialPortal}
      nextPath={params.next}
      firebaseEnabled={isFirebaseConfigured()}
      demoEnabled={
        process.env.NODE_ENV !== 'production' && process.env.ENABLE_DEMO_AUTH !== 'false'
      }
    />
  );
}

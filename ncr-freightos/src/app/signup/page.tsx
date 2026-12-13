import React from 'react';
import { isFirebaseConfigured } from '@/lib/firebase/auth';
import { SignupClient } from '@/components/auth/SignupClient';

export const dynamic = 'force-dynamic';

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ portal?: string }>;
}) {
  const params = await searchParams;
  const initialPortal =
    params.portal === 'admin' || params.portal === 'partner'
      ? params.portal
      : 'client';

  return (
    <SignupClient
      initialPortal={initialPortal}
      firebaseEnabled={isFirebaseConfigured()}
    />
  );
}

import React from 'react';
import Link from 'next/link';
import {
  getFirmSettings,
  getTripBundle,
  listHaltingClaims,
} from '@/lib/data/repository';
import { KycDetailClient } from '@/app/admin/kyc/[tripId]/KycDetailClient';

export const dynamic = 'force-dynamic';

export default async function AdminKycTripPage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  const [bundle, firm, claims] = await Promise.all([
    getTripBundle(tripId),
    getFirmSettings(),
    listHaltingClaims({ tripId }),
  ]);

  if (!bundle) {
    return (
      <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center">
        <h2 className="text-lg font-bold text-[#24211f]">Trip Not Found</h2>
        <Link
          href="/admin/dispatch"
          className="mt-4 inline-block rounded-lg bg-[#e85d3f] px-4 py-2 text-xs font-bold text-white"
        >
          Back to Dispatch
        </Link>
      </div>
    );
  }

  return (
    <KycDetailClient
      initialBundle={bundle}
      firm={firm}
      initialClaims={claims}
    />
  );
}

import React from 'react';
import Link from 'next/link';
import { getServerSession } from '@/lib/auth/session';
import { getDriverTripView } from '@/lib/data/repository';
import { RoleSwitcherBanner } from '@/components/ui/RoleSwitcherBanner';
import { DriverPodClient } from '@/app/driver/trip/[tripId]/DriverPodClient';

export const dynamic = 'force-dynamic';

export default async function DriverTripPage({
  params,
  searchParams,
}: {
  params: Promise<{ tripId: string }>;
  searchParams: Promise<{ token?: string }>;
}) {
  const [{ tripId }, { token }, session] = await Promise.all([
    params,
    searchParams,
    getServerSession(),
  ]);

  const driverTrip = await getDriverTripView(tripId, token);

  return (
    <div className="min-h-screen flex flex-col bg-[#141210] text-white">
      <div className="print:hidden">
        <RoleSwitcherBanner
          currentRole={session?.role || 'driver'}
          displayName={session?.displayName || 'Driver'}
          isDemo={session?.isDemo ?? false}
        />
      </div>

      <main className="mx-auto w-full max-w-lg flex-1 p-4">
        {!driverTrip ? (
          <div className="mt-10 rounded-2xl border border-stone-800 bg-[#24211f] p-6 text-center">
            <h1 className="text-lg font-bold">Trip Link Expired or Not Found</h1>
            <p className="mt-1 text-xs text-stone-400">
              Enter your LR Number and registered driver mobile on the Login screen to open your duty slip.
            </p>
            <div className="mt-4 flex justify-center gap-2">
              <Link
                href="/login"
                className="inline-block rounded-xl bg-[#f4d06f] px-4 py-2 text-xs font-extrabold text-[#24211f]"
              >
                Lookup LR Duty
              </Link>
              <Link
                href="/"
                className="inline-block rounded-xl border border-stone-700 bg-stone-900 px-4 py-2 text-xs font-bold text-white"
              >
                Return Home
              </Link>
            </div>
          </div>
        ) : (
          <DriverPodClient initialTrip={driverTrip} />
        )}
      </main>
    </div>
  );
}

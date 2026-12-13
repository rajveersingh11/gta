import React from 'react';
import { getServerSession } from '@/lib/auth/session';
import { getFirmSettings } from '@/lib/data/repository';
import { PublicFooter, PublicNavbar } from '@/components/website/SiteChrome';
import { TrackClient } from '@/app/track/TrackClient';

export const dynamic = 'force-dynamic';

export default async function TrackPage() {
  const [session, firm] = await Promise.all([getServerSession(), getFirmSettings()]);

  return (
    <div className="min-h-screen flex flex-col bg-[#f6f4f1] text-[#24211f]">
      <PublicNavbar firm={firm} session={session} />

      <section className="border-b border-stone-800 bg-[#24211f] px-4 py-10 text-white sm:px-6">
        <div className="mx-auto max-w-7xl text-center">
          <div className="font-mono text-xs font-bold uppercase text-[#f4d06f]">
            LIVE CONSIGNMENT MILESTONE LOOKUP
          </div>
          <h1 className="mt-2 text-3xl font-extrabold">
            Track Your LR / Container Dispatch
          </h1>
          <p className="mt-2 text-xs text-stone-300">
            Verify Gate KYC clearance, Bolt Seal ID, and Proof of Delivery status instantly.
          </p>
        </div>
      </section>

      <main className="w-full flex-1 px-4 py-12 sm:px-6">
        <TrackClient />
      </main>

      <PublicFooter firm={firm} />
    </div>
  );
}

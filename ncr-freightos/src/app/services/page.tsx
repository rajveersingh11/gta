import React from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, Truck } from 'lucide-react';
import { getServerSession } from '@/lib/auth/session';
import { getFirmSettings } from '@/lib/data/repository';
import { FLEET_MATRIX, NCR_BENCHMARK_LANES } from '@/lib/constants/rateCard';
import { FLOW_MEDIA_ASSETS } from '@/lib/constants/mediaAssets';
import { formatINR } from '@/lib/utils/compliance';
import { PublicFooter, PublicNavbar } from '@/components/website/SiteChrome';
import { FlowVideoPlayer } from '@/components/ui/FlowVideoPlayer';

export const dynamic = 'force-dynamic';

export default async function ServicesPage() {
  const [session, firm] = await Promise.all([getServerSession(), getFirmSettings()]);

  return (
    <div className="min-h-screen flex flex-col bg-[#f6f4f1] text-[#24211f]">
      <PublicNavbar firm={firm} session={session} />

      <section className="border-b border-stone-800 bg-[#24211f] px-4 py-12 text-white sm:px-6">
        <div className="mx-auto max-w-7xl">
          <div className="font-mono text-xs font-bold uppercase text-[#f4d06f]">
            CLOSED-BODY CONTAINER FLEET &amp; EXPRESS LANES
          </div>
          <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">
            14ft to 32ft MXL Waterproof Containers from Delhi NCR
          </h1>
          <p className="mt-3 max-w-2xl text-sm text-stone-300">
            Exclusively closed-body weatherproof containers for industrial B2B cargo: auto
            components, electronics, corrugated cartons, garments, pharma, footwear, and FMCG.
          </p>
        </div>
      </section>

      <main className="mx-auto w-full max-w-7xl flex-1 space-y-12 px-4 py-12 sm:px-6">
        {/* Waterproof Container Standard Showcase */}
        <div className="grid items-center gap-6 rounded-2xl border border-stone-200 bg-white p-4 sm:p-6 lg:grid-cols-12">
          <div className="min-w-0 overflow-hidden rounded-2xl border border-stone-200 lg:col-span-5">
            <FlowVideoPlayer asset={FLOW_MEDIA_ASSETS['leak-test-sop']} />
          </div>
          <div className="min-w-0 space-y-2.5 lg:col-span-7">
            <div className="font-mono text-xs font-bold uppercase text-[#e85d3f]">
              100% WEATHERPROOF STANDARD
            </div>
            <h2 className="text-xl font-extrabold text-[#24211f]">
              Every Container Passes the 30-Second Pin-Hole Leak Test
            </h2>
            <p className="text-xs leading-relaxed text-stone-600">
              Before loading electronics, cartons, garments, or pharma cargo, supervisors verify
              zero roof daylight pinholes, dry wooden flooring, welded hinges, and numbered steel
              bolt-seal locking.
            </p>
          </div>
        </div>

        {/* Fleet Specs Table */}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {FLEET_MATRIX.map((f) => (
            <div
              key={f.type}
              className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-base font-extrabold text-[#24211f]">
                  <Truck className="h-5 w-5 text-[#e85d3f]" /> {f.type}
                </span>
                <span className="rounded-full bg-[#24211f] px-3 py-1 font-mono text-xs font-bold text-[#f4d06f]">
                  {f.payload}
                </span>
              </div>
              <div className="mt-2 font-mono text-xs text-stone-500">
                {f.examples} • Internal: {f.dimensions}
              </div>
              <p className="mt-3 text-xs leading-relaxed text-stone-700">{f.useCases}</p>
              <div className="mt-4 flex items-center justify-between border-t border-stone-100 pt-3 font-mono text-[11px]">
                <span className="text-stone-500">24h Free Load/Unload</span>
                <span className="font-bold text-[#e85d3f]">
                  Halting: {formatINR(f.haltingPerDay)}/day
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* Express Corridors & Indicative Rates */}
        <div className="rounded-2xl border border-stone-200 bg-white overflow-hidden">
          <div className="border-b border-stone-200 px-6 py-5">
            <h2 className="text-lg font-extrabold text-[#24211f]">
              Delhi NCR Express FTL Corridors (Indicative All-Inclusive Factory Quotes)
            </h2>
            <p className="mt-1 text-xs text-stone-600">
              Ex-Noida / Greater Noida / Ghaziabad / Gurugram / Faridabad. Plus express lanes to
              Haridwar, Mumbai, Pune, Vadodara, and Lucknow on request.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="bg-stone-100 font-mono text-[11px] uppercase text-stone-600">
                <tr>
                  <th className="px-5 py-3">Destination Hub</th>
                  <th className="px-5 py-3">Approx. Distance</th>
                  {FLEET_MATRIX.map((f) => (
                    <th key={f.type} className="px-4 py-3">
                      {f.type}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200 font-mono">
                {NCR_BENCHMARK_LANES.map((row) => (
                  <tr key={row.id} className="hover:bg-stone-50">
                    <td className="px-5 py-3.5 font-sans font-bold text-[#24211f]">
                      {row.destination}
                    </td>
                    <td className="px-5 py-3.5 text-stone-500">~{row.approxKm} km</td>
                    {FLEET_MATRIX.map((f) => (
                      <td key={f.type} className="px-4 py-3.5 font-bold text-emerald-700">
                        {formatINR(row.rates[f.type].quote)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#24211f] p-8 text-white">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-[#f4d06f]">
              <CheckCircle2 className="h-4 w-4" /> NEED AN URGENT TRUCK TODAY?
            </div>
            <h3 className="mt-1 text-xl font-extrabold">
              Request Confirmed Vehicle Placement in 2–4 Hours
            </h3>
          </div>
          <Link
            href="/contact#quote-form"
            className="inline-flex items-center gap-2 rounded-xl bg-[#e85d3f] px-5 py-3 text-sm font-extrabold text-white hover:bg-[#d14c30]"
          >
            Request Spot Quote <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </main>

      <PublicFooter firm={firm} />
    </div>
  );
}

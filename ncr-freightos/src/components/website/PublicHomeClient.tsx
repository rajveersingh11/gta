'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  FileCheck2,
  MapPin,
  PlayCircle,
  Search,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { FirmSettings, SessionContext, VehicleType } from '@/types/freight';
import {
  FLEET_MATRIX,
  NCR_BENCHMARK_LANES,
  NCR_INDUSTRIAL_HUBS,
} from '@/lib/constants/rateCard';
import { FLOW_MEDIA_ASSETS, FlowMediaAsset } from '@/lib/constants/mediaAssets';
import { formatINR } from '@/lib/utils/compliance';
import { PublicFooter, PublicNavbar } from '@/components/website/SiteChrome';
import { QuoteInquiryForm } from '@/components/website/QuoteInquiryForm';
import { FlowVideoPlayer } from '@/components/ui/FlowVideoPlayer';
import { SopVideoModal } from '@/components/website/SopVideoModal';

export function PublicHomeClient({
  firm,
  session,
}: {
  firm: FirmSettings;
  session: SessionContext | null;
}) {
  const [origin, setOrigin] = useState('Noida Sector 63, UP');
  const [laneId, setLaneId] = useState(NCR_BENCHMARK_LANES[0].id);
  const [vehicleType, setVehicleType] = useState<VehicleType>('20ft Closed');
  const [activeVideo, setActiveVideo] = useState<FlowMediaAsset | null>(null);

  const lane =
    NCR_BENCHMARK_LANES.find((l) => l.id === laneId) || NCR_BENCHMARK_LANES[0];
  const quote = lane.rates[vehicleType].quote;
  const spec = FLEET_MATRIX.find((f) => f.type === vehicleType) || FLEET_MATRIX[2];

  return (
    <div className="min-h-screen flex flex-col bg-[#f6f4f1] text-[#24211f]">
      <PublicNavbar firm={firm} session={session} />

      {/* Business Hero */}
      <section className="border-b border-stone-800 bg-[#24211f] px-4 py-10 text-white sm:px-6 sm:py-16">
        <div className="mx-auto grid max-w-7xl items-center gap-8 lg:grid-cols-12 lg:gap-10">
          <div className="min-w-0 lg:col-span-6">
            <div className="inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-full border border-stone-700 bg-stone-900 px-3 py-1 font-mono text-[10px] font-semibold leading-snug text-[#f4d06f] sm:gap-2 sm:px-3.5 sm:text-xs">
              <Clock className="h-3.5 w-3.5 shrink-0 text-[#e85d3f]" />
              <span className="min-w-0 break-words">
                2–4 HR NCR VEHICLE PLACEMENT • BACKUP SPOT GTA
              </span>
            </div>
            <h1 className="mt-5 text-3xl font-extrabold leading-tight tracking-tight sm:text-5xl">
              Zero-Failure Closed Containers for Delhi NCR Factories.
            </h1>
            <p className="mt-4 text-sm leading-relaxed text-stone-300 sm:text-base">
              When primary contract transporters fail during urgent dispatches or the
              month-end billing rush (24th–31st), {firm.trade_name} places verified 14ft, 17ft,
              20ft, and 32ft SXL/MXL waterproof container trucks at your factory gate with
              mParivahan KYC, numbered Bolt Seals, 5% GST RCM, and 0% TDS.
            </p>

            <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <a
                href="#quote-section"
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#e85d3f] px-5 py-3 text-sm font-extrabold text-white shadow-lg hover:bg-[#d14c30] sm:w-auto"
              >
                Get 10-Min Spot Rate <ArrowRight className="h-4 w-4" />
              </a>
              <Link
                href="/track"
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-stone-600 px-5 py-3 text-sm font-bold text-stone-200 hover:border-[#f4d06f] hover:text-[#f4d06f] sm:w-auto"
              >
                <Search className="h-4 w-4" /> Track Consignment (LR)
              </Link>
              <Link
                href="/signup?portal=partner"
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#f4d06f] px-5 py-3 text-sm font-extrabold text-[#24211f] hover:bg-amber-300 sm:w-auto"
              >
                <Truck className="h-4 w-4" /> Attach Your Truck
              </Link>
            </div>

            <div className="mt-8 grid grid-cols-2 gap-4 border-t border-stone-800 pt-6 sm:grid-cols-4">
              <div>
                <div className="font-mono text-xl font-extrabold text-[#f4d06f]">5% RCM</div>
                <div className="text-xs text-stone-400">Zero GST charged on bill</div>
              </div>
              <div>
                <div className="font-mono text-xl font-extrabold text-emerald-400">0% TDS</div>
                <div className="text-xs text-stone-400">Sec 393(4) [194C(6)]</div>
              </div>
              <div>
                <div className="font-mono text-xl font-extrabold text-white">10-Point</div>
                <div className="text-xs text-stone-400">Gate KYC &amp; Bolt Seal</div>
              </div>
              <div>
                <div className="font-mono text-xl font-extrabold text-[#e85d3f]">100%</div>
                <div className="text-xs text-stone-400">Closed Waterproof Fleet</div>
              </div>
            </div>
          </div>

          {/* Hero Logistics Video / Fallback Photography */}
          <div className="min-w-0 lg:col-span-6">
            <div className="relative overflow-hidden rounded-3xl border border-stone-700 bg-stone-900 shadow-lg">
              <FlowVideoPlayer
                asset={FLOW_MEDIA_ASSETS['hero-dispatch']}
                className="w-full"
              />
              <div className="border-t border-stone-800 bg-[#181614] px-5 py-3.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-white">
                    Noida • Greater Noida • Ghaziabad • Gurugram/Manesar • Faridabad
                  </span>
                  <span className="rounded bg-[#e85d3f] px-2.5 py-0.5 font-mono text-[10px] font-bold text-white">
                    BS-VI / NCR COMPLIANT
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Why Backup Spot Vendor Strip */}
      <section className="border-b border-stone-200 bg-white px-4 py-10 sm:px-6">
        <div className="mx-auto grid max-w-7xl gap-5 md:grid-cols-3">
          <div className="rounded-2xl border border-stone-200 bg-[#f6f4f1] p-5">
            <div className="font-mono text-xs font-extrabold text-[#e85d3f]">
              MONTH-END BILLING RESCUE
            </div>
            <h2 className="mt-1.5 text-base font-extrabold text-[#24211f]">
              24th–31st Dispatch Rush Ready
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-stone-600">
              Never miss monthly factory GST &amp; revenue cutoffs when primary annual vendors run
              out of trucks. Get confirmed vehicle placement in 2–4 hours across Delhi NCR.
            </p>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-[#f6f4f1] p-5">
            <div className="font-mono text-xs font-extrabold text-[#e85d3f]">
              INSTANT VENDOR ONBOARDING
            </div>
            <h2 className="mt-1.5 text-base font-extrabold text-[#24211f]">
              5-Doc Audit Packet in 10 Mins
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-stone-600">
              GST REG-06 (5% RCM), Self-Attested PAN, Cancelled Current A/C Cheque, Udyam MSME
              Certificate, and signed Section 393(4) 0% TDS Declaration ready from Trip #1.
            </p>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-[#f6f4f1] p-5">
            <div className="font-mono text-xs font-extrabold text-[#e85d3f]">
              ZERO-THEFT SECURITY SOP
            </div>
            <h2 className="mt-1.5 text-base font-extrabold text-[#24211f]">
              Pin-Hole Leak Test + Bolt Seal
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-stone-600">
              Every truck clears mParivahan RC, Sarathi HMV DL, 30-second roof leak test, 3-stage
              geotagged dock photos, and numbered steel Bolt Seal before gate-out.
            </p>
          </div>
        </div>
      </section>

      {/* Interactive Spot Estimator + Direct Quote Inquiry Form */}
      <section id="quote-section" className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
        <div className="grid gap-8 lg:grid-cols-12">
          {/* Left: Estimator */}
          <div className="min-w-0 lg:col-span-5 rounded-3xl border border-stone-800 bg-[#24211f] p-5 text-white shadow-lg sm:p-6">
            <div className="font-mono text-[11px] font-bold uppercase text-[#f4d06f]">
              BENCHMARK SPOT FTL CALCULATOR
            </div>
            <h2 className="mt-1 text-xl font-extrabold">
              Check Indicative NCR Freight Rates
            </h2>
            <p className="mt-1 text-xs text-stone-400">
              All-inclusive container rates (Toll &amp; Green Tax included).
            </p>

            <div className="mt-5 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-stone-300">
                  Pick-up Industrial Zone
                </label>
                <select
                  value={origin}
                  onChange={(e) => setOrigin(e.target.value)}
                  className="w-full rounded-xl border border-stone-700 bg-stone-900 p-2.5 text-white"
                >
                  <option>Noida Sector 63, UP</option>
                  <option>Greater Noida Ecotech / Surajpur, UP</option>
                  <option>Ghaziabad Sahibabad Site-IV, UP</option>
                  <option>IMT Manesar / Gurugram, HR</option>
                  <option>Faridabad / Ballabgarh, HR</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-stone-300">
                  Destination Corridor
                </label>
                <select
                  value={laneId}
                  onChange={(e) => setLaneId(e.target.value)}
                  className="w-full rounded-xl border border-stone-700 bg-stone-900 p-2.5 text-white"
                >
                  {NCR_BENCHMARK_LANES.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.destination} (~{l.approxKm} km)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-stone-300">
                  Closed Container Type
                </label>
                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                  {FLEET_MATRIX.map((f) => (
                    <button
                      key={f.type}
                      type="button"
                      onClick={() => setVehicleType(f.type)}
                      className={`rounded-lg border px-2 py-2 font-mono text-[11px] font-bold transition ${
                        vehicleType === f.type
                          ? 'border-[#e85d3f] bg-[#e85d3f] text-white'
                          : 'border-stone-700 bg-stone-900 text-stone-300'
                      }`}
                    >
                      {f.type.replace(' Closed', '')}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-5 rounded-2xl border border-stone-800 bg-[#181614] p-4">
              <div className="flex items-baseline justify-between">
                <span className="text-xs text-stone-400">Indicative Quote</span>
                <span className="font-mono text-2xl font-extrabold text-[#f4d06f]">
                  {formatINR(quote)}
                </span>
              </div>
              <div className="mt-2 space-y-1 font-mono text-[11px] text-stone-300">
                <div className="flex justify-between">
                  <span>Dimensions / Payload:</span>
                  <span>
                    {spec.dimensions} • {spec.payload}
                  </span>
                </div>
                <div className="flex justify-between text-emerald-400">
                  <span>Tax Terms:</span>
                  <span>5% GST RCM • 0% TDS</span>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Live Quote & Vendor Packet Request Form */}
          <div className="min-w-0 lg:col-span-7">
            <QuoteInquiryForm firm={firm} />
          </div>
        </div>
      </section>

      {/* Fleet & Express Lanes Preview */}
      <section className="border-y border-stone-200 bg-white px-4 py-14 sm:px-6">
        <div className="mx-auto max-w-7xl">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-2">
            <div>
              <div className="font-mono text-xs font-bold uppercase text-[#e85d3f]">
                CLOSED-BODY FLEET MATRIX
              </div>
              <h2 className="mt-1 text-2xl font-extrabold text-[#24211f]">
                Dedicated Containers for High-Value B2B Cargo
              </h2>
            </div>
            <Link
              href="/services"
              className="inline-flex items-center gap-1 text-xs font-extrabold text-[#e85d3f] hover:underline"
            >
              View All Corridors &amp; Benchmark Rates <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {FLEET_MATRIX.map((f) => (
              <div
                key={f.type}
                className="rounded-2xl border border-stone-200 bg-[#f6f4f1] p-4"
              >
                <div className="flex items-center justify-between">
                  <Truck className="h-5 w-5 text-[#e85d3f]" />
                  <span className="rounded-full bg-[#24211f] px-2 py-0.5 font-mono text-[10px] font-bold text-[#f4d06f]">
                    {f.payload}
                  </span>
                </div>
                <h3 className="mt-3 text-sm font-extrabold text-[#24211f]">{f.type}</h3>
                <div className="mt-0.5 font-mono text-[11px] text-stone-500">
                  {f.dimensions}
                </div>
                <p className="mt-2 text-xs text-stone-600">{f.useCases}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Security & Compliance Showcase with Flow Video + Fallback */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
        <div className="grid items-center gap-8 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-6">
            <div className="overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-lg">
              <FlowVideoPlayer
                asset={FLOW_MEDIA_ASSETS['bolt-seal-sop']}
                className="w-full"
              />
            </div>
          </div>

          <div className="min-w-0 lg:col-span-6 space-y-4">
            <div className="inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 font-mono text-[10px] font-bold text-emerald-900 sm:text-xs">
              <ShieldCheck className="h-4 w-4" /> ZERO-THEFT &amp; GST AUDIT READY
            </div>
            <h2 className="text-2xl font-extrabold text-[#24211f] sm:text-3xl">
              Numbered Bolt Seals, mParivahan KYC &amp; CGST Rule 54(3) LRs
            </h2>
            <p className="text-sm leading-relaxed text-stone-600">
              Every dispatch includes live RC &amp; HMV Driver License verification, 3-stage
              geotagged loading photos, numbered steel Bolt Seal lock, E-Way Bill Part-B
              updation under our GSTIN ({firm.gstin}), and 100% digital NEFT/IMPS banking.
            </p>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="flex items-center gap-2 rounded-xl border border-stone-200 bg-white p-3 font-semibold">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" /> 5% GST RCM (GSTR-2B
                Match)
              </div>
              <div className="flex items-center gap-2 rounded-xl border border-stone-200 bg-white p-3 font-semibold">
                <FileCheck2 className="h-4 w-4 text-emerald-600" /> 0% TDS u/s 393(4)
              </div>
            </div>
            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="button"
                onClick={() => setActiveVideo(FLOW_MEDIA_ASSETS['bolt-seal-sop'])}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#e85d3f] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-[#d14c30]"
              >
                <PlayCircle className="h-4 w-4" /> Watch Gate SOP Demo
              </button>
              <Link
                href="/compliance"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#24211f] px-4 py-2.5 text-xs font-bold text-[#f4d06f]"
              >
                Explore 10-Point SOP &amp; GST RCM <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                href="/signup?portal=client"
                className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-xs font-bold text-[#24211f]"
              >
                <Building2 className="h-3.5 w-3.5 text-[#e85d3f]" /> Open Factory Account
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* NCR Industrial Clusters */}
      <section className="border-t border-stone-200 bg-white px-4 py-12 sm:px-6">
        <div className="mx-auto max-w-7xl">
          <h2 className="flex items-center gap-2 text-lg font-extrabold text-[#24211f]">
            <MapPin className="h-5 w-5 text-[#e85d3f]" />
            Delhi NCR Industrial Clusters Covered Daily
          </h2>
          <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {NCR_INDUSTRIAL_HUBS.map((h) => (
              <div
                key={h.zone}
                className="rounded-2xl border border-stone-200 bg-[#f6f4f1] p-4 text-xs"
              >
                <div className="font-extrabold text-[#24211f]">{h.zone}</div>
                <p className="mt-1 text-stone-600">{h.clusters}</p>
                <div className="mt-2 font-mono text-[10px] font-bold text-[#e85d3f]">
                  {h.idealVehicles}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <PublicFooter firm={firm} />
      <SopVideoModal asset={activeVideo} onClose={() => setActiveVideo(null)} />
    </div>
  );
}

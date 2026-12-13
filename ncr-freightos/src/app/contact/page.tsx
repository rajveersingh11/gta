import React from 'react';
import { Mail, MapPin, Phone } from 'lucide-react';
import { getServerSession } from '@/lib/auth/session';
import { getFirmSettings } from '@/lib/data/repository';
import { NCR_INDUSTRIAL_HUBS } from '@/lib/constants/rateCard';
import { PublicFooter, PublicNavbar } from '@/components/website/SiteChrome';
import { QuoteInquiryForm } from '@/components/website/QuoteInquiryForm';

export const dynamic = 'force-dynamic';

export default async function ContactPage() {
  const [session, firm] = await Promise.all([getServerSession(), getFirmSettings()]);

  return (
    <div className="min-h-screen flex flex-col bg-[#f6f4f1] text-[#24211f]">
      <PublicNavbar firm={firm} session={session} />

      <section className="border-b border-stone-800 bg-[#24211f] px-4 py-12 text-white sm:px-6">
        <div className="mx-auto max-w-7xl">
          <div className="font-mono text-xs font-bold uppercase text-[#f4d06f]">
            24×7 DISPATCH DESK &amp; VENDOR ONBOARDING
          </div>
          <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">
            Request a Spot Container or Vendor Registration Packet
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-stone-300">
            Serving Noida, Greater Noida, Ghaziabad, Gurugram/Manesar, and Faridabad industrial
            estates with 2–4 hour spot container placement.
          </p>
        </div>
      </section>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-12 sm:px-6">
        <div className="grid gap-8 lg:grid-cols-12">
          <div className="lg:col-span-5 space-y-5">
            <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm space-y-3 text-xs">
              <h2 className="text-base font-extrabold text-[#24211f]">
                {firm.trade_name} — Registered Office
              </h2>
              <p className="text-stone-600">{firm.registered_address}</p>
              <div className="space-y-2 pt-2 font-mono">
                <div className="flex items-center gap-2 font-bold">
                  <Phone className="h-4 w-4 text-[#e85d3f]" /> {firm.ops_phone}
                </div>
                <div className="flex items-center gap-2 text-stone-700">
                  <Mail className="h-4 w-4 text-[#e85d3f]" /> {firm.accounts_email}
                </div>
              </div>
              <div className="rounded-xl bg-stone-100 p-3 font-mono text-[11px] text-stone-700">
                GSTIN: {firm.gstin} • PAN: {firm.pan} • SAC: {firm.sac_code}
              </div>
            </div>

            <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#24211f]">
                <MapPin className="h-4 w-4 text-[#e85d3f]" /> NCR Cluster Dispatch Windows
              </h3>
              <div className="mt-3 space-y-2.5 text-xs">
                {NCR_INDUSTRIAL_HUBS.map((h) => (
                  <div
                    key={h.zone}
                    className="rounded-xl border border-stone-200 bg-[#f6f4f1] p-3"
                  >
                    <div className="flex justify-between font-bold">
                      <span>{h.zone}</span>
                      <span className="font-mono text-[10px] text-[#e85d3f]">
                        {h.bestWindow}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-stone-600">{h.clusters}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="lg:col-span-7">
            <QuoteInquiryForm firm={firm} />
          </div>
        </div>
      </main>

      <PublicFooter firm={firm} />
    </div>
  );
}

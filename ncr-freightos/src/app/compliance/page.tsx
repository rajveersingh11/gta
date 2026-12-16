import React from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, FileCheck2, ShieldCheck } from 'lucide-react';
import { getServerSession } from '@/lib/auth/session';
import { getFirmSettings } from '@/lib/data/repository';
import {
  TEN_POINT_KYC_STEPS,
  VENDOR_ONBOARDING_DOCS,
} from '@/lib/constants/rateCard';
import { FLOW_MEDIA_ASSETS } from '@/lib/constants/mediaAssets';
import { PublicFooter, PublicNavbar } from '@/components/website/SiteChrome';
import { FlowVideoPlayer } from '@/components/ui/FlowVideoPlayer';

export const dynamic = 'force-dynamic';

export default async function CompliancePage() {
  const [session, firm] = await Promise.all([getServerSession(), getFirmSettings()]);

  return (
    <div className="min-h-screen flex flex-col bg-[#f6f4f1] text-[#24211f]">
      <PublicNavbar firm={firm} session={session} />

      <section className="border-b border-stone-800 bg-[#24211f] px-4 py-12 text-white sm:px-6">
        <div className="mx-auto max-w-7xl">
          <div className="font-mono text-xs font-bold uppercase text-[#f4d06f]">
            GST RCM • 0% TDS • 10-POINT GATE SECURITY SOP
          </div>
          <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">
            Built for Factory Finance, Tax Audit &amp; Zero Cargo Loss
          </h1>
          <p className="mt-3 max-w-2xl text-sm text-stone-300">
            Operating as a legally compliant Goods Transport Agency under CGST Rule 54(3), 5%
            Reverse Charge Mechanism (SAC {firm.sac_code}), and Section 393(4) 0% TDS.
          </p>
        </div>
      </section>

      <main className="mx-auto w-full max-w-7xl flex-1 space-y-12 px-4 py-12 sm:px-6">
        {/* Tax Cards */}
        <div className="grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-stone-200 bg-white p-6">
            <div className="font-mono text-xs font-bold text-[#e85d3f]">
              GST COMPLIANCE (FY 2026–27)
            </div>
            <h2 className="mt-1 text-xl font-extrabold">
              5% Reverse Charge Mechanism (RCM)
            </h2>
            <ul className="mt-4 space-y-2.5 text-xs text-stone-700">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  SAC Code <strong>{firm.sac_code}</strong> / 996791 per Section 9(3) of CGST
                  Act &amp; Notification No. 13/2017-CT(R).
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  <strong>₹0 GST charged on our freight invoice</strong>; factory deposits 5%
                  RCM directly and claims 100% Input Tax Credit.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  All invoices reported in monthly <strong>GSTR-1 Table 4B</strong> with your
                  GSTIN so your GSTR-2B auto-populates cleanly.
                </span>
              </li>
            </ul>
          </div>

          <div className="rounded-2xl border border-stone-200 bg-white p-6">
            <div className="font-mono text-xs font-bold text-[#e85d3f]">
              INCOME TAX ACT, 2025
            </div>
            <h2 className="mt-1 text-xl font-extrabold">
              0% TDS Exemption u/s 393(4) [194C(6)]
            </h2>
            <ul className="mt-4 space-y-2.5 text-xs text-stone-700">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  Under Section 393(4), Table Sl. No. 8(a) (erstwhile Sec 194C(6)), zero TDS is
                  deductible when owning ≤ 10 goods carriages with valid PAN &amp; signed
                  declaration.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  Valid PAN (<span className="font-mono">{firm.pan}</span>) + signed FY 2026–27
                  declaration furnished on letterhead before Trip #1.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  100% bank-to-bank NEFT / IMPS / RTGS transactions—zero cash payments.
                </span>
              </li>
            </ul>
          </div>
        </div>

        {/* 5-Doc Packet */}
        <div className="rounded-2xl border border-stone-200 bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 pb-4">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-extrabold">
                <FileCheck2 className="h-5 w-5 text-[#e85d3f]" />
                5-Document Factory Vendor Onboarding Packet
              </h2>
              <p className="text-xs text-stone-600">
                Complete audit kit ready for immediate ERP vendor code creation.
              </p>
            </div>
            <Link
              href="/contact#quote-form"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#e85d3f] px-4 py-2 text-xs font-extrabold text-white"
            >
              Request Onboarding Packet <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {VENDOR_ONBOARDING_DOCS.map((d) => (
              <div
                key={d.number}
                className="rounded-xl border border-stone-200 bg-[#f6f4f1] p-4 text-xs"
              >
                <div className="font-bold text-[#24211f]">
                  {d.number}. {d.name}
                </div>
                <p className="mt-1 text-stone-700">{d.requirement}</p>
                <p className="mt-1 text-[11px] text-stone-500">{d.purpose}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Visual Gate SOP Briefing */}
        <div className="rounded-2xl border border-stone-200 bg-white p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-3">
            <div>
              <div className="font-mono text-xs font-bold uppercase text-[#e85d3f]">
                VISUAL SECURITY WALKTHROUGH
              </div>
              <h2 className="mt-0.5 text-lg font-extrabold text-[#24211f]">
                Gate Leak Test &amp; Bolt Seal Inspection Briefing
              </h2>
            </div>
            <span className="rounded-full bg-stone-100 px-3 py-1 font-mono text-[11px] font-bold text-stone-700">
              Steps 5–8 • EN / HI Subtitles
            </span>
          </div>
          <div className="grid gap-6 md:grid-cols-2">
            <div className="overflow-hidden rounded-2xl border border-stone-200 bg-[#f6f4f1]">
              <FlowVideoPlayer asset={FLOW_MEDIA_ASSETS['leak-test-sop']} />
              <div className="p-3.5">
                <div className="text-xs font-extrabold text-[#24211f]">
                  {FLOW_MEDIA_ASSETS['leak-test-sop'].title}
                </div>
                <div className="mt-0.5 text-[11px] text-stone-600">
                  {FLOW_MEDIA_ASSETS['leak-test-sop'].subtitle}
                </div>
              </div>
            </div>
            <div className="overflow-hidden rounded-2xl border border-stone-200 bg-[#f6f4f1]">
              <FlowVideoPlayer asset={FLOW_MEDIA_ASSETS['bolt-seal-sop']} />
              <div className="p-3.5">
                <div className="text-xs font-extrabold text-[#24211f]">
                  {FLOW_MEDIA_ASSETS['bolt-seal-sop'].title}
                </div>
                <div className="mt-0.5 text-[11px] text-stone-600">
                  {FLOW_MEDIA_ASSETS['bolt-seal-sop'].subtitle}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 10-Point Gate SOP */}
        <div>
          <h2 className="flex items-center gap-2 text-lg font-extrabold text-[#24211f]">
            <ShieldCheck className="h-5 w-5 text-[#e85d3f]" />
            Mandatory 10-Point Loading Security &amp; Gate SOP
          </h2>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {TEN_POINT_KYC_STEPS.map((s) => (
              <div
                key={s.key}
                className="rounded-2xl border border-stone-200 bg-white p-4 text-xs shadow-sm"
              >
                <div className="font-bold text-[#24211f]">
                  {s.step}. {s.title}
                </div>
                <p className="mt-1 text-stone-700">{s.action}</p>
                <p className="mt-1 text-[11px] font-semibold text-rose-700">
                  Reject Trigger: {s.redFlag}
                </p>
              </div>
            ))}
          </div>
        </div>
      </main>

      <PublicFooter firm={firm} />
    </div>
  );
}

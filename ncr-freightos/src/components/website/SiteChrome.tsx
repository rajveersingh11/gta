'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowRight, LogIn, Mail, Phone, ShieldCheck, Truck } from 'lucide-react';
import { FirmSettings, SessionContext } from '@/types/freight';

const NAV_LINKS = [
  { href: '/', label: 'Home' },
  { href: '/services', label: 'Fleet & Lanes' },
  { href: '/compliance', label: 'GST & Security' },
  { href: '/track', label: 'Track LR' },
  { href: '/contact', label: 'Contact & Quote' },
];

export function PublicNavbar({
  firm,
  session,
}: {
  firm: FirmSettings;
  session: SessionContext | null;
}) {
  const pathname = usePathname();

  const portalMap = {
    admin: '/admin/dispatch',
    client: '/client/book',
    partner: '/partner/loads',
    driver: '/',
  };

  return (
    <div className="sticky top-0 z-40">
      {/* Top Dispatch Utility Strip */}
      <div className="border-b border-stone-800 bg-[#181614] px-4 py-1.5 text-[11px] text-stone-300">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <a
              href={`tel:${firm.ops_phone}`}
              className="inline-flex items-center gap-1 font-mono font-semibold text-[#f4d06f] hover:underline"
            >
              <Phone className="h-3 w-3" /> 24×7 Dispatch: {firm.ops_phone}
            </a>
            <span className="hidden text-stone-500 sm:inline">|</span>
            <span className="hidden sm:inline">
              GSTIN: <strong className="font-mono text-stone-200">{firm.gstin}</strong> • 5%
              RCM (SAC {firm.sac_code}) • 0% TDS Sec 393(4)
            </span>
          </div>
          <div className="flex items-center gap-3 font-semibold">
            <Link href="/signup?portal=partner" className="text-stone-300 hover:text-[#f4d06f]">
              Attach Your Truck
            </Link>
            <span className="text-stone-600">•</span>
            <Link href="/track" className="text-stone-300 hover:text-[#f4d06f]">
              Track LR
            </Link>
          </div>
        </div>
      </div>

      {/* Main Public Business Header */}
      <header className="border-b border-stone-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#24211f] text-[#f4d06f] shadow-sm">
              <Truck className="h-5 w-5 text-[#e85d3f]" />
            </div>
            <div>
              <div className="text-base font-extrabold tracking-tight text-[#24211f]">
                {firm.trade_name}
              </div>
              <div className="font-mono text-[10px] font-bold uppercase text-stone-500">
                Closed-Container GTA • Delhi NCR &amp; North India
              </div>
            </div>
          </Link>

          <nav className="flex flex-wrap items-center gap-1 sm:gap-2">
            {NAV_LINKS.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    active
                      ? 'bg-[#24211f] text-[#f4d06f]'
                      : 'text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            {session ? (
              <Link
                href={portalMap[session.role]}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#e85d3f] px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-[#d14c30]"
              >
                My Portal ({session.role.toUpperCase()}) <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-bold text-[#24211f] hover:bg-stone-100"
                >
                  <LogIn className="h-3.5 w-3.5 text-[#e85d3f]" /> Login
                </Link>
                <Link
                  href="/contact#quote-form"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#e85d3f] px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-[#d14c30]"
                >
                  Book / Get Quote
                </Link>
              </>
            )}
          </div>
        </div>
      </header>
    </div>
  );
}

export function PublicFooter({ firm }: { firm: FirmSettings }) {
  return (
    <footer className="border-t border-stone-800 bg-[#24211f] text-stone-300">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="grid gap-8 md:grid-cols-4">
          <div className="md:col-span-2">
            <div className="flex items-center gap-2.5 text-white">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#e85d3f]">
                <Truck className="h-5 w-5 text-white" />
              </div>
              <div>
                <div className="text-base font-extrabold">{firm.trade_name}</div>
                <div className="font-mono text-[10px] text-[#f4d06f]">
                  GOODS TRANSPORT AGENCY • ZERO OWNED TRUCKS MODEL
                </div>
              </div>
            </div>
            <p className="mt-3 max-w-md text-xs leading-relaxed text-stone-400">
              Dedicated Backup Spot Container Partner for SME manufacturers across Noida,
              Greater Noida, Ghaziabad, Gurugram/Manesar, and Faridabad. 100% weatherproof
              14ft, 17ft, 20ft, 32ft SXL &amp; MXL closed-body trucks with CGST Rule 54(3)
              documentation.
            </p>
            <div className="mt-4 flex flex-wrap gap-2 font-mono text-[11px]">
              <span className="rounded bg-stone-900 px-2.5 py-1 text-stone-200">
                GSTIN: {firm.gstin}
              </span>
              <span className="rounded bg-stone-900 px-2.5 py-1 text-stone-200">
                PAN: {firm.pan}
              </span>
              <span className="rounded bg-stone-900 px-2.5 py-1 text-stone-200">
                Udyam: {firm.udyam_no}
              </span>
            </div>
          </div>

          <div>
            <div className="font-mono text-xs font-bold uppercase text-[#f4d06f]">
              Business Services
            </div>
            <ul className="mt-3 space-y-2 text-xs">
              <li>
                <Link href="/services" className="hover:text-white">
                  Closed Container Fleet (14ft–32ft)
                </Link>
              </li>
              <li>
                <Link href="/compliance" className="hover:text-white">
                  5% GST RCM &amp; 0% TDS Compliance
                </Link>
              </li>
              <li>
                <Link href="/track" className="hover:text-white">
                  Track LR Consignment
                </Link>
              </li>
              <li>
                <Link href="/contact" className="hover:text-white">
                  Request 5-Doc Vendor Packet
                </Link>
              </li>
              <li>
                <Link href="/signup?portal=client" className="hover:text-white">
                  Factory Client Registration
                </Link>
              </li>
              <li>
                <Link href="/signup?portal=partner" className="hover:text-white">
                  Fleet Owner / Truck Attachment
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <div className="font-mono text-xs font-bold uppercase text-[#f4d06f]">
              24×7 NCR Dispatch Desk
            </div>
            <div className="mt-3 space-y-2 text-xs">
              <p className="text-stone-400">{firm.registered_address}</p>
              <p className="flex items-center gap-1.5 font-mono text-white">
                <Phone className="h-3.5 w-3.5 text-[#e85d3f]" /> {firm.ops_phone}
              </p>
              <p className="flex items-center gap-1.5 font-mono text-stone-300">
                <Mail className="h-3.5 w-3.5 text-[#e85d3f]" /> {firm.accounts_email}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-stone-800 pt-6 text-[11px] text-stone-400">
          <div>
            © {new Date().getFullYear()} {firm.trade_name}. Operated on NCR FreightOS.
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/login?portal=client" className="hover:text-white">
              Client Login
            </Link>
            <Link href="/login?portal=partner" className="hover:text-white">
              Truck Owner Login
            </Link>
            <Link
              href="/login?portal=admin"
              className="inline-flex items-center gap-1 text-stone-300 hover:text-[#f4d06f]"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-[#e85d3f]" /> Staff / Admin Dispatch
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}

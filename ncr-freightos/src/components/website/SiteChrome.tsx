'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowRight, LogIn, Mail, Menu, Phone, ShieldCheck, Truck, X } from 'lucide-react';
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
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  const portalMap = {
    admin: '/admin/dispatch',
    client: '/client/book',
    partner: '/partner/loads',
    driver: '/',
  };

  return (
    <div className="sticky top-0 z-40">
      {/* Top Dispatch Utility Strip */}
      <div className="border-b border-stone-800 bg-[#181614] px-4 py-1 text-[11px] text-stone-300 sm:py-1.5">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-3">
            <a
              href={`tel:${firm.ops_phone}`}
              className="inline-flex min-h-[28px] items-center gap-1 truncate font-mono font-semibold text-[#f4d06f] hover:underline sm:min-h-0"
            >
              <Phone className="h-3 w-3 shrink-0" />
              <span className="truncate">24×7 Dispatch: {firm.ops_phone}</span>
            </a>
            <span className="hidden text-stone-500 md:inline">|</span>
            <span className="hidden md:inline">
              GSTIN: <strong className="font-mono text-stone-200">{firm.gstin}</strong> • 5%
              RCM (SAC {firm.sac_code}) • 0% TDS Sec 393(4)
            </span>
          </div>
          <div className="hidden items-center gap-3 font-semibold sm:flex">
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
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6 lg:py-3.5">
          <Link href="/" className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#24211f] text-[#f4d06f] shadow-sm sm:h-10 sm:w-10">
              <Truck className="h-5 w-5 text-[#e85d3f]" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-extrabold tracking-tight text-[#24211f] sm:text-base">
                {firm.trade_name}
              </div>
              <div className="hidden truncate font-mono text-[10px] font-bold uppercase text-stone-500 sm:block">
                Closed-Container GTA • Delhi NCR &amp; North India
              </div>
            </div>
          </Link>

          <nav className="hidden items-center gap-1 lg:flex xl:gap-2">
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

          <div className="hidden items-center gap-2 lg:flex">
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

          <button
            type="button"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((prev) => !prev)}
            className="inline-flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-xl border border-stone-300 bg-white text-[#24211f] hover:bg-stone-100 lg:hidden"
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {menuOpen && (
          <div className="border-t border-stone-200 bg-white px-4 pb-4 pt-2 lg:hidden">
            <nav className="flex flex-col gap-1">
              {NAV_LINKS.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMenuOpen(false)}
                    className={`flex min-h-[42px] items-center rounded-xl px-3 text-sm font-bold transition ${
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

            <div className="mt-3 grid gap-2 border-t border-stone-200 pt-3 sm:grid-cols-2">
              {session ? (
                <Link
                  href={portalMap[session.role]}
                  onClick={() => setMenuOpen(false)}
                  className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#e85d3f] px-4 text-xs font-extrabold text-white sm:col-span-2"
                >
                  My Portal ({session.role.toUpperCase()}) <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              ) : (
                <>
                  <Link
                    href="/login"
                    onClick={() => setMenuOpen(false)}
                    className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-stone-300 bg-white px-4 text-xs font-bold text-[#24211f]"
                  >
                    <LogIn className="h-3.5 w-3.5 text-[#e85d3f]" /> Login
                  </Link>
                  <Link
                    href="/contact#quote-form"
                    onClick={() => setMenuOpen(false)}
                    className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#e85d3f] px-4 text-xs font-extrabold text-white"
                  >
                    Book / Get Quote
                  </Link>
                </>
              )}
              <Link
                href="/signup?portal=partner"
                onClick={() => setMenuOpen(false)}
                className="inline-flex min-h-[40px] items-center justify-center rounded-xl bg-[#f6f4f1] px-4 text-xs font-bold text-[#24211f] sm:col-span-2"
              >
                Attach Your Truck
              </Link>
            </div>
          </div>
        )}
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

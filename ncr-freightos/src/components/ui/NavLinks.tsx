'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Building2,
  Bell,
  Ban,
  Calculator,
  ClipboardList,
  FileCheck2,
  FileText,
  Film,
  IndianRupee,
  History,
  LayoutDashboard,
  MapPinned,
  FileSpreadsheet,
  BarChart3,
  Menu,
  UserRoundCog,
  PackagePlus,
  PackageSearch,
  Repeat,
  Settings,
  Truck,
  Users,
  X,
} from 'lucide-react';

const ICON_MAP = {
  dispatch: LayoutDashboard,
  billing: FileText,
  rates: Calculator,
  masters: Building2,
  media: Film,
  audit: History,
  notifications: Bell,
  locations: MapPinned,
  cancellations: Ban,
  reconciliation: FileSpreadsheet,
  fleetAnalytics: BarChart3,
  accountChanges: UserRoundCog,
  users: Users,
  book: PackagePlus,
  repeat: Repeat,
  shipments: Truck,
  vault: FileCheck2,
  loads: PackageSearch,
  trips: ClipboardList,
  khata: IndianRupee,
  fleet: Truck,
} as const;

export type NavIconName = keyof typeof ICON_MAP;

export interface NavItem {
  href: string;
  label: string;
  icon: NavIconName;
}

export function AdminSidebarNav({
  items,
  firmTradeName,
  firmGstin,
}: {
  items: NavItem[];
  firmTradeName?: string;
  firmGstin?: string;
}) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  const activeItem = items.find(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`)
  );

  return (
    <>
      {/* Compact mobile/tablet bar (<1024px) */}
      <div className="flex items-center justify-between gap-2 px-4 py-2.5 lg:hidden">
        <Link href="/" className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#e85d3f] text-white">
            <Truck className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-extrabold text-white">
              {activeItem?.label || 'Admin Dispatch'}
            </div>
            <div className="font-mono text-[10px] text-[#f4d06f]">
              NCR FreightOS Admin
            </div>
          </div>
        </Link>
        <button
          type="button"
          aria-label={drawerOpen ? 'Close admin menu' : 'Open admin menu'}
          aria-expanded={drawerOpen}
          onClick={() => setDrawerOpen((prev) => !prev)}
          className="inline-flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-xl border border-stone-700 bg-stone-900 text-white hover:bg-stone-800"
        >
          {drawerOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile slide-over drawer (<1024px) */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-black/60 lg:hidden"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Admin navigation"
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-72 max-w-[85vw] flex-col bg-[#24211f] text-stone-100 shadow-lg"
          >
            <div className="flex items-center justify-between border-b border-stone-800 p-4">
              <div className="min-w-0">
                <div className="truncate text-sm font-extrabold text-white">
                  {firmTradeName || 'NCR FreightOS'}
                </div>
                {firmGstin && (
                  <div className="font-mono text-[10px] text-[#f4d06f]">
                    GSTIN: {firmGstin}
                  </div>
                )}
              </div>
              <button
                type="button"
                aria-label="Close admin menu"
                onClick={() => setDrawerOpen(false)}
                className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg bg-stone-800 text-stone-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 overflow-y-auto p-3">
              {items.map((item) => {
                const Icon = ICON_MAP[item.icon];
                const active =
                  pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setDrawerOpen(false)}
                    className={`flex min-h-[42px] items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                      active
                        ? 'bg-[#e85d3f] text-white'
                        : 'text-stone-300 hover:bg-stone-800 hover:text-white'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        active ? 'text-[#f4d06f]' : 'text-[#e85d3f]'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </nav>
            <div className="border-t border-stone-800 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              <Link
                href="/admin/masters#firm-settings"
                onClick={() => setDrawerOpen(false)}
                className="flex min-h-[40px] items-center gap-2 rounded-xl px-3 text-xs font-semibold text-stone-300 hover:bg-stone-800 hover:text-[#f4d06f]"
              >
                <Settings className="h-4 w-4" /> Edit Firm &amp; Bank Details
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Permanent desktop sidebar (lg+) */}
      <nav className="hidden flex-col gap-1 p-3 lg:flex">
        {items.map((item) => {
          const Icon = ICON_MAP[item.icon];
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition ${
                active
                  ? 'bg-[#e85d3f] text-white shadow-sm'
                  : 'text-stone-300 hover:bg-stone-800 hover:text-white'
              }`}
            >
              <Icon className={`h-4 w-4 ${active ? 'text-[#f4d06f]' : 'text-[#e85d3f]'}`} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </>
  );
}

export function ClientHeaderNav({
  items,
  companyBadge,
}: {
  items: NavItem[];
  companyBadge?: string;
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

  return (
    <>
      <button
        type="button"
        aria-label={menuOpen ? 'Close client menu' : 'Open client menu'}
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((prev) => !prev)}
        className="inline-flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-xl border border-stone-700 bg-stone-900 text-white hover:bg-stone-800 md:hidden"
      >
        {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
      </button>

      <nav className="hidden flex-wrap items-center gap-1.5 text-xs font-semibold md:flex">
        {items.map((item) => {
          const Icon = ICON_MAP[item.icon];
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                active
                  ? 'bg-[#e85d3f] text-white'
                  : 'text-stone-200 hover:bg-stone-800'
              }`}
            >
              <Icon className={`h-3.5 w-3.5 ${active ? 'text-[#f4d06f]' : 'text-[#e85d3f]'}`} />
              {item.label}
            </Link>
          );
        })}
      </nav>

      {menuOpen && (
        <div className="w-full space-y-2 border-t border-stone-800 pt-3 md:hidden">
          {companyBadge && (
            <div className="truncate rounded-lg border border-stone-700 bg-stone-900 px-3 py-1.5 font-mono text-[10px] text-stone-200">
              {companyBadge}
            </div>
          )}
          <nav className="grid gap-1 text-xs font-semibold">
            {items.map((item) => {
              const Icon = ICON_MAP[item.icon];
              const active =
                pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  className={`flex min-h-[42px] items-center gap-2 rounded-xl px-3 py-2 transition ${
                    active
                      ? 'bg-[#e85d3f] text-white'
                      : 'text-stone-200 hover:bg-stone-800'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? 'text-[#f4d06f]' : 'text-[#e85d3f]'
                    }`}
                  />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>
      )}
    </>
  );
}

export function PartnerNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <>
      <nav className="hidden gap-1.5 sm:flex">
        {items.map((t) => {
          const active = pathname === t.href || pathname.startsWith(`${t.href}/`);
          return (
            <Link
              key={t.href}
              href={t.href}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                active
                  ? 'bg-[#e85d3f] text-white'
                  : 'text-stone-200 hover:bg-stone-800'
              }`}
            >
              {t.label}
            </Link>
          );
        })}
      </nav>

      <nav className="fixed bottom-0 left-0 right-0 z-40 grid grid-cols-4 border-t border-stone-800 bg-[#24211f] pb-[env(safe-area-inset-bottom)] text-stone-300 sm:hidden">
        {items.map((t) => {
          const Icon = ICON_MAP[t.icon];
          const active = pathname === t.href || pathname.startsWith(`${t.href}/`);
          return (
            <Link
              key={t.href}
              href={t.href}
              className={`flex min-h-[52px] flex-col items-center justify-center gap-1 py-2 text-[11px] font-semibold ${
                active ? 'bg-[#e85d3f]/15 text-[#f4d06f]' : 'text-stone-300 hover:text-[#f4d06f]'
              }`}
            >
              <Icon className={`h-4 w-4 ${active ? 'text-[#f4d06f]' : 'text-[#e85d3f]'}`} />
              <span>{t.label}</span>
            </Link>
          );
        })}
      </nav>
    </>
  );
}

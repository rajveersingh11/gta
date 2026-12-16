'use client';

import React from 'react';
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
  UserRoundCog,
  PackagePlus,
  PackageSearch,
  Repeat,
  Truck,
  Users,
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

export function AdminSidebarNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <nav className="flex flex-row gap-1 overflow-x-auto p-3 lg:flex-col">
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
  );
}

export function ClientHeaderNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <nav className="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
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

      <nav className="fixed bottom-0 left-0 right-0 z-40 grid grid-cols-4 border-t border-stone-800 bg-[#24211f] text-stone-300 sm:hidden">
        {items.map((t) => {
          const Icon = ICON_MAP[t.icon];
          const active = pathname === t.href || pathname.startsWith(`${t.href}/`);
          return (
            <Link
              key={t.href}
              href={t.href}
              className={`flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-semibold ${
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

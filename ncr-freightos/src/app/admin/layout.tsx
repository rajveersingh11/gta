import React from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Settings, Truck } from 'lucide-react';
import { getServerSession } from '@/lib/auth/session';
import { getFirmSettings } from '@/lib/data/repository';
import { RoleSwitcherBanner } from '@/components/ui/RoleSwitcherBanner';
import { AdminSidebarNav, NavItem } from '@/components/ui/NavLinks';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getServerSession();
  if (!session || session.role !== 'admin') {
    redirect('/login?portal=admin&next=/admin/dispatch');
  }

  const firm = await getFirmSettings();

  const navItems: NavItem[] = [
    { href: '/admin/dispatch', label: 'Dispatch & 80/20 Ledger', icon: 'dispatch' },
    { href: '/admin/billing', label: 'LR, RCM Billing & GSTR-1', icon: 'billing' },
    { href: '/admin/rates', label: 'Rate Card & WhatsApp', icon: 'rates' },
    { href: '/admin/masters', label: 'Clients, Fleet & Firm', icon: 'masters' },
    { href: '/admin/media', label: 'Flow Media Studio', icon: 'media' },
    { href: '/admin/audit', label: 'Audit History', icon: 'audit' },
    { href: '/admin/notifications', label: 'Notification Queue', icon: 'notifications' },
    { href: '/admin/locations', label: 'Live Locations', icon: 'locations' },
    { href: '/admin/cancellations', label: 'Cancellation Review', icon: 'cancellations' },
    { href: '/admin/reconciliation', label: 'UTR Reconciliation', icon: 'reconciliation' },
    { href: '/admin/fleet-analytics', label: 'Fleet Analytics & Costs', icon: 'fleetAnalytics' },
    { href: '/admin/account-changes', label: 'Client Account Approvals', icon: 'accountChanges' },
    { href: '/admin/users', label: 'Users & Access', icon: 'users' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#f6f4f1]">
      <RoleSwitcherBanner
        currentRole={session.role}
        displayName={session.displayName || session.email}
        isDemo={session.isDemo}
      />

      <div className="flex flex-1 flex-col lg:flex-row">
        <aside className="w-full shrink-0 bg-[#24211f] text-stone-100 lg:w-64 lg:min-h-[calc(100vh-36px)]">
          <div className="hidden border-b border-stone-800 p-5 lg:block">
            <Link href="/" className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#e85d3f] text-white">
                <Truck className="h-5 w-5" />
              </div>
              <div>
                <div className="text-sm font-extrabold tracking-tight text-white">
                  NCR FreightOS
                </div>
                <div className="font-mono text-[10px] text-[#f4d06f]">
                  ADMIN DISPATCH
                </div>
              </div>
            </Link>
            <div className="mt-3 rounded-lg bg-stone-900/90 p-2.5 text-[11px] text-stone-300">
              <div className="truncate font-semibold text-white">{firm.trade_name}</div>
              <div className="font-mono text-[10px] text-stone-400">
                GSTIN: {firm.gstin}
              </div>
            </div>
          </div>

          <AdminSidebarNav
            items={navItems}
            firmTradeName={firm.trade_name}
            firmGstin={firm.gstin}
          />

          <div className="hidden border-t border-stone-800 p-4 text-[11px] text-stone-400 lg:block">
            <Link
              href="/admin/masters#firm-settings"
              className="flex items-center gap-2 text-stone-300 hover:text-[#f4d06f]"
            >
              <Settings className="h-3.5 w-3.5" /> Edit Firm &amp; Bank Details
            </Link>
          </div>
        </aside>

        <main className="min-w-0 flex-1 p-3 sm:p-6">{children}</main>
      </div>
    </div>
  );
}

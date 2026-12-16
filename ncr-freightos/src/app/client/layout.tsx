import React from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Building2 } from 'lucide-react';
import { getServerSession } from '@/lib/auth/session';
import { getClientById } from '@/lib/data/repository';
import { RoleSwitcherBanner } from '@/components/ui/RoleSwitcherBanner';
import { ClientHeaderNav, NavItem } from '@/components/ui/NavLinks';

export const dynamic = 'force-dynamic';

export default async function ClientLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getServerSession();
  if (!session || session.role !== 'client' || !session.clientId) {
    redirect('/login?portal=client&next=/client/book');
  }

  const activeClient = await getClientById(session.clientId);
  if (!activeClient) redirect('/login?portal=client&next=/client/book');

  const navItems: NavItem[] = [
    { href: '/client/book', label: 'Book Container', icon: 'book' },
    { href: '/client/recurring', label: 'Recurring Loads', icon: 'repeat' },
    { href: '/client/shipments', label: 'Live Shipments', icon: 'shipments' },
    { href: '/client/invoices', label: 'Invoices & Payments', icon: 'billing' },
    { href: '/client/vault', label: 'Compliance Vault', icon: 'vault' },
    { href: '/client/account', label: 'Account Details', icon: 'accountChanges' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#f6f4f1]">
      <RoleSwitcherBanner
        currentRole={session.role}
        displayName={session.displayName || session.email}
        isDemo={session.isDemo}
      />

      <header className="border-b border-stone-800 bg-[#24211f] px-4 py-2.5 text-white sm:px-6 md:py-3">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2.5">
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <Link href="/" className="flex min-w-0 items-center gap-2">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#e85d3f] text-white">
                <Building2 className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-sm font-extrabold">NCR FreightOS</div>
                <div className="font-mono text-[10px] text-[#f4d06f]">
                  CLIENT PORTAL
                </div>
              </div>
            </Link>
            {activeClient && (
              <span className="hidden max-w-xs truncate rounded-full border border-stone-700 bg-stone-900 px-3 py-1 font-mono text-[11px] text-stone-200 md:inline-block">
                {activeClient.company_name} • {activeClient.gstin}
              </span>
            )}
          </div>

          <ClientHeaderNav
            items={navItems}
            companyBadge={
              activeClient
                ? `${activeClient.company_name} • ${activeClient.gstin}`
                : undefined
            }
          />
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6">{children}</main>
    </div>
  );
}

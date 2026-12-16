import React from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Truck } from 'lucide-react';
import { getServerSession } from '@/lib/auth/session';
import { hasPartnerIdentity } from '@/lib/auth/authorization';
import { RoleSwitcherBanner } from '@/components/ui/RoleSwitcherBanner';
import { NavItem, PartnerNav } from '@/components/ui/NavLinks';

export const dynamic = 'force-dynamic';

export default async function PartnerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getServerSession();
  if (
    !session ||
    session.role !== 'partner' ||
    !hasPartnerIdentity(session)
  ) {
    redirect('/login?portal=partner&next=/partner/loads');
  }

  const tabs: NavItem[] = [
    { href: '/partner/loads', label: 'Loads', icon: 'loads' },
    { href: '/partner/trips', label: 'Trips', icon: 'trips' },
    { href: '/partner/khata', label: 'Khata', icon: 'khata' },
    { href: '/partner/fleet', label: 'Fleet', icon: 'fleet' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#f6f4f1] pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:pb-6">
      <RoleSwitcherBanner
        currentRole={session.role}
        displayName={session.displayName || session.phone}
        isDemo={session.isDemo}
      />

      <header className="border-b border-stone-800 bg-[#24211f] px-4 py-3 text-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between">
          <Link href="/" className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#e85d3f]">
              <Truck className="h-4 w-4 text-white" />
            </div>
            <div>
              <div className="text-sm font-extrabold">NCR FreightOS Partner</div>
              <div className="font-mono text-[10px] text-[#f4d06f]">
                TRUCK OWNER &amp; FLEET APP
              </div>
            </div>
          </Link>

          <PartnerNav items={tabs} />
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 p-4">{children}</main>
    </div>
  );
}

'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Globe, LogOut, Shield, Sparkles, UserCheck } from 'lucide-react';
import { UserRole } from '@/types/freight';
import { firebaseSignOut } from '@/lib/firebase/auth';

interface RoleSwitcherBannerProps {
  currentRole: UserRole;
  displayName?: string;
  isDemo: boolean;
}

const ROLE_TARGETS: Array<{ role: UserRole; label: string; href: string }> = [
  { role: 'admin', label: 'Admin', href: '/admin/dispatch' },
  { role: 'client', label: 'Client', href: '/client/book' },
  { role: 'partner', label: 'Truck Owner', href: '/partner/loads' },
  {
    role: 'driver',
    label: 'Driver POD',
    href: '/driver/trip/33333333-3333-4333-8333-333333333302',
  },
];

export function RoleSwitcherBanner({
  currentRole,
  displayName,
  isDemo,
}: RoleSwitcherBannerProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function switchRole(role: UserRole, href: string) {
    if (!isDemo) {
      router.push(href);
      return;
    }
    setBusy(true);
    try {
      await fetch('/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ demoRole: role }),
      });
      router.push(href);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    setBusy(true);
    try {
      await firebaseSignOut().catch(() => {});
      await fetch('/api/auth/session', { method: 'DELETE' });
      router.push('/login');
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="border-b border-stone-800 bg-[#181614] px-3 py-1.5 text-xs text-stone-200 sm:px-4">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2">
          <Link
            href="/"
            className="inline-flex min-h-[32px] items-center gap-1 rounded-md bg-stone-800 px-2.5 py-1 text-[11px] font-semibold text-stone-200 hover:bg-stone-700"
          >
            <Globe className="h-3 w-3 text-[#f4d06f]" /> Website
          </Link>
          <span className="inline-flex min-h-[28px] items-center gap-1 rounded-md bg-[#f4d06f] px-2 py-0.5 font-mono text-[10px] font-bold text-[#24211f]">
            {isDemo ? <Sparkles className="h-3 w-3" /> : <Shield className="h-3 w-3" />}
            <span className="sm:hidden">{currentRole.toUpperCase()}</span>
            <span className="hidden sm:inline">
              {isDemo ? 'SANDBOX SESSION' : 'AUTHENTICATED'}
            </span>
          </span>
          {displayName && (
            <span className="hidden truncate font-mono text-[11px] text-stone-300 sm:inline">
              {displayName} ({currentRole.toUpperCase()})
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {isDemo && (
            <>
              <span className="mr-0.5 hidden items-center gap-1 text-[11px] text-stone-400 md:inline-flex">
                <UserCheck className="h-3.5 w-3.5" /> Switch:
              </span>
              {ROLE_TARGETS.map((item) => {
                const active = currentRole === item.role;
                return (
                  <button
                    key={item.role}
                    type="button"
                    disabled={busy}
                    onClick={() => switchRole(item.role, item.href)}
                    className={`min-h-[32px] rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                      active
                        ? 'bg-[#e85d3f] text-white'
                        : 'bg-stone-800 text-stone-300 hover:bg-stone-700'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={handleLogout}
            className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-stone-700 bg-stone-900 px-2.5 py-1 text-[11px] font-semibold text-stone-200 hover:border-rose-500 hover:text-rose-300"
          >
            <LogOut className="h-3 w-3" /> Sign Out
          </button>
        </div>
      </div>
    </div>
  );
}

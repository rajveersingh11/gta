'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { KeyRound } from 'lucide-react';
import { firebaseSignInEmail } from '@/lib/firebase/auth';
import { UserRole } from '@/types/freight';

export function FirebaseLoginCard({
  firebaseEnabled,
  isDemo,
}: {
  firebaseEnabled: boolean;
  isDemo: boolean;
}) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleDemoSwitch(role: UserRole, path: string) {
    setLoading(true);
    setStatus(null);
    try {
      const res = await fetch('/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ demoRole: role }),
      });
      if (!res.ok) throw new Error('Failed to switch demo role');
      router.push(path);
      router.refresh();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Switch failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleFirebaseLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setStatus(null);
    try {
      const idToken = await firebaseSignInEmail(email, password);
      const res = await fetch('/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      });
      const json = (await res.json()) as { session?: { role: UserRole }; error?: string };
      if (!res.ok || !json.session) throw new Error(json.error || 'Session exchange failed');
      const targetMap: Record<UserRole, string> = {
        admin: '/admin/dispatch',
        client: '/client/book',
        partner: '/partner/loads',
        driver: '/driver/trip/33333333-3333-4333-8333-333333333302',
      };
      router.push(targetMap[json.session.role]);
      router.refresh();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-[#24211f]">
            <KeyRound className="h-4 w-4 text-[#e85d3f]" />
            Option A Hybrid Auth &amp; Demo Role Switcher
          </h3>
          <p className="mt-1 text-xs text-stone-600">
            {firebaseEnabled
              ? 'Firebase Auth is active. Sign in to exchange your Firebase ID token for a server-signed HTTP-only session cookie.'
              : 'Running in Local Sandbox Demo Mode (no Firebase/Supabase keys in .env.local). Switch between all 4 personas below or add cloud keys anytime.'}
          </p>
        </div>
      </div>

      {firebaseEnabled ? (
        <form onSubmit={handleFirebaseLogin} className="mt-4 grid gap-3 sm:grid-cols-3">
          <input
            type="email"
            required
            placeholder="Dispatch / Client Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
          />
          <input
            type="password"
            required
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={loading}
            className="rounded-lg bg-[#e85d3f] px-4 py-2 text-sm font-bold text-white hover:bg-[#d14c30] disabled:opacity-50"
          >
            {loading ? 'Verifying...' : 'Sign In via Firebase'}
          </button>
        </form>
      ) : (
        isDemo && (
          <div className="mt-4 flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={loading}
              onClick={() => handleDemoSwitch('admin', '/admin/dispatch')}
              className="rounded-lg bg-[#24211f] px-4 py-2 text-xs font-bold text-white hover:bg-stone-800"
            >
              Launch as Admin Dispatch
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleDemoSwitch('client', '/client/book')}
              className="rounded-lg bg-[#e85d3f] px-4 py-2 text-xs font-bold text-white hover:bg-[#d14c30]"
            >
              Launch as Factory Client (Apex Auto)
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleDemoSwitch('partner', '/partner/loads')}
              className="rounded-lg bg-[#f4d06f] px-4 py-2 text-xs font-bold text-[#24211f] hover:bg-amber-300"
            >
              Launch as Truck Owner (Sharma Fleet)
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() =>
                handleDemoSwitch(
                  'driver',
                  '/driver/trip/33333333-3333-4333-8333-333333333302'
                )
              }
              className="rounded-lg border border-stone-300 bg-stone-100 px-4 py-2 text-xs font-bold text-[#24211f] hover:bg-stone-200"
            >
              Launch Driver POD PWA
            </button>
          </div>
        )
      )}

      {status && <p className="mt-3 text-xs font-semibold text-rose-600">{status}</p>}
    </div>
  );
}

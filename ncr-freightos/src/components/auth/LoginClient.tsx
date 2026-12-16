'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Building2,
  Camera,
  CheckCircle2,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Truck,
} from 'lucide-react';
import type { ConfirmationResult } from 'firebase/auth';
import { firebaseSendPhoneOtp, firebaseSignInEmail } from '@/lib/firebase/auth';
import { useToast } from '@/components/ui/ToastProvider';

type PortalType = 'client' | 'partner' | 'admin';

const PORTAL_META: Record<
  PortalType,
  {
    label: string;
    dest: string;
    demoEmail: string;
    demoPass: string;
    demoPhone: string;
    icon: typeof Building2;
    desc: string;
  }
> = {
  client: {
    label: 'Factory Client',
    dest: '/client/book',
    demoEmail: 'client@apexauto.in',
    demoPass: 'Client@123',
    demoPhone: '+919810112233',
    icon: Building2,
    desc: 'Book spot containers, inspect Bolt Seals, and download 5% RCM invoices.',
  },
  partner: {
    label: 'Truck Owner',
    dest: '/partner/loads',
    demoEmail: 'partner@sharmafleet.in',
    demoPass: 'Partner@123',
    demoPhone: '+919811002233',
    icon: Truck,
    desc: 'Accept NCR spot loads, track Gate-Out 80% IMPS, and view Khata UTRs.',
  },
  admin: {
    label: 'Admin Dispatch',
    dest: '/admin/dispatch',
    demoEmail: 'admin@ncrfreightos.in',
    demoPass: 'Admin@123',
    demoPhone: '+919876543210',
    icon: ShieldCheck,
    desc: 'Full 24-column 80/20 ledger, 10-Pt Gate KYC lock, payouts & GSTR-1 CSV.',
  },
};

export function LoginClient({
  initialPortal,
  nextPath,
  firebaseEnabled,
  demoEnabled,
}: {
  initialPortal: PortalType;
  nextPath?: string;
  firebaseEnabled: boolean;
  demoEnabled: boolean;
}) {
  const router = useRouter();
  const { pushToast } = useToast();
  const [portal, setPortal] = useState<PortalType>(initialPortal);
  const [authMethod, setAuthMethod] = useState<'email' | 'otp'>('email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phoneInput, setPhoneInput] = useState('+91');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const [drvLr, setDrvLr] = useState('');
  const [drvPhone, setDrvPhone] = useState('');
  const [busy, setBusy] = useState(false);

  function normalizeIndianPhone(raw: string): string {
    const digits = raw.replace(/\D/g, '');
    if (digits.length === 10) return `+91${digits}`;
    if (digits.startsWith('91') && digits.length === 12) return `+${digits}`;
    return raw.startsWith('+') ? raw : `+${digits}`;
  }

  async function handleSendOtp() {
    setBusy(true);
    try {
      const normalized = normalizeIndianPhone(phoneInput);
      if (normalized.replace(/\D/g, '').length < 12) {
        throw new Error('Enter a valid 10-digit Indian mobile number.');
      }
      if (firebaseEnabled) {
        const res = await firebaseSendPhoneOtp(normalized, 'recaptcha-container');
        setConfirmation(res);
        setOtpSent(true);
        pushToast(`SMS OTP sent to ${normalized}`, 'success');
      } else {
        setOtpSent(true);
        pushToast('Sandbox OTP sent! Enter 123456 to verify.', 'info');
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to send OTP', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      let payload: Record<string, string>;
      if (firebaseEnabled) {
        if (!confirmation) throw new Error('Request an OTP first.');
        const cred = await confirmation.confirm(otpCode.trim());
        const idToken = await cred.user.getIdToken();
        payload = { idToken, portalRole: portal };
      } else {
        payload = {
          phone: normalizeIndianPhone(phoneInput),
          sandboxOtp: otpCode.trim(),
          portalRole: portal,
        };
      }

      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { session?: { role: PortalType }; error?: string };
      if (!res.ok || !json.session) {
        throw new Error(json.error || 'OTP login failed');
      }
      pushToast(`Signed in via Phone OTP as ${meta.label}`, 'success');
      const target =
        nextPath && nextPath.startsWith(`/${portal}`) ? nextPath : meta.dest;
      router.push(target);
      router.refresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'OTP verification failed', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleDriverLookup(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch('/api/driver/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lrNumber: drvLr, driverPhone: drvPhone }),
      });
      const json = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !json.url) throw new Error(json.error || 'Trip not found');
      router.push(json.url);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Driver lookup failed', 'error');
    } finally {
      setBusy(false);
    }
  }

  const meta = PORTAL_META[portal];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      let payload: Record<string, string> = {
        email,
        password,
        portalRole: portal,
      };
      if (firebaseEnabled) {
        const idToken = await firebaseSignInEmail(email, password);
        payload = { idToken, portalRole: portal };
      }

      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        session?: { role: PortalType };
        error?: string;
      };
      if (!res.ok || !json.session) {
        throw new Error(json.error || 'Login failed');
      }

      pushToast(`Signed in as ${meta.label}`, 'success');
      const target =
        nextPath && nextPath.startsWith(`/${portal}`) ? nextPath : meta.dest;
      router.push(target);
      router.refresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Login failed', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleDemoQuickLogin(targetPortal: PortalType) {
    setBusy(true);
    try {
      const m = PORTAL_META[targetPortal];
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: m.demoEmail,
          password: m.demoPass,
          portalRole: targetPortal,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Demo login failed');
      pushToast(`Signed in to ${m.label} (Sandbox)`, 'success');
      router.push(m.dest);
      router.refresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Demo login error', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#f6f4f1] px-4 py-10">
      <div className="mx-auto max-w-lg">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-600 hover:text-[#e85d3f]"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to NCR FreightOS Website
        </Link>

        <div className="mt-4 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
          <div className="bg-[#24211f] px-6 py-6 text-white">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#e85d3f]">
                  <KeyRound className="h-5 w-5 text-white" />
                </div>
                <div>
                  <h1 className="text-lg font-extrabold">Portal Login</h1>
                  <p className="font-mono text-[10px] text-[#f4d06f]">
                    {firebaseEnabled ? 'FIREBASE HYBRID AUTH' : 'SANDBOX & LOCAL AUTH'}
                  </p>
                </div>
              </div>
              <Link
                href={`/signup?portal=${portal}`}
                className="rounded-lg border border-stone-700 px-3 py-1.5 text-xs font-bold text-[#f4d06f] hover:border-[#f4d06f]"
              >
                New Account? Sign Up
              </Link>
            </div>

            {/* Portal Tabs */}
            <div className="mt-5 grid grid-cols-3 gap-1.5 rounded-xl bg-stone-900 p-1">
              {(['client', 'partner', 'admin'] as PortalType[]).map((key) => {
                const Icon = PORTAL_META[key].icon;
                const active = portal === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setPortal(key)}
                    className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
                      active
                        ? 'bg-[#e85d3f] text-white'
                        : 'text-stone-400 hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {PORTAL_META[key].label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-4 p-6 text-xs">
            <p className="rounded-xl bg-stone-100 px-3.5 py-2.5 text-stone-700">
              {meta.desc}
            </p>

            {/* Auth Method Toggle: Email vs SMS Phone OTP */}
            <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-stone-200 bg-stone-100 p-1">
              <button
                type="button"
                onClick={() => setAuthMethod('email')}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
                  authMethod === 'email'
                    ? 'bg-white text-[#24211f] shadow-sm'
                    : 'text-stone-500 hover:text-[#24211f]'
                }`}
              >
                <Mail className="h-3.5 w-3.5 text-[#e85d3f]" /> Email &amp; Password
              </button>
              <button
                type="button"
                onClick={() => setAuthMethod('otp')}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
                  authMethod === 'otp'
                    ? 'bg-white text-[#24211f] shadow-sm'
                    : 'text-stone-500 hover:text-[#24211f]'
                }`}
              >
                <Smartphone className="h-3.5 w-3.5 text-[#e85d3f]" /> SMS Phone OTP
              </button>
            </div>

            {authMethod === 'email' ? (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="mb-1 block font-bold text-stone-700">Email Address</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={demoEnabled ? meta.demoEmail : 'name@company.com'}
                    className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm focus:border-[#e85d3f] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-bold text-stone-700">Password</label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm focus:border-[#e85d3f] focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#24211f] py-3 text-sm font-extrabold text-white hover:bg-stone-800 disabled:opacity-50"
                >
                  <Lock className="h-4 w-4 text-[#f4d06f]" />
                  {busy ? 'Signing In...' : `Sign In to ${meta.label}`}
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp} className="space-y-3.5">
                <div id="recaptcha-container" />
                <div>
                  <label className="mb-1 block font-bold text-stone-700">
                    Registered 10-Digit Mobile
                    {demoEnabled && ` (Demo: ${meta.demoPhone})`}
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="tel"
                      required
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      placeholder={demoEnabled ? meta.demoPhone : '+91XXXXXXXXXX'}
                      className="flex-1 rounded-xl border border-stone-300 px-3.5 py-2.5 font-mono text-sm focus:border-[#e85d3f] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleSendOtp}
                      className="rounded-xl bg-[#e85d3f] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-[#d14c30] disabled:opacity-50"
                    >
                      {otpSent ? 'Resend OTP' : 'Send OTP'}
                    </button>
                  </div>
                </div>

                {otpSent && (
                  <>
                    <div>
                      <label className="mb-1 block font-bold text-stone-700">
                        Enter 6-Digit SMS OTP{' '}
                        {!firebaseEnabled && demoEnabled && (
                          <span className="font-mono text-[#e85d3f]">
                            (Sandbox OTP: 123456)
                          </span>
                        )}
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={6}
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                        placeholder="123456"
                        className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 font-mono text-base tracking-widest focus:border-[#e85d3f] focus:outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={busy}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#24211f] py-3 text-sm font-extrabold text-white hover:bg-stone-800 disabled:opacity-50"
                    >
                      <Smartphone className="h-4 w-4 text-[#f4d06f]" />
                      {busy ? 'Verifying OTP...' : `Verify OTP & Enter ${meta.label}`}
                    </button>
                  </>
                )}
              </form>
            )}

            {demoEnabled && !firebaseEnabled && (
              <div className="border-t border-stone-200 pt-4">
                <div className="mb-2 flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-stone-500">
                  <Sparkles className="h-3.5 w-3.5 text-[#e85d3f]" />
                  Sandbox Quick-Login (Demo Credentials)
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  {(['client', 'partner', 'admin'] as PortalType[]).map((key) => (
                    <button
                      key={key}
                      type="button"
                      disabled={busy}
                      onClick={() => handleDemoQuickLogin(key)}
                      className="rounded-xl border border-stone-300 bg-stone-50 px-2.5 py-2 text-left transition hover:border-[#e85d3f] hover:bg-amber-50/40"
                    >
                      <div className="font-bold text-[#24211f]">
                        Demo {PORTAL_META[key].label.split(' ')[0]}
                      </div>
                      <div className="truncate font-mono text-[10px] text-stone-500">
                        {PORTAL_META[key].demoEmail}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Driver Duty & e-POD Portal Card */}
          <form
            onSubmit={handleDriverLookup}
            className="border-t border-stone-800 bg-[#24211f] px-6 py-5 text-xs text-white"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#e85d3f] text-white">
                  <Camera className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-sm font-extrabold text-white">
                    Driver Duty &amp; e-POD Portal
                  </div>
                  <div className="text-[11px] text-stone-400">
                    No password needed • Freight &amp; billing rates stay hidden
                  </div>
                </div>
              </div>
              <span className="rounded-full bg-[#f4d06f]/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#f4d06f]">
                ZERO-RATE PRIVACY
              </span>
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5 text-[10px] font-semibold text-stone-300">
              {[
                'Gate Check-In',
                'Bolt Seal Confirm',
                '5-Photo KYC + POD',
                'Digital LR Gate Pass',
                'Dispatch SOS',
              ].map((cap) => (
                <span
                  key={cap}
                  className="inline-flex items-center gap-1 rounded-md border border-stone-700 bg-stone-900 px-2 py-0.5"
                >
                  <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                  {cap}
                </span>
              ))}
            </div>

            <div className="mt-3.5 grid gap-2 sm:grid-cols-3">
              <input
                value={drvLr}
                onChange={(e) => setDrvLr(e.target.value.toUpperCase())}
                placeholder="LR No (GTA/26-27/0002)"
                className="rounded-xl border border-stone-700 bg-stone-900 px-3 py-2.5 font-mono text-xs text-white placeholder:text-stone-500 focus:border-[#f4d06f] focus:outline-none"
              />
              <input
                value={drvPhone}
                onChange={(e) => setDrvPhone(e.target.value)}
                placeholder="Driver Mobile (+91...)"
                className="rounded-xl border border-stone-700 bg-stone-900 px-3 py-2.5 font-mono text-xs text-white placeholder:text-stone-500 focus:border-[#f4d06f] focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-[#f4d06f] px-3 py-2.5 text-xs font-extrabold text-[#24211f] transition hover:bg-amber-300 disabled:opacity-50"
              >
                Open Duty App →
              </button>
            </div>

            {demoEnabled && !firebaseEnabled && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-700/80 bg-stone-900/80 px-3 py-2">
                <span className="font-mono text-[10px] text-stone-400">
                  Demo Trip: <strong className="text-stone-200">GTA/26-27/0002</strong> • Vikram Singh (+919911445566)
                </span>
                <Link
                  href="/driver/trip/33333333-3333-4333-8333-333333333302?token=drv-token-0002"
                  className="inline-flex items-center gap-1 rounded-lg bg-[#e85d3f] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#d14c30]"
                >
                  Quick-Open Demo Trip →
                </Link>
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}

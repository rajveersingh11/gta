'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Building2,
  ShieldCheck,
  Truck,
  UserPlus,
} from 'lucide-react';
import { firebaseSignUpEmail } from '@/lib/firebase/auth';
import { VehicleType } from '@/types/freight';
import { useToast } from '@/components/ui/ToastProvider';

type PortalType = 'client' | 'partner' | 'admin';

export function SignupClient({
  initialPortal,
  firebaseEnabled,
}: {
  initialPortal: PortalType;
  firebaseEnabled: boolean;
}) {
  const router = useRouter();
  const { pushToast } = useToast();
  const [portal, setPortal] = useState<PortalType>(initialPortal);
  const [busy, setBusy] = useState(false);

  // Shared fields
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('+91');
  const [password, setPassword] = useState('');

  // Client fields
  const [companyName, setCompanyName] = useState('');
  const [gstin, setGstin] = useState('');
  const [industrialHub, setIndustrialHub] = useState('Noida Sector 63');
  const [billingAddress, setBillingAddress] = useState('');

  // Partner fields
  const [ownerPan, setOwnerPan] = useState('');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [vehicleType, setVehicleType] = useState<VehicleType>('20ft Closed');
  const [bankAccountNo, setBankAccountNo] = useState('');
  const [bankIfsc, setBankIfsc] = useState('');

  // Admin invite code
  const [inviteCode, setInviteCode] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      let idToken: string | undefined;
      if (firebaseEnabled) {
        idToken = await firebaseSignUpEmail(email, password);
      }

      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: portal,
          displayName,
          email,
          phone,
          password: idToken ? undefined : password,
          idToken,
          companyName,
          gstin,
          industrialHub,
          billingAddress,
          dispatchWhatsapp: phone,
          ownerPan,
          vehicleNumber,
          vehicleType,
          bankAccountNo,
          bankIfsc,
          inviteCode,
        }),
      });

      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Signup failed');

      pushToast('Account created & signed in!', 'success');
      const destMap: Record<PortalType, string> = {
        client: '/client/book',
        partner: '/partner/loads',
        admin: '/admin/dispatch',
      };
      router.push(destMap[portal]);
      router.refresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Signup failed', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#f6f4f1] px-4 py-10">
      <div className="mx-auto max-w-xl">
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
                  <UserPlus className="h-5 w-5 text-white" />
                </div>
                <div>
                  <h1 className="text-lg font-extrabold">Create Portal Account</h1>
                  <p className="font-mono text-[10px] text-[#f4d06f]">
                    INSTANT ONBOARDING • 5% GST RCM &amp; 0% TDS READY
                  </p>
                </div>
              </div>
              <Link
                href={`/login?portal=${portal}`}
                className="rounded-lg border border-stone-700 px-3 py-1.5 text-xs font-bold text-stone-200 hover:border-white"
              >
                Already Registered? Login
              </Link>
            </div>

            <div className="mt-5 grid grid-cols-3 gap-1.5 rounded-xl bg-stone-900 p-1">
              {(
                [
                  ['client', 'Factory Client', Building2],
                  ['partner', 'Truck Owner', Truck],
                  ['admin', 'Admin Invite', ShieldCheck],
                ] as const
              ).map(([key, label, Icon]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPortal(key)}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
                    portal === key
                      ? 'bg-[#e85d3f] text-white'
                      : 'text-stone-400 hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5 p-6 text-xs">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-bold text-stone-700">
                  {portal === 'partner' ? 'RC Owner / Fleet Name' : 'Your Full Name'}
                </label>
                <input
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Rajesh Verma"
                  className="w-full rounded-xl border border-stone-300 p-2.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-stone-700">
                  Mobile / WhatsApp
                </label>
                <input
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+919810112233"
                  className="w-full rounded-xl border border-stone-300 p-2.5 font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-stone-700">Work Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="dispatch@company.in"
                  className="w-full rounded-xl border border-stone-300 p-2.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-stone-700">
                  Password (min 6 chars)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-stone-300 p-2.5"
                />
              </div>
            </div>

            {portal === 'client' && (
              <div className="space-y-3 rounded-2xl border border-stone-200 bg-stone-50 p-4">
                <div className="font-bold text-[#24211f]">
                  Factory Billing &amp; 5% RCM GST Details
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-semibold">Company Legal Name</label>
                    <input
                      required
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="Apex Auto Components Pvt Ltd"
                      className="w-full rounded-lg border border-stone-300 bg-white p-2"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold">15-Digit GSTIN</label>
                    <input
                      required
                      maxLength={15}
                      minLength={15}
                      value={gstin}
                      onChange={(e) => setGstin(e.target.value.toUpperCase())}
                      placeholder="09AAACA4521L1Z8"
                      className="w-full rounded-lg border border-stone-300 bg-white p-2 font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block font-semibold">NCR Industrial Hub</label>
                  <input
                    value={industrialHub}
                    onChange={(e) => setIndustrialHub(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 bg-white p-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Plant / Billing Address</label>
                  <input
                    required
                    value={billingAddress}
                    onChange={(e) => setBillingAddress(e.target.value)}
                    placeholder="Plot B-42, Sector 63, Noida, UP - 201301"
                    className="w-full rounded-lg border border-stone-300 bg-white p-2"
                  />
                </div>
              </div>
            )}

            {portal === 'partner' && (
              <div className="space-y-3 rounded-2xl border border-stone-200 bg-stone-50 p-4">
                <div className="font-bold text-[#24211f]">
                  RC-Matched Truck &amp; IMPS Bank Details (0% TDS Sec 393(4))
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-semibold">Vehicle Number</label>
                    <input
                      required
                      value={vehicleNumber}
                      onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
                      placeholder="HR55AB1234"
                      className="w-full rounded-lg border border-stone-300 bg-white p-2 font-mono"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold">Container Category</label>
                    <select
                      value={vehicleType}
                      onChange={(e) => setVehicleType(e.target.value as VehicleType)}
                      className="w-full rounded-lg border border-stone-300 bg-white p-2"
                    >
                      <option value="14ft Closed">14ft Closed</option>
                      <option value="17ft Closed">17ft Closed</option>
                      <option value="20ft Closed">20ft Closed</option>
                      <option value="32ft SXL">32ft SXL</option>
                      <option value="32ft MXL">32ft MXL</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold">10-Char Owner PAN</label>
                    <input
                      required
                      maxLength={10}
                      minLength={10}
                      value={ownerPan}
                      onChange={(e) => setOwnerPan(e.target.value.toUpperCase())}
                      placeholder="ABFPS4512K"
                      className="w-full rounded-lg border border-stone-300 bg-white p-2 font-mono"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold">Bank Account No.</label>
                    <input
                      required
                      value={bankAccountNo}
                      onChange={(e) => setBankAccountNo(e.target.value)}
                      placeholder="50100234891234"
                      className="w-full rounded-lg border border-stone-300 bg-white p-2 font-mono"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block font-semibold">11-Char Bank IFSC</label>
                    <input
                      required
                      maxLength={11}
                      minLength={11}
                      value={bankIfsc}
                      onChange={(e) => setBankIfsc(e.target.value.toUpperCase())}
                      placeholder="HDFC0001204"
                      className="w-full rounded-lg border border-stone-300 bg-white p-2 font-mono"
                    />
                  </div>
                </div>
              </div>
            )}

            {portal === 'admin' && (
              <div className="space-y-2 rounded-2xl border border-amber-300 bg-amber-50 p-4">
                <label className="block font-bold text-amber-950">
                  Admin Invite Code
                </label>
                <input
                  required
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder="Enter ADMIN_INVITE_CODE (Dev default: NCR-ADMIN-2026)"
                  className="w-full rounded-lg border border-amber-300 bg-white p-2 font-mono"
                />
                <p className="text-[11px] text-amber-900">
                  Prevents unauthorized public visitors from registering as Admin Dispatch.
                </p>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-[#e85d3f] py-3 text-sm font-extrabold text-white shadow-sm hover:bg-[#d14c30] disabled:opacity-50"
            >
              {busy ? 'Creating Account...' : 'Complete Sign Up & Enter Portal'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

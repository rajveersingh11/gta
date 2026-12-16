'use client';

import React, { useState } from 'react';
import { Lock, MapPin, Search, ShieldCheck, Truck } from 'lucide-react';
import { PodStatus, PublicTrackStatus } from '@/types/freight';

const STEPS: Array<{ label: string; statuses: PodStatus[] }> = [
  {
    label: 'Booked',
    statuses: ['Booked', 'Gate KYC', 'In Transit', 'Digital POD', 'Hard Copy POD', 'Settled'],
  },
  {
    label: '10-Pt Gate KYC',
    statuses: ['Gate KYC', 'In Transit', 'Digital POD', 'Hard Copy POD', 'Settled'],
  },
  {
    label: 'Sealed & In Transit',
    statuses: ['In Transit', 'Digital POD', 'Hard Copy POD', 'Settled'],
  },
  {
    label: 'POD Uploaded',
    statuses: ['Digital POD', 'Hard Copy POD', 'Settled'],
  },
  {
    label: 'Settled',
    statuses: ['Settled'],
  },
];

export function TrackClient() {
  const [lrInput, setLrInput] = useState('GTA/26-27/0001');
  const [result, setResult] = useState<PublicTrackStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleTrack(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch(`/api/track?lr=${encodeURIComponent(lrInput.trim())}`);
      const json = (await res.json()) as {
        tracking?: PublicTrackStatus;
        error?: string;
      };
      if (!res.ok || !json.tracking) {
        throw new Error(json.error || 'Consignment not found');
      }
      setResult(json.tracking);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lookup failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <form
        onSubmit={handleTrack}
        className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm"
      >
        <label className="block text-xs font-bold uppercase text-stone-500">
          Enter Lorry Receipt (LR / Bilty) Number
        </label>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <input
            required
            value={lrInput}
            onChange={(e) => setLrInput(e.target.value.toUpperCase())}
            placeholder="e.g. GTA/26-27/0001"
            className="flex-1 rounded-xl border border-stone-300 px-4 py-3 font-mono text-sm font-bold focus:border-[#e85d3f] focus:outline-none"
          />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#e85d3f] px-6 py-3 text-xs font-extrabold text-white hover:bg-[#d14c30]"
          >
            <Search className="h-4 w-4" />
            {busy ? 'Checking...' : 'Track Consignment'}
          </button>
        </div>
        <p className="mt-2 font-mono text-[11px] text-stone-500">
          Sample LRs: GTA/26-27/0001, GTA/26-27/0002, GTA/26-27/0003, GTA/26-27/0004
        </p>
      </form>

      {error && (
        <div className="rounded-2xl border border-rose-300 bg-rose-50 p-4 text-xs font-bold text-rose-800">
          {error}
        </div>
      )}

      {result && (
        <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-4">
            <div>
              <div className="font-mono text-lg font-extrabold text-[#24211f]">
                {result.lr_number}
              </div>
              <div className="text-xs text-stone-500">
                Dispatch Date: {result.trip_date} • {result.vehicle_type}
              </div>
            </div>
            <span className="rounded-full bg-[#24211f] px-3 py-1 font-mono text-xs font-bold text-[#f4d06f]">
              {result.pod_status}
            </span>
          </div>

          <div className="mt-5 grid grid-cols-5 gap-2">
            {STEPS.map((st, idx) => {
              const ok = st.statuses.includes(result.pod_status);
              return (
                <div key={st.label} className="text-center">
                  <div
                    className={`mx-auto flex h-7 w-7 items-center justify-center rounded-full font-mono text-xs font-bold ${
                      ok ? 'bg-emerald-600 text-white' : 'bg-stone-200 text-stone-500'
                    }`}
                  >
                    {ok ? '✓' : idx + 1}
                  </div>
                  <div className="mt-1.5 text-[10px] font-bold text-stone-700">
                    {st.label}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-6 grid gap-3 sm:grid-cols-3 text-xs">
            <div className="rounded-xl bg-[#f6f4f1] p-3">
              <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-stone-500">
                <MapPin className="h-3.5 w-3.5 text-[#e85d3f]" /> Corridor
              </div>
              <div className="mt-1 font-bold text-[#24211f]">
                {result.origin_hub} → {result.destination_hub}
              </div>
            </div>
            <div className="rounded-xl bg-[#f6f4f1] p-3">
              <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-stone-500">
                <Lock className="h-3.5 w-3.5 text-[#e85d3f]" /> Bolt Seal
              </div>
              <div className="mt-1 font-mono font-bold text-[#24211f]">
                {result.bolt_seal_number || 'Pending Seal'}
              </div>
            </div>
            <div className="rounded-xl bg-[#f6f4f1] p-3">
              <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-stone-500">
                <Truck className="h-3.5 w-3.5 text-[#e85d3f]" /> Gate KYC
              </div>
              <div className="mt-1 flex items-center gap-1 font-bold text-emerald-700">
                <ShieldCheck className="h-3.5 w-3.5" />
                {result.kyc_complete ? '10/10 Verified' : 'Inspection In Progress'}
              </div>
            </div>
            {result.expected_delivery_at && (
              <div className="rounded-xl bg-[#f6f4f1] p-3 sm:col-span-3">
                <div className="text-[10px] font-bold uppercase text-stone-500">
                  Expected Delivery · {result.eta_source === 'GPS_ESTIMATE' ? 'GPS Estimate' : 'Manual Dispatch ETA'}
                </div>
                <div className="mt-1 font-mono font-bold text-[#24211f]">
                  {new Date(result.expected_delivery_at).toLocaleString('en-IN')}
                </div>
                {result.eta_updated_at && (
                  <div className="mt-0.5 text-[11px] text-stone-500">
                    Updated {new Date(result.eta_updated_at).toLocaleString('en-IN')}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

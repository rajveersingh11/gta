'use client';

import React, { useState } from 'react';
import { Clock, Plus } from 'lucide-react';
import { HaltingClaim, TripBundle } from '@/types/freight';
import { FLEET_MATRIX } from '@/lib/constants/rateCard';
import { formatINR } from '@/lib/utils/compliance';
import { useToast } from '@/components/ui/ToastProvider';

export function PartnerKhataClient({
  bundles,
  initialClaims,
}: {
  bundles: TripBundle[];
  initialClaims: HaltingClaim[];
}) {
  const { pushToast } = useToast();
  const [claims, setClaims] = useState<HaltingClaim[]>(initialClaims);
  const [showModal, setShowModal] = useState(false);
  const [tripId, setTripId] = useState(bundles[0]?.trip.id || '');
  const [days, setDays] = useState('1');
  const [reason, setReason] = useState('Detained at factory unloading dock beyond 24h free time');
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  const totalEarned = bundles.reduce((s, b) => s + b.financials.total_truck_pay, 0);
  const totalReceived = bundles.reduce(
    (s, b) => s + b.financials.truck_adv_paid + b.financials.truck_bal_paid,
    0
  );
  const totalPending = bundles.reduce(
    (s, b) => s + Math.max(0, b.financials.truck_pending),
    0
  );
  const settledPct =
    totalEarned > 0 ? Math.min(100, (totalReceived / totalEarned) * 100) : 0;

  const truckEvents = bundles.flatMap((b) =>
    b.payment_events
      .filter((e) => e.event_type.startsWith('TRUCK_'))
      .map((e) => ({ ...e, lr: b.trip.lr_number }))
  );

  const selectedBundle = bundles.find((b) => b.trip.id === tripId);
  const estRate =
    FLEET_MATRIX.find((f) => f.type === selectedBundle?.vehicle?.vehicle_type)
      ?.haltingPerDay || 1200;

  async function handleSubmitClaim(e: React.FormEvent) {
    e.preventDefault();
    if (!tripId) return;
    setBusy(true);
    try {
      let evidenceRef: string | undefined;
      if (evidenceFile) {
        const form = new FormData();
        form.append('file', evidenceFile);
        form.append('bucket', 'halting-evidence');
        form.append('key', 'detention');
        form.append('tripId', tripId);
        const uploadRes = await fetch('/api/storage/upload', {
          method: 'POST',
          body: form,
        });
        const uploadJson = (await uploadRes.json()) as {
          storageRef?: string;
          error?: string;
        };
        if (!uploadRes.ok || !uploadJson.storageRef) {
          throw new Error(uploadJson.error || 'Failed to upload halting evidence');
        }
        evidenceRef = uploadJson.storageRef;
      }

      const res = await fetch('/api/halting-claims', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tripId,
          days: Number(days || 1),
          reason,
          evidenceRef,
        }),
      });
      const json = (await res.json()) as { claim?: HaltingClaim; error?: string };
      if (!res.ok || !json.claim) {
        throw new Error(json.error || 'Failed to submit halting claim');
      }
      setClaims((prev) => [json.claim!, ...prev]);
      setEvidenceFile(null);
      setShowModal(false);
      pushToast(
        `Halting claim (${formatINR(json.claim.amount)}) sent for Admin Dispatch approval.`,
        'success'
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Claim failed', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-extrabold text-[#24211f]">
            Owner Khata, UTR History &amp; Halting Claims
          </h1>
          <p className="text-xs text-stone-600">
            0% TDS deducted (Section 393(4) compliant). 20% balance released within 24–48 hrs of
            clean POD.
          </p>
        </div>

        <button
          type="button"
          disabled={bundles.length === 0}
          onClick={() => setShowModal(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#f4d06f] px-4 py-2.5 text-xs font-extrabold text-[#24211f] shadow-sm hover:bg-amber-300 disabled:opacity-50"
        >
          <Plus className="h-4 w-4" /> Claim Halting (₹1,200/₹1,500 day)
        </button>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
          <div className="text-[10px] font-bold uppercase text-stone-500">Total Hire</div>
          <div className="mt-1 font-mono text-lg font-extrabold text-[#24211f]">
            {formatINR(totalEarned)}
          </div>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
          <div className="text-[10px] font-bold uppercase text-stone-500">IMPS Received</div>
          <div className="mt-1 font-mono text-lg font-extrabold text-emerald-700">
            {formatINR(totalReceived)}
          </div>
        </div>
        <div className="rounded-2xl border border-stone-800 bg-[#24211f] p-4 text-white shadow-sm">
          <div className="text-[10px] font-bold uppercase text-[#f4d06f]">Balance Due</div>
          <div className="mt-1 font-mono text-lg font-extrabold">
            {formatINR(totalPending)}
          </div>
        </div>
      </div>

      {/* Settled vs Pending Bar */}
      <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
        <div className="flex justify-between font-mono text-xs font-bold">
          <span>Khata Settlement Progress</span>
          <span className="text-emerald-700">{settledPct.toFixed(0)}% Paid</span>
        </div>
        <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-stone-100">
          <div
            className="h-full rounded-full bg-emerald-600"
            style={{ width: `${settledPct}%` }}
          />
        </div>
        <div className="mt-2 text-[11px] text-stone-500">
          Halting Policy: 24 hrs free at loading &amp; unloading • ₹1,200/day (14ft/17ft/20ft)
          or ₹1,500/day (32ft SXL/MXL) extra beyond 24 hrs.
        </div>
      </div>

      {/* Halting Claims Status */}
      {claims.length > 0 && (
        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-[#24211f]">
            <Clock className="h-4 w-4 text-[#e85d3f]" /> Halting / Detention Claims
          </h2>
          <div className="mt-3 space-y-2">
            {claims.map((c) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs"
              >
                <div>
                  <div className="font-mono font-bold text-[#24211f]">
                    {c.lr_number} • {c.days} Day{c.days > 1 ? 's' : ''} @{' '}
                    {formatINR(c.rate_per_day)}/day
                  </div>
                  <div className="text-[11px] text-stone-600">{c.reason}</div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-extrabold text-[#24211f]">
                    {formatINR(c.amount)}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                      c.status === 'APPROVED'
                        ? 'bg-emerald-100 text-emerald-800'
                        : c.status === 'REJECTED'
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {c.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* UTR Payout History */}
      <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
        <h2 className="text-sm font-bold text-[#24211f]">UTR Payout History</h2>
        <div className="mt-3 space-y-2">
          {truckEvents.map((ev) => (
            <div
              key={ev.id}
              className="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs"
            >
              <div>
                <div className="font-mono font-bold text-[#24211f]">
                  {ev.lr} • {ev.event_type}
                </div>
                <div className="font-mono text-[11px] text-stone-500">
                  UTR: {ev.utr_number || '-'} ({ev.rail})
                </div>
              </div>
              <div className="font-mono text-sm font-extrabold text-emerald-700">
                +{formatINR(ev.amount)}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Halting Claim Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-md">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <h3 className="text-base font-extrabold text-[#24211f]">
                Submit Halting / Detention Claim
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="text-xs font-bold text-stone-500"
              >
                CLOSE
              </button>
            </div>
            <form onSubmit={handleSubmitClaim} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-semibold">Select Trip LR</label>
                <select
                  value={tripId}
                  onChange={(e) => setTripId(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 p-2.5 font-mono"
                >
                  {bundles.map((b) => (
                    <option key={b.trip.id} value={b.trip.id}>
                      {b.trip.lr_number} ({b.trip.origin_hub} → {b.trip.destination_hub})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold">
                  Extra Waiting Days (Beyond 24h Free Time)
                </label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  required
                  value={days}
                  onChange={(e) => setDays(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 p-2.5 font-mono font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Reason / Gate Delay Notes</label>
                <input
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 p-2.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">
                  Supporting Evidence (Optional PDF/JPG/PNG/WebP ≤ 5 MB)
                </label>
                <input
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  onChange={(e) => setEvidenceFile(e.target.files?.[0] || null)}
                  className="w-full rounded-xl border border-stone-300 p-2 text-[11px]"
                />
              </div>
              <div className="rounded-xl bg-stone-100 p-3 font-mono font-bold text-[#24211f]">
                Claim Total: {formatINR(Number(days || 1) * estRate)} ({days} ×{' '}
                {formatINR(estRate)}/day)
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-[#e85d3f] py-3 text-xs font-extrabold text-white"
              >
                {busy ? 'Submitting...' : 'Submit Claim for Approval'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

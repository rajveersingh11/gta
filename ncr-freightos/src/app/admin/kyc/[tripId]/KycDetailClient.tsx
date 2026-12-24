'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  ExternalLink,
  KeyRound,
  Lock,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Unlock,
} from 'lucide-react';
import { FirmSettings, HaltingClaim, KycChecklistState, TripBundle } from '@/types/freight';
import { GateChecklist } from '@/components/kyc/GateChecklist';
import { FLEET_MATRIX } from '@/lib/constants/rateCard';
import { formatINR } from '@/lib/utils/compliance';
import {
  computeDetentionStatus,
  MAX_POD_OTP_ATTEMPTS,
} from '@/lib/utils/operations';
import { downloadLorryReceiptPdf } from '@/components/pdf/pdfDownload';
import { useToast } from '@/components/ui/ToastProvider';
import { PhotoLightbox } from '@/components/ui/PhotoLightbox';

export function KycDetailClient({
  initialBundle,
  firm,
  initialClaims = [],
}: {
  initialBundle: TripBundle;
  firm: FirmSettings;
  initialClaims?: HaltingClaim[];
}) {
  const { pushToast } = useToast();
  const [bundle, setBundle] = useState<TripBundle>(initialBundle);
  const [claims, setClaims] = useState<HaltingClaim[]>(initialClaims);
  const [manualUtr, setManualUtr] = useState('');
  const [creditOverride, setCreditOverride] = useState(false);
  const [haltClient, setHaltClient] = useState('1200');
  const [haltTruck, setHaltTruck] = useState('1000');
  const [freeHoursInput, setFreeHoursInput] = useState(
    String(initialBundle.trip.detention_free_hours ?? initialFirmFreeHours(firm))
  );
  const [lightbox, setLightbox] = useState<{ src: string; label: string } | null>(
    null
  );
  const [busy, setBusy] = useState(false);

  const { trip, client, vehicle, financials, payment_events } = bundle;
  const spec = FLEET_MATRIX.find((f) => f.type === vehicle?.vehicle_type);
  const clientHaltingRate = spec?.haltingPerDay ?? 1200;
  const truckHaltingRate = vehicle?.vehicle_type.startsWith('32ft') ? 1300 : 1000;
  const detention = computeDetentionStatus({
    reportedAt: trip.reported_at,
    unloadedAt: trip.unloaded_at,
    freeHours: trip.detention_free_hours ?? firm.detention_free_hours_default ?? 24,
    clientDailyRate: clientHaltingRate,
    truckDailyRate: truckHaltingRate,
  });
  const otpAttempts = Number(trip.pod_otp_attempts || 0);
  const otpLocked = Boolean(
    trip.pod_otp_code && !trip.pod_otp_verified_at && otpAttempts >= MAX_POD_OTP_ATTEMPTS
  );
  const requiredAdvance = Math.round(Number(financials.truck_hire) * 0.8);
  const clientAdvReady = Number(financials.client_adv_recd) >= requiredAdvance;
  const alreadyPaid = Number(financials.truck_adv_paid) > 0;
  const canRelease =
    trip.kyc_complete && (clientAdvReady || creditOverride) && !alreadyPaid;

  async function handleSaveKyc(payload: {
    kyc_checklist: Partial<KycChecklistState>;
    bolt_seal_number: string;
    eway_bill_no: string;
  }) {
    const res = await fetch(`/api/trips/${trip.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'update_kyc',
        ...payload,
      }),
    });
    const json = (await res.json()) as { bundle?: TripBundle; error?: string };
    if (!res.ok || !json.bundle) {
      pushToast(json.error || 'Failed to save Gate KYC', 'error');
      return;
    }
    setBundle(json.bundle);
    pushToast(
      json.bundle.trip.kyc_complete
        ? '10-Point Gate KYC completed!'
        : 'Gate KYC progress saved.',
      'success'
    );
  }

  async function handleReleaseAdvance() {
    setBusy(true);
    try {
      const res = await fetch('/api/payouts/advance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tripId: trip.id,
          adminCreditOverride: creditOverride,
          manualUtr: manualUtr.trim() || undefined,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        utr?: string;
        mode?: string;
        tdsAdvisory?: {
          requiresDeclaration?: boolean;
          exceedsTenVehicles?: boolean;
          invalidPan?: boolean;
          suggestedTdsRatePct?: number;
          warningMessage?: string | null;
        };
        bundle?: TripBundle;
        error?: string;
      };
      if (!res.ok || !json.bundle) {
        pushToast(json.error || 'Payout blocked', 'error');
        return;
      }
      setBundle(json.bundle);
      setManualUtr('');
      pushToast(
        `80% Lorry Advance (${formatINR(requiredAdvance)}) released via ${json.mode} — UTR: ${json.utr}`,
        'success'
      );
      if (
        json.tdsAdvisory?.warningMessage &&
        (json.tdsAdvisory.requiresDeclaration ||
          json.tdsAdvisory.invalidPan ||
          json.tdsAdvisory.exceedsTenVehicles)
      ) {
        pushToast(json.tdsAdvisory.warningMessage, 'info');
      }
    } finally {
      setBusy(false);
    }
  }

  const [claimSplits, setClaimSplits] = useState<
    Record<string, { clientAmount: string; truckAmount: string; note: string }>
  >({});

  function getHaltingEvidencePath(reference?: string | null): string | null {
    if (!reference) return null;
    const prefix = 'sandbox:halting-evidence:';
    const path = reference.startsWith(prefix)
      ? reference.slice(prefix.length)
      : reference.startsWith('halting-evidence:')
        ? reference.slice('halting-evidence:'.length)
        : '';
    return path.includes('/halting-evidence/') ? path : null;
  }

  async function handleReviewClaim(
    claim: HaltingClaim,
    decision: 'APPROVED' | 'REJECTED'
  ) {
    const split = claimSplits[claim.id];
    const clientAmount =
      decision === 'APPROVED'
        ? Math.max(0, Number(split?.clientAmount ?? claim.amount))
        : undefined;
    const truckAmount =
      decision === 'APPROVED'
        ? Math.max(0, Number(split?.truckAmount ?? claim.amount))
        : undefined;
    setBusy(true);
    try {
      const res = await fetch('/api/halting-claims', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          claimId: claim.id,
          decision,
          clientAmount,
          truckAmount,
          reviewNote: split?.note || undefined,
        }),
      });
      const json = (await res.json()) as {
        claim?: HaltingClaim;
        bundle?: TripBundle;
        error?: string;
      };
      if (!res.ok || !json.claim) {
        throw new Error(json.error || 'Failed to review claim');
      }
      setClaims((prev) => prev.map((c) => (c.id === claim.id ? json.claim! : c)));
      if (json.bundle) setBundle(json.bundle);
      pushToast(`Halting claim ${decision.toLowerCase()}.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Claim review failed', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleAddHalting(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch(`/api/trips/${trip.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add_halting',
          clientHaltingDelta: Number(haltClient || 0),
          truckHaltingDelta: Number(haltTruck || 0),
        }),
      });
      const json = (await res.json()) as { bundle?: TripBundle; error?: string };
      if (res.ok && json.bundle) {
        setBundle(json.bundle);
        pushToast('Halting / detention charges added to ledger.', 'success');
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleResetPodOtp() {
    setBusy(true);
    try {
      const res = await fetch(`/api/trips/${trip.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reset_pod_otp' }),
      });
      const json = (await res.json()) as { bundle?: TripBundle; error?: string };
      if (!res.ok || !json.bundle) {
        pushToast(json.error || 'Failed to reset delivery OTP', 'error');
        return;
      }
      setBundle(json.bundle);
      pushToast('Fresh 6-digit consignee delivery OTP generated.', 'success');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveFreeHours() {
    const parsed = Number(freeHoursInput);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 168) {
      pushToast('Free hours must be a whole number between 1 and 168.', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/trips/${trip.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'update_kyc', detention_free_hours: parsed }),
      });
      const json = (await res.json()) as { bundle?: TripBundle; error?: string };
      if (!res.ok || !json.bundle) {
        pushToast(json.error || 'Failed to update free hours', 'error');
        return;
      }
      setBundle(json.bundle);
      setFreeHoursInput(String(json.bundle.trip.detention_free_hours ?? parsed));
      pushToast(`Detention free time updated to ${parsed}h.`, 'success');
    } finally {
      setBusy(false);
    }
  }

  const photoSlots = [
    { label: 'Empty Container + Front Plate', url: trip.empty_photo_url },
    { label: '50% Loaded', url: trip.loading_50_photo_url },
    { label: '100% Loaded', url: trip.loading_100_photo_url },
    { label: 'Locked Bolt Seal + Rear Plate', url: trip.seal_photo_url },
    { label: 'Signed POD Copy', url: trip.pod_photo_url },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/admin/dispatch"
            className="inline-flex items-center gap-1 text-xs font-semibold text-stone-600 hover:text-[#e85d3f]"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Dispatch Control Tower
          </Link>
          <h1 className="mt-1 text-2xl font-extrabold text-[#24211f]">
            {trip.lr_number} — Gate KYC &amp; Dual-Lock Payout
          </h1>
          <p className="text-xs text-stone-600">
            {client.company_name} • {trip.origin_hub} → {trip.destination_hub} •{' '}
            {vehicle?.vehicle_number || 'No Vehicle'} ({vehicle?.vehicle_type || '-'})
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => downloadLorryReceiptPdf(bundle, firm, true)}
            className="rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-bold hover:bg-stone-100"
          >
            Download 4-Copy LR PDF
          </button>
          <Link
            href={`/driver/trip/${trip.id}`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#f4d06f] px-3.5 py-2 text-xs font-bold text-[#24211f]"
          >
            <Camera className="h-3.5 w-3.5" /> Open Driver Camera Link
            <ExternalLink className="h-3 w-3" />
          </Link>
        </div>
      </div>

      {/* Dual-Gate Unlock Banner */}
      <div className="rounded-2xl border border-stone-800 bg-[#24211f] p-5 text-white shadow-sm">
        <div className="grid gap-3 pb-4 border-b border-stone-800 sm:grid-cols-3">
          <div
            className={`flex items-center gap-3 rounded-xl border p-3 ${
              trip.kyc_complete
                ? 'border-emerald-700 bg-emerald-950/50'
                : 'border-amber-700/70 bg-stone-900'
            }`}
          >
            {trip.kyc_complete ? (
              <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-400" />
            ) : (
              <Lock className="h-5 w-5 shrink-0 text-[#f4d06f]" />
            )}
            <div className="text-xs">
              <div className="font-bold">Gate 1: 10-Point KYC</div>
              <div className="font-mono text-[11px] text-stone-300">
                {trip.kyc_complete ? '10/10 Passed' : 'Checklist Incomplete'}
              </div>
            </div>
          </div>

          <div
            className={`flex items-center gap-3 rounded-xl border p-3 ${
              clientAdvReady
                ? 'border-emerald-700 bg-emerald-950/50'
                : 'border-rose-700/70 bg-stone-900'
            }`}
          >
            {clientAdvReady ? (
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
            ) : (
              <ShieldAlert className="h-5 w-5 shrink-0 text-[#e85d3f]" />
            )}
            <div className="text-xs">
              <div className="font-bold">Gate 2: Factory 80% IN</div>
              <div className="font-mono text-[11px] text-stone-300">
                {formatINR(financials.client_adv_recd)} / {formatINR(requiredAdvance)}
              </div>
            </div>
          </div>

          <div
            className={`flex items-center gap-3 rounded-xl border p-3 ${
              alreadyPaid
                ? 'border-emerald-600 bg-emerald-900/40'
                : canRelease
                  ? 'border-[#f4d06f] bg-stone-900'
                  : 'border-stone-700 bg-stone-900/50'
            }`}
          >
            <ArrowRight className="h-5 w-5 shrink-0 text-[#f4d06f]" />
            <div className="text-xs">
              <div className="font-bold">Gate 3: 80% IMPS Payout</div>
              <div className="font-mono text-[11px] text-[#f4d06f]">
                {alreadyPaid
                  ? `Paid ${formatINR(financials.truck_adv_paid)}`
                  : canRelease
                    ? `Unlocked (${formatINR(requiredAdvance)})`
                    : 'Locked by Guardrail'}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-sm font-bold text-[#f4d06f]">
              {canRelease ? (
                <Unlock className="h-4 w-4 text-emerald-400" />
              ) : (
                <Lock className="h-4 w-4 text-[#e85d3f]" />
              )}
              RC-Verified Beneficiary Payout Console
            </div>
            <p className="mt-1 text-xs text-stone-300">
              Owner: {vehicle?.owner_name || 'N/A'} | A/C:{' '}
              <span className="font-mono">{vehicle?.bank_account_no || '-'}</span> | IFSC:{' '}
              <span className="font-mono">{vehicle?.bank_ifsc || '-'}</span>
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:min-w-[300px]">
            <input
              value={manualUtr}
              onChange={(e) => setManualUtr(e.target.value.toUpperCase())}
              placeholder="Optional Phase 1 Manual IMPS UTR (blank = Cashfree)"
              className="rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 font-mono text-xs text-white placeholder:text-stone-500"
            />
            {!clientAdvReady && (
              <label className="flex items-center gap-2 text-[11px] text-amber-300">
                <input
                  type="checkbox"
                  checked={creditOverride}
                  onChange={(e) => setCreditOverride(e.target.checked)}
                  className="accent-[#e85d3f]"
                />
                Admin Credit Override (Approved Credit Account Only)
              </label>
            )}
            <button
              type="button"
              disabled={!canRelease || busy}
              onClick={handleReleaseAdvance}
              className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition ${
                alreadyPaid
                  ? 'bg-emerald-700 text-white'
                  : canRelease
                    ? 'bg-[#e85d3f] text-white hover:bg-[#d14c30]'
                    : 'cursor-not-allowed bg-stone-700 text-stone-400'
              }`}
            >
              {alreadyPaid ? (
                <>
                  <CheckCircle2 className="h-4 w-4" /> 80% Advance Already Paid
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  {busy
                    ? 'Processing Payout...'
                    : `Release 80% IMPS (${formatINR(requiredAdvance)})`}
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <GateChecklist
            checklist={trip.kyc_checklist}
            boltSealNumber={trip.bolt_seal_number || ''}
            ewayBillNo={trip.eway_bill_no || ''}
            kycComplete={trip.kyc_complete}
            partyInvoiceDate={trip.party_invoice_date}
            vehicle={vehicle}
            grapStage={firm.grap_stage}
            onSave={handleSaveKyc}
          />
        </div>

        <div className="space-y-6">
          {/* Consignee Delivery e-POD OTP Guardrail */}
          <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm text-xs">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#24211f]">
                <KeyRound className="h-4 w-4 text-[#e85d3f]" />
                Consignee e-POD OTP
              </h3>
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                  trip.pod_otp_verified_at
                    ? 'bg-emerald-100 text-emerald-800'
                    : otpLocked
                      ? 'bg-rose-100 text-rose-800'
                      : 'bg-amber-100 text-amber-800'
                }`}
              >
                {trip.pod_otp_verified_at
                  ? 'VERIFIED'
                  : otpLocked
                    ? `LOCKED ${otpAttempts}/${MAX_POD_OTP_ATTEMPTS}`
                    : `PENDING ${otpAttempts}/${MAX_POD_OTP_ATTEMPTS}`}
              </span>
            </div>
            <div className="mt-3 flex items-center justify-between rounded-xl bg-[#24211f] px-3.5 py-2.5 text-white">
              <span className="text-[11px] text-stone-300">Active 6-Digit OTP</span>
              <span className="font-mono text-base font-extrabold tracking-widest text-[#f4d06f]">
                {trip.pod_otp_code || 'NOT SET'}
              </span>
            </div>
            <p className="mt-2 text-[11px] text-stone-500">
              Visible only to Admin and Consignor Client — never exposed to Driver, Partner, or public tracking.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={handleResetPodOtp}
              className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-stone-300 bg-stone-50 py-2 font-bold text-[#24211f] hover:bg-stone-100 disabled:opacity-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {trip.pod_otp_code ? 'Reset / Regenerate OTP' : 'Generate Delivery OTP'}
            </button>
          </div>

          {/* Geotagged Photo Vault */}
          <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <h3 className="text-sm font-bold text-[#24211f]">
              Driver Geotagged Photo Audit
            </h3>
            <div className="mt-3 space-y-2.5">
              {photoSlots.map((slot) => (
                <div
                  key={slot.label}
                  className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-stone-700">{slot.label}</span>
                    <span
                      className={`font-mono text-[10px] font-bold ${
                        slot.url ? 'text-emerald-700' : 'text-stone-400'
                      }`}
                    >
                      {slot.url ? 'UPLOADED' : 'PENDING'}
                    </span>
                  </div>
                  {slot.url && (
                    <button
                      type="button"
                      onClick={() => setLightbox({ src: slot.url!, label: slot.label })}
                      className="mt-2 block w-full overflow-hidden rounded-lg"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={slot.url}
                        alt={slot.label}
                        className="h-28 w-full object-cover transition hover:scale-105"
                      />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Pending Partner Halting Claims */}
          {claims.length > 0 && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50/70 p-5 shadow-sm">
              <h3 className="text-sm font-bold text-[#24211f]">
                Partner Halting Claims ({claims.length})
              </h3>
              <div className="mt-3 space-y-2.5">
                {claims.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-stone-200 bg-white p-3 text-xs"
                  >
                    <div className="flex justify-between font-mono font-bold">
                      <span>
                        {c.days} Day{c.days > 1 ? 's' : ''} @ {formatINR(c.rate_per_day)}
                      </span>
                      <span className="text-[#e85d3f]">{formatINR(c.amount)}</span>
                    </div>
                    {c.reason && <p className="mt-1 text-stone-600">{c.reason}</p>}
                    {getHaltingEvidencePath(c.evidence_ref) && (
                      <a
                        href={`/api/storage/file?bucket=halting-evidence&path=${encodeURIComponent(getHaltingEvidencePath(c.evidence_ref)!)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 inline-block font-semibold text-[#e85d3f] underline"
                      >
                        View Supporting Evidence
                      </a>
                    )}
                    {c.status === 'PENDING' ? (
                      <div className="mt-2.5 space-y-2">
                        <div className="grid grid-cols-2 gap-2">
                          <label className="text-[10px] font-semibold text-stone-600">
                            Client Bill (₹)
                            <input
                              type="number"
                              min={0}
                              value={claimSplits[c.id]?.clientAmount ?? String(c.amount)}
                              onChange={(e) =>
                                setClaimSplits((prev) => ({
                                  ...prev,
                                  [c.id]: {
                                    clientAmount: e.target.value,
                                    truckAmount: prev[c.id]?.truckAmount ?? String(c.amount),
                                    note: prev[c.id]?.note ?? '',
                                  },
                                }))
                              }
                              className="mt-0.5 w-full rounded border border-stone-300 px-2 py-1 font-mono"
                            />
                          </label>
                          <label className="text-[10px] font-semibold text-stone-600">
                            Truck Pay (₹)
                            <input
                              type="number"
                              min={0}
                              value={claimSplits[c.id]?.truckAmount ?? String(c.amount)}
                              onChange={(e) =>
                                setClaimSplits((prev) => ({
                                  ...prev,
                                  [c.id]: {
                                    clientAmount: prev[c.id]?.clientAmount ?? String(c.amount),
                                    truckAmount: e.target.value,
                                    note: prev[c.id]?.note ?? '',
                                  },
                                }))
                              }
                              className="mt-0.5 w-full rounded border border-stone-300 px-2 py-1 font-mono"
                            />
                          </label>
                        </div>
                        <input
                          value={claimSplits[c.id]?.note ?? ''}
                          onChange={(e) =>
                            setClaimSplits((prev) => ({
                              ...prev,
                              [c.id]: {
                                clientAmount: prev[c.id]?.clientAmount ?? String(c.amount),
                                truckAmount: prev[c.id]?.truckAmount ?? String(c.amount),
                                note: e.target.value,
                              },
                            }))
                          }
                          placeholder="Optional review note..."
                          className="w-full rounded border border-stone-300 px-2 py-1 text-[11px]"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleReviewClaim(c, 'APPROVED')}
                            className="flex-1 rounded-lg bg-emerald-700 py-1.5 font-bold text-white"
                          >
                            Approve &amp; Post Split
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleReviewClaim(c, 'REJECTED')}
                            className="rounded-lg border border-stone-300 px-3 py-1.5 font-bold text-stone-700"
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-1.5 space-y-0.5 font-mono text-[10px] font-bold text-stone-500">
                        <div>
                          STATUS: {c.status}
                          {c.status === 'APPROVED' &&
                            ` • Client ${formatINR(c.client_amount ?? c.amount)} / Truck ${formatINR(c.truck_amount ?? c.amount)}`}
                        </div>
                        {c.review_note && (
                          <div className="font-sans font-normal text-stone-600">
                            Note: {c.review_note}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Halting / Detention Adder */}
          <form
            onSubmit={handleAddHalting}
            className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#24211f]">
                Detention Clock &amp; Halting Ledger
              </h3>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                  detention.state === 'DETENTION_ACTIVE'
                    ? 'bg-rose-100 text-rose-800'
                    : detention.state === 'CLOSED'
                      ? 'bg-stone-200 text-stone-700'
                      : detention.state === 'FREE_TIME'
                        ? 'bg-sky-100 text-sky-800'
                        : 'bg-stone-100 text-stone-500'
                }`}
              >
                <Clock className="h-3 w-3" /> {detention.state.replace('_', ' ')}
              </span>
            </div>

            <div className="mt-2.5 grid grid-cols-2 gap-2 rounded-xl bg-stone-50 p-3 font-mono text-[11px]">
              <div>
                <span className="text-stone-500">Elapsed:</span>{' '}
                <strong>{detention.elapsedHours}h</strong>
              </div>
              <div>
                <span className="text-stone-500">Free Time:</span>{' '}
                <strong>{detention.freeHours}h</strong>
              </div>
              <div>
                <span className="text-stone-500">Billable:</span>{' '}
                <strong className={detention.billableHours > 0 ? 'text-rose-700' : ''}>
                  {detention.billableHours}h ({detention.billableDays}d)
                </strong>
              </div>
              <div>
                <span className="text-stone-500">Est. Split:</span>{' '}
                <strong>
                  {formatINR(detention.estimatedClientAmount)} / {formatINR(detention.estimatedTruckAmount)}
                </strong>
              </div>
            </div>

            <div className="mt-2.5 flex items-center gap-2 text-xs">
              <label className="text-[11px] font-semibold text-stone-600">
                Free Hours (1–168)
              </label>
              <input
                type="number"
                min={1}
                max={168}
                value={freeHoursInput}
                onChange={(e) => setFreeHoursInput(e.target.value)}
                className="w-20 rounded-lg border border-stone-300 px-2 py-1 font-mono"
              />
              <button
                type="button"
                disabled={busy}
                onClick={handleSaveFreeHours}
                className="rounded-lg border border-stone-300 px-2.5 py-1 text-[11px] font-bold hover:bg-stone-100"
              >
                Save
              </button>
              {detention.billableDays > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setHaltClient(String(detention.estimatedClientAmount));
                    setHaltTruck(String(detention.estimatedTruckAmount));
                  }}
                  className="ml-auto rounded-lg bg-amber-100 px-2 py-1 text-[10px] font-bold text-amber-900 hover:bg-amber-200"
                >
                  Prefill Est.
                </button>
              )}
            </div>

            <p className="mt-2 text-[11px] text-stone-500">
              Standard: ₹1,200/day (14/17/20ft) | ₹1,500/day (32ft) beyond {detention.freeHours}h free time.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <div>
                <label className="mb-1 block font-semibold">Bill Client (INR)</label>
                <input
                  type="number"
                  value={haltClient}
                  onChange={(e) => setHaltClient(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 p-2 font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Pay Truck (INR)</label>
                <input
                  type="number"
                  value={haltTruck}
                  onChange={(e) => setHaltTruck(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 p-2 font-mono"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="mt-3 w-full rounded-xl bg-[#24211f] py-2 text-xs font-bold text-white"
            >
              Add Halting to Ledger
            </button>
          </form>

          {/* Payment Events */}
          <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <h3 className="text-sm font-bold text-[#24211f]">UTR &amp; Payment Audit Log</h3>
            {payment_events.length === 0 ? (
              <p className="mt-2 text-xs text-stone-500">No UTR events recorded yet.</p>
            ) : (
              <div className="mt-3 space-y-2">
                {payment_events.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-[11px]"
                  >
                    <div className="flex justify-between font-bold">
                      <span>{ev.event_type}</span>
                      <span className="font-mono text-emerald-700">{formatINR(ev.amount)}</span>
                    </div>
                    <div className="mt-0.5 font-mono text-stone-500">
                      {ev.rail} • UTR: {ev.utr_number || '-'}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <PhotoLightbox
        src={lightbox?.src || null}
        label={lightbox?.label || ''}
        onClose={() => setLightbox(null)}
      />
    </div>
  );
}

function initialFirmFreeHours(firm: FirmSettings): number {
  return firm.detention_free_hours_default ?? 24;
}

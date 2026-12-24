'use client';

import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, Copy, KeyRound, Lock, ShieldCheck, Truck } from 'lucide-react';
import { PodStatus, TripBundle } from '@/types/freight';
import { formatINR } from '@/lib/utils/compliance';
import { computeDetentionStatus } from '@/lib/utils/operations';
import { PhotoLightbox } from '@/components/ui/PhotoLightbox';
import { PodStatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { NotificationPreferences } from '@/app/client/shipments/NotificationPreferences';
import { TripCancellationRequest } from '@/components/operations/TripCancellationRequest';
import { ExceptionNoticesBanner } from '@/components/client/ExceptionNoticesBanner';

const MILESTONES: Array<{ label: string; statuses: PodStatus[] }> = [
  {
    label: 'Booked',
    statuses: ['Booked', 'Gate KYC', 'In Transit', 'Digital POD', 'Hard Copy POD', 'Settled'],
  },
  {
    label: '10-Pt Gate KYC',
    statuses: ['Gate KYC', 'In Transit', 'Digital POD', 'Hard Copy POD', 'Settled'],
  },
  {
    label: 'Sealed & Dispatched',
    statuses: ['In Transit', 'Digital POD', 'Hard Copy POD', 'Settled'],
  },
  {
    label: 'Digital POD',
    statuses: ['Digital POD', 'Hard Copy POD', 'Settled'],
  },
  {
    label: 'Settled',
    statuses: ['Settled'],
  },
];

export function ClientShipmentsView({ bundles }: { bundles: TripBundle[] }) {
  const { pushToast } = useToast();
  const [lightbox, setLightbox] = useState<{ src: string; label: string } | null>(
    null
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#24211f]">
          Live Shipments &amp; Geotagged Seal Verification
        </h1>
        <p className="text-xs text-stone-600">
          Track 5-step milestone progression, numbered Bolt Seal IDs, E-Way Bill Part-B mapping,
          and loading dock photos.
        </p>
      </div>

      <ExceptionNoticesBanner />

      <NotificationPreferences />

      <div className="space-y-4">
        {bundles.map((b) => (
          <div
            key={b.trip.id}
            id={`trip-${b.trip.id}`}
            className="scroll-mt-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-200 pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-base font-extrabold text-[#24211f]">
                    {b.trip.lr_number}
                  </span>
                  <PodStatusBadge status={b.trip.pod_status} />
                  {b.trip.kyc_complete ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                      <ShieldCheck className="h-3 w-3" /> 10-Pt Gate KYC Passed
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-800">
                      <Lock className="h-3 w-3" /> Gate Inspection In Progress
                    </span>
                  )}
                </div>
                <div className="mt-1 text-xs text-stone-700">
                  {b.trip.origin_hub} → <strong>{b.trip.destination_hub}</strong> •{' '}
                  {b.trip.goods_description}
                </div>
                {b.trip.expected_delivery_at && (
                  <div className="mt-1 font-mono text-[11px] text-stone-600">
                    ETA: {new Date(b.trip.expected_delivery_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} (
                    {b.trip.eta_source === 'GPS_ESTIMATE' ? 'GPS Estimate' : 'Manual Dispatch ETA'}
                    {b.trip.eta_updated_at
                      ? `, updated ${new Date(b.trip.eta_updated_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`
                      : ''}
                    )
                  </div>
                )}
              </div>
              <div className="text-right font-mono text-xs">
                <div className="font-bold text-[#24211f]">
                  Freight: {formatINR(b.financials.total_client_bill)} (5% RCM)
                </div>
                <div className="text-[11px] text-stone-500">
                  Paid: {formatINR(b.financials.client_adv_recd + b.financials.client_bal_recd)}{' '}
                  | Balance: {formatINR(b.financials.client_pending)}
                </div>
              </div>
            </div>

            <TripCancellationRequest
              tripId={b.trip.id}
              cancellationStatus={b.trip.cancellation_status}
              podStatus={b.trip.pod_status}
            />

            {/* 5-Step Shipment Milestone Stepper */}
            <div className="mt-4 grid grid-cols-5 gap-1 sm:gap-2">
              {MILESTONES.map((m, idx) => {
                const reached = m.statuses.includes(b.trip.pod_status);
                return (
                  <div key={m.label} className="min-w-0 text-center">
                    <div
                      className={`mx-auto flex h-6 w-6 items-center justify-center rounded-full font-mono text-[10px] font-bold ${
                        reached
                          ? 'bg-emerald-600 text-white'
                          : 'bg-stone-200 text-stone-500'
                      }`}
                    >
                      {reached ? '✓' : idx + 1}
                    </div>
                    <div
                      className={`mt-1 break-words text-[9px] font-semibold leading-tight sm:text-[10px] ${
                        reached ? 'text-[#24211f]' : 'text-stone-400'
                      }`}
                    >
                      {m.label}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-4 grid gap-3 text-xs sm:grid-cols-4">
              <div className="rounded-xl bg-stone-50 p-3">
                <div className="text-[10px] font-bold uppercase text-stone-500">Vehicle</div>
                <div className="mt-0.5 flex items-center gap-1 font-mono font-bold">
                  <Truck className="h-3.5 w-3.5 text-[#e85d3f]" />
                  {b.vehicle?.vehicle_number || 'Assigning...'}
                </div>
                <div className="text-[11px] text-stone-500">
                  {b.vehicle?.vehicle_type || '-'}
                </div>
              </div>
              <div className="rounded-xl bg-stone-50 p-3">
                <div className="text-[10px] font-bold uppercase text-stone-500">Driver</div>
                <div className="mt-0.5 font-semibold">{b.trip.driver_name}</div>
                <div className="font-mono text-[11px] text-stone-500">
                  {b.trip.driver_phone}
                </div>
              </div>
              <div className="rounded-xl bg-stone-50 p-3">
                <div className="text-[10px] font-bold uppercase text-stone-500">
                  Bolt Seal No.
                </div>
                <div className="mt-0.5 font-mono font-bold text-[#e85d3f]">
                  {b.trip.bolt_seal_number || 'Pending Seal'}
                </div>
                <div className="text-[11px] text-stone-500">Numbered steel seal</div>
              </div>
              <div className="rounded-xl bg-stone-50 p-3">
                <div className="text-[10px] font-bold uppercase text-stone-500">E-Way Bill</div>
                <div className="mt-0.5 font-mono font-bold">
                  {b.trip.eway_bill_no || 'Part-B Pending'}
                </div>
                {b.trip.eway_bill_no ? (
                  <div className="text-[11px] text-stone-600">
                    Recorded locally — verify on GST portal
                  </div>
                ) : (
                  <div className="flex items-center gap-1 text-[11px] text-amber-800">
                    <AlertTriangle className="h-3 w-3" /> Not yet provided
                  </div>
                )}
              </div>
            </div>

            {(b.trip.pod_otp_code || b.trip.pod_otp_verified_at || b.trip.reported_at) && (
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-stone-200 bg-amber-50/60 px-3 py-2 text-xs">
                {b.trip.pod_otp_verified_at ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 font-mono text-[11px] font-bold text-emerald-800">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Consignee e-POD OTP Verified
                  </span>
                ) : b.trip.pod_otp_code ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 font-semibold text-stone-700">
                      <KeyRound className="h-3.5 w-3.5 text-[#e85d3f]" />
                      Consignee Delivery OTP:
                    </span>
                    <span className="rounded-lg bg-[#24211f] px-2.5 py-0.5 font-mono text-xs font-extrabold tracking-widest text-[#f4d06f]">
                      {b.trip.pod_otp_code}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(b.trip.pod_otp_code || '');
                        pushToast('Delivery OTP copied — share with consignee receiver only.', 'success');
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-white px-2 py-0.5 text-[10px] font-bold text-stone-700 hover:bg-stone-100"
                    >
                      <Copy className="h-3 w-3" /> Copy
                    </button>
                    <span className="text-[11px] text-stone-500">
                      Share only with unloading gate receiver to confirm delivery.
                    </span>
                  </div>
                ) : null}

                {b.trip.reported_at && (() => {
                  const det = computeDetentionStatus({
                    reportedAt: b.trip.reported_at,
                    unloadedAt: b.trip.unloaded_at,
                    freeHours: b.trip.detention_free_hours ?? 24,
                  });
                  return (
                    <span
                      className={`ml-auto inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                        det.state === 'DETENTION_ACTIVE'
                          ? 'bg-rose-100 text-rose-800'
                          : det.state === 'CLOSED'
                            ? 'bg-stone-200 text-stone-700'
                            : 'bg-sky-100 text-sky-800'
                      }`}
                    >
                      <Clock className="h-3 w-3" />
                      {det.state === 'DETENTION_ACTIVE'
                        ? `Detention: ${det.billableHours}h over ${det.freeHours}h free (${det.billableDays}d)`
                        : det.state === 'CLOSED'
                          ? `Gate wait: ${det.elapsedHours}h (${det.freeHours}h free)`
                          : `Free time: ${det.remainingFreeHours}h left`}
                    </span>
                  );
                })()}
              </div>
            )}

            {(b.trip.empty_photo_url ||
              b.trip.loading_100_photo_url ||
              b.trip.seal_photo_url ||
              b.trip.pod_photo_url) && (
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  ['Empty + Plate', b.trip.empty_photo_url],
                  ['100% Loaded', b.trip.loading_100_photo_url],
                  ['Bolt Seal', b.trip.seal_photo_url],
                  ['Signed POD', b.trip.pod_photo_url],
                ]
                  .filter(([, url]) => Boolean(url))
                  .map(([label, url]) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => setLightbox({ src: url!, label: label! })}
                      className="overflow-hidden rounded-xl border border-stone-200 p-1.5 text-left hover:border-[#e85d3f]"
                    >
                      <div className="mb-1 text-[10px] font-bold text-stone-600">
                        {label}
                      </div>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={url!}
                        alt={label!}
                        className="h-24 w-full rounded object-cover"
                      />
                    </button>
                  ))}
              </div>
            )}
          </div>
        ))}
      </div>

      <PhotoLightbox
        src={lightbox?.src || null}
        label={lightbox?.label || ''}
        onClose={() => setLightbox(null)}
      />
    </div>
  );
}

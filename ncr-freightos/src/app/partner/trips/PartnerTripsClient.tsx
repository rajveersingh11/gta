'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Camera,
  CheckCircle2,
  Clock,
  Copy,
  Lock,
  Send,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { PartnerDriver, TripBundle } from '@/types/freight';
import { formatINR, formatWhatsAppUrl } from '@/lib/utils/compliance';
import { computeDetentionStatus } from '@/lib/utils/operations';
import { PodStatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { TripCancellationRequest } from '@/components/operations/TripCancellationRequest';

export function PartnerTripsClient({
  initialTrips,
  initialDrivers,
  ownerPan,
}: {
  initialTrips: TripBundle[];
  initialDrivers: PartnerDriver[];
  ownerPan: string;
}) {
  const { pushToast } = useToast();
  const [trips, setTrips] = useState(initialTrips);
  const [drivers, setDrivers] = useState(initialDrivers);
  const [assignModalTrip, setAssignModalTrip] = useState<TripBundle | null>(null);
  const [selectedDriverId, setSelectedDriverId] = useState(
    initialDrivers[0]?.id || 'new'
  );
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('+91');
  const [newDl, setNewDl] = useState('');
  const [busy, setBusy] = useState(false);

  function buildDriverUrl(b: TripBundle): string {
    const origin =
      typeof window !== 'undefined' ? window.location.origin : '';
    return `${origin}/driver/trip/${b.trip.id}?token=${encodeURIComponent(
      b.trip.driver_token
    )}`;
  }

  function buildDriverWhatsApp(b: TripBundle): string {
    const url = buildDriverUrl(b);
    const msg = `Namaste ${b.trip.driver_name} ji,\n\nAapki trip assign ho gayi hai:\n• LR No: ${b.trip.lr_number}\n• Gaadi: ${b.vehicle?.vehicle_number || '-'}\n• Pickup: ${b.trip.origin_hub}\n• Drop: ${b.trip.destination_hub}\n• Bolt Seal: ${b.trip.bolt_seal_number || 'Gate par confirm karein'}\n\nLoading, Seal aur Signed POD photos is link par upload karein:\n${url}`;
    return formatWhatsAppUrl(b.trip.driver_phone, msg);
  }

  async function copyDriverLink(b: TripBundle) {
    await navigator.clipboard.writeText(buildDriverUrl(b));
    pushToast(`Driver POD link copied for ${b.trip.driver_name}`, 'success');
  }

  async function handleAssignDriver(e: React.FormEvent) {
    e.preventDefault();
    if (!assignModalTrip) return;
    setBusy(true);
    try {
      let driverName = '';
      let driverPhone = '';
      let driverDl = '';

      if (selectedDriverId === 'new') {
        const res = await fetch('/api/drivers', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            driver_name: newName,
            driver_phone: newPhone,
            driver_dl_no: newDl,
            dl_verified_sarathi: true,
            assigned_vehicle_id: assignModalTrip.trip.vehicle_id,
            owner_pan: ownerPan,
          }),
        });
        const json = (await res.json()) as {
          driver?: PartnerDriver;
          error?: string;
        };
        if (!res.ok || !json.driver) {
          throw new Error(json.error || 'Failed to save driver');
        }
        setDrivers((prev) => [json.driver!, ...prev]);
        driverName = json.driver.driver_name;
        driverPhone = json.driver.driver_phone;
        driverDl = json.driver.driver_dl_no;
      } else {
        const picked = drivers.find((d) => d.id === selectedDriverId);
        if (!picked) throw new Error('Pick a driver');
        driverName = picked.driver_name;
        driverPhone = picked.driver_phone;
        driverDl = picked.driver_dl_no;
      }

      const patchRes = await fetch(`/api/trips/${assignModalTrip.trip.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'assign_driver',
          driver_name: driverName,
          driver_phone: driverPhone,
          driver_dl_no: driverDl,
        }),
      });
      const patchJson = (await patchRes.json()) as {
        bundle?: TripBundle;
        error?: string;
      };
      if (!patchRes.ok || !patchJson.bundle) {
        throw new Error(patchJson.error || 'Failed to assign driver');
      }
      setTrips((prev) =>
        prev.map((x) => (x.trip.id === assignModalTrip.trip.id ? patchJson.bundle! : x))
      );
      setAssignModalTrip(null);
      pushToast(`Driver ${driverName} assigned to ${patchJson.bundle.trip.lr_number}!`, 'success');
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Driver assignment failed',
        'error'
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-extrabold text-[#24211f]">
          Active Trips, Driver Assignment &amp; 80% IMPS Status
        </h1>
        <p className="text-xs text-stone-600">
          Assign your verified driver and send their zero-rate WhatsApp POD upload link directly.
        </p>
      </div>

      <div className="space-y-3">
        {trips.map((b) => {
          const advTarget = Math.round(b.financials.truck_hire * 0.8);
          const advPaid = b.financials.truck_adv_paid;
          const clientReady = b.financials.client_adv_recd >= advTarget;
          return (
            <div
              key={b.trip.id}
              className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm text-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-extrabold text-[#24211f]">
                      {b.trip.lr_number}
                    </span>
                    <span className="rounded bg-stone-100 px-2 py-0.5 font-mono text-[10px] font-bold">
                      {b.vehicle?.vehicle_number}
                    </span>
                    <PodStatusBadge status={b.trip.pod_status} />
                  </div>
                  <div className="mt-1.5 font-semibold text-stone-700">
                    {b.trip.origin_hub} → {b.trip.destination_hub}
                  </div>
                  <div className="mt-0.5 text-stone-500">
                    Bolt Seal: {b.trip.bolt_seal_number || 'Pending'}
                  </div>
                </div>
                <div className="text-right font-mono">
                  <div className="text-sm font-extrabold text-[#24211f]">
                    {formatINR(b.financials.total_truck_pay)}
                  </div>
                  <div className="text-[11px] text-amber-700">
                    Bal Due: {formatINR(b.financials.truck_pending)}
                  </div>
                </div>
              </div>

              <TripCancellationRequest
                tripId={b.trip.id}
                cancellationStatus={b.trip.cancellation_status}
                podStatus={b.trip.pod_status}
              />

              {/* Assigned Driver Card + Send POD Link */}
              <div className="mt-3 rounded-xl border border-stone-200 bg-stone-50 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 font-bold text-[#24211f]">
                      <UserCheck className="h-3.5 w-3.5 text-[#e85d3f]" />
                      Driver: {b.trip.driver_name}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-stone-500">
                      {b.trip.driver_phone} • DL: {b.trip.driver_dl_no || 'Update DL'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAssignModalTrip(b)}
                    className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-[11px] font-bold hover:bg-stone-100"
                  >
                    Assign / Change Driver
                  </button>
                </div>

                <div className="mt-2.5 flex flex-wrap gap-2">
                  <a
                    href={buildDriverWhatsApp(b)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-[11px] font-bold text-white hover:bg-emerald-700"
                  >
                    <Send className="h-3.5 w-3.5" /> WhatsApp Driver POD Link
                  </a>
                  <button
                    type="button"
                    onClick={() => copyDriverLink(b)}
                    className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-3 py-2 text-[11px] font-bold"
                  >
                    <Copy className="h-3.5 w-3.5" /> Copy Link
                  </button>
                  <Link
                    href={`/driver/trip/${b.trip.id}?token=${encodeURIComponent(
                      b.trip.driver_token
                    )}`}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#24211f] px-3 py-2 text-[11px] font-bold text-[#f4d06f]"
                  >
                    <Camera className="h-3.5 w-3.5" /> Preview
                  </Link>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-stone-100 pt-3">
                {b.trip.kyc_complete ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 font-bold text-emerald-800">
                    <ShieldCheck className="h-3.5 w-3.5" /> Gate KYC Passed
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 font-bold text-amber-800">
                    <Lock className="h-3.5 w-3.5" /> Pending Gate KYC
                  </span>
                )}

                {b.trip.reported_at && (() => {
                  const det = computeDetentionStatus({
                    reportedAt: b.trip.reported_at,
                    unloadedAt: b.trip.unloaded_at,
                    freeHours: b.trip.detention_free_hours ?? 24,
                  });
                  return (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-mono text-[10px] font-bold ${
                        det.state === 'DETENTION_ACTIVE'
                          ? 'bg-rose-100 text-rose-800'
                          : det.state === 'CLOSED'
                            ? 'bg-stone-200 text-stone-700'
                            : 'bg-sky-100 text-sky-800'
                      }`}
                    >
                      <Clock className="h-3 w-3" />
                      {det.state === 'DETENTION_ACTIVE'
                        ? `Halting: ${det.billableHours}h over ${det.freeHours}h free (${det.billableDays}d)`
                        : det.state === 'CLOSED'
                          ? `Wait: ${det.elapsedHours}h (${det.freeHours}h free)`
                          : `Free wait: ${det.remainingFreeHours}h left`}
                    </span>
                  );
                })()}

                {advPaid > 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-2.5 py-1 font-bold text-white">
                    <CheckCircle2 className="h-3.5 w-3.5" /> 80% IMPS Paid (
                    {formatINR(advPaid)})
                  </span>
                ) : b.trip.kyc_complete && clientReady ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#e85d3f] px-2.5 py-1 font-bold text-white">
                    <Clock className="h-3.5 w-3.5" /> Ready for 80% IMPS (
                    {formatINR(advTarget)})
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2.5 py-1 font-semibold text-stone-700">
                    <Clock className="h-3.5 w-3.5" /> 80% Due on Gate-Out:{' '}
                    {formatINR(advTarget)}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Assign / Change Driver Modal */}
      {assignModalTrip && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-md">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <h3 className="text-base font-extrabold text-[#24211f]">
                Assign Driver ({assignModalTrip.trip.lr_number})
              </h3>
              <button
                type="button"
                onClick={() => setAssignModalTrip(null)}
                className="text-xs font-bold text-stone-500"
              >
                CLOSE
              </button>
            </div>
            <form onSubmit={handleAssignDriver} className="mt-4 space-y-3 text-xs">
              <select
                value={selectedDriverId}
                onChange={(e) => setSelectedDriverId(e.target.value)}
                className="w-full rounded-xl border border-stone-300 p-2.5 font-semibold"
              >
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.driver_name} ({d.driver_phone}) — DL: {d.driver_dl_no}
                  </option>
                ))}
                <option value="new">+ Add New Driver Now</option>
              </select>

              {selectedDriverId === 'new' && (
                <div className="space-y-2 rounded-xl border border-stone-200 bg-stone-50 p-3">
                  <input
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Driver Full Name"
                    className="w-full rounded-lg border border-stone-300 bg-white p-2"
                  />
                  <input
                    required
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    placeholder="Driver Mobile (+91...)"
                    className="w-full rounded-lg border border-stone-300 bg-white p-2 font-mono"
                  />
                  <input
                    required
                    value={newDl}
                    onChange={(e) => setNewDl(e.target.value.toUpperCase())}
                    placeholder="Sarathi DL Number"
                    className="w-full rounded-lg border border-stone-300 bg-white p-2 font-mono"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-[#e85d3f] py-3 text-xs font-extrabold text-white"
              >
                {busy ? 'Saving...' : 'Save Assigned Driver'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

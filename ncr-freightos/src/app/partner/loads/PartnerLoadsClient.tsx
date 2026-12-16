'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { MapPin, PackageSearch, Truck, UserPlus } from 'lucide-react';
import { PartnerDriver, TripBundle, Vehicle } from '@/types/freight';
import { formatINR } from '@/lib/utils/compliance';
import { useToast } from '@/components/ui/ToastProvider';

export function PartnerLoadsClient({
  openLoads: initialLoads,
  myVehicles,
  myDrivers: initialDrivers,
  ownerPan,
}: {
  openLoads: TripBundle[];
  myVehicles: Vehicle[];
  myDrivers: PartnerDriver[];
  ownerPan: string;
}) {
  const router = useRouter();
  const { pushToast } = useToast();
  const [loads, setLoads] = useState(initialLoads);
  const [drivers, setDrivers] = useState(initialDrivers);
  const [assignModalLoad, setAssignModalLoad] = useState<TripBundle | null>(null);
  const [selectedVehicleId, setSelectedVehicleId] = useState(myVehicles[0]?.id || '');
  const [selectedDriverId, setSelectedDriverId] = useState(initialDrivers[0]?.id || 'new');
  const [newDriverName, setNewDriverName] = useState('');
  const [newDriverPhone, setNewDriverPhone] = useState('+91');
  const [newDriverDl, setNewDriverDl] = useState('');
  const [lang, setLang] = useState<'en' | 'hi'>('en');
  const [busy, setBusy] = useState(false);

  async function confirmAcceptLoad(e: React.FormEvent) {
    e.preventDefault();
    if (!assignModalLoad || !selectedVehicleId) return;
    setBusy(true);
    try {
      let driverName = '';
      let driverPhone = '';
      let driverDl = '';

      if (selectedDriverId === 'new') {
        const drvRes = await fetch('/api/drivers', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            driver_name: newDriverName,
            driver_phone: newDriverPhone,
            driver_dl_no: newDriverDl,
            dl_verified_sarathi: true,
            assigned_vehicle_id: selectedVehicleId,
            owner_pan: ownerPan,
          }),
        });
        const drvJson = (await drvRes.json()) as {
          driver?: PartnerDriver;
          error?: string;
        };
        if (!drvRes.ok || !drvJson.driver) {
          throw new Error(drvJson.error || 'Failed to save new driver');
        }
        setDrivers((prev) => [drvJson.driver!, ...prev]);
        driverName = drvJson.driver.driver_name;
        driverPhone = drvJson.driver.driver_phone;
        driverDl = drvJson.driver.driver_dl_no;
      } else {
        const picked = drivers.find((d) => d.id === selectedDriverId);
        if (!picked) throw new Error('Select a driver');
        driverName = picked.driver_name;
        driverPhone = picked.driver_phone;
        driverDl = picked.driver_dl_no;
      }

      const res = await fetch(`/api/trips/${assignModalLoad.trip.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'accept_load',
          vehicle_id: selectedVehicleId,
          driver_name: driverName,
          driver_phone: driverPhone,
          driver_dl_no: driverDl,
        }),
      });
      if (!res.ok) throw new Error('Failed to accept load');
      setLoads((prev) => prev.filter((l) => l.trip.id !== assignModalLoad.trip.id));
      setAssignModalLoad(null);
      pushToast(
        `Load accepted! Truck & Driver (${driverName}) assigned — go to Trips to send POD link.`,
        'success'
      );
      router.refresh();
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Error accepting load',
        'error'
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-extrabold text-[#24211f]">
            {lang === 'hi' ? 'Naye Loads (Delhi NCR Spot)' : 'NCR Spot Load Board'}
          </h1>
          <p className="text-xs text-stone-600">
            {lang === 'hi'
              ? 'Gate-Out par 80% turant IMPS (10-Point KYC ke baad).'
              : '80% IMPS advance released strictly on Gate-Out after 10-Point KYC.'}
          </p>
        </div>

        <div className="flex rounded-xl border border-stone-300 bg-white p-0.5 text-[11px] font-bold">
          <button
            type="button"
            onClick={() => setLang('en')}
            className={`rounded-lg px-2.5 py-1 ${
              lang === 'en' ? 'bg-[#24211f] text-[#f4d06f]' : 'text-stone-500'
            }`}
          >
            English
          </button>
          <button
            type="button"
            onClick={() => setLang('hi')}
            className={`rounded-lg px-2.5 py-1 ${
              lang === 'hi' ? 'bg-[#24211f] text-[#f4d06f]' : 'text-stone-500'
            }`}
          >
            Hinglish
          </button>
        </div>
      </div>

      {loads.length === 0 ? (
        <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center shadow-sm">
          <PackageSearch className="mx-auto h-9 w-9 text-stone-400" />
          <div className="mt-2 text-sm font-bold text-[#24211f]">
            {lang === 'hi'
              ? 'Abhi koi khali spot load nahi hai'
              : 'No Unassigned Spot Loads Right Now'}
          </div>
          <p className="mt-1 text-xs text-stone-500">
            Book a container in the Client Portal or create an unassigned trip in Admin Dispatch
            to see live spot loads appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {loads.map((b) => (
            <div
              key={b.trip.id}
              className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="rounded bg-[#24211f] px-2 py-0.5 font-mono text-[10px] font-bold text-[#f4d06f]">
                    {b.trip.lr_number}
                  </span>
                  <h2 className="mt-2 flex items-center gap-1.5 text-sm font-extrabold text-[#24211f]">
                    <MapPin className="h-4 w-4 shrink-0 text-[#e85d3f]" />
                    {b.trip.origin_hub} → {b.trip.destination_hub}
                  </h2>
                  <p className="mt-1 text-xs text-stone-600">
                    {b.trip.goods_description} • {b.trip.charged_weight_kg || '-'} Kg
                  </p>
                </div>
                <div className="text-right font-mono">
                  <div className="text-lg font-extrabold text-emerald-700">
                    {formatINR(b.financials.truck_hire)}
                  </div>
                  <div className="text-[11px] font-semibold text-stone-500">
                    80% Gate-Out: {formatINR(Math.round(b.financials.truck_hire * 0.8))}
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={myVehicles.length === 0}
                onClick={() => setAssignModalLoad(b)}
                className="mt-3 w-full rounded-xl bg-[#e85d3f] py-3 text-xs font-extrabold text-white shadow-sm hover:bg-[#d14c30] disabled:opacity-50"
              >
                {lang === 'hi'
                  ? 'Load Pakdein (Gaadi & Driver Chunein)'
                  : 'Accept Load & Assign Truck + Driver'}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Assign Truck & Driver Modal */}
      {assignModalLoad && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-stone-200 bg-white p-6 shadow-md">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-[#24211f]">
                  Assign Truck &amp; Driver
                </h3>
                <p className="font-mono text-[11px] text-stone-500">
                  {assignModalLoad.trip.lr_number} •{' '}
                  {formatINR(assignModalLoad.financials.truck_hire)} Hire
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAssignModalLoad(null)}
                className="text-xs font-bold text-stone-500"
              >
                CLOSE
              </button>
            </div>

            <form onSubmit={confirmAcceptLoad} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 flex items-center gap-1 font-bold text-stone-700">
                  <Truck className="h-3.5 w-3.5 text-[#e85d3f]" /> Select Verified Truck
                </label>
                <select
                  value={selectedVehicleId}
                  onChange={(e) => setSelectedVehicleId(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 p-2.5 font-mono font-bold"
                >
                  {myVehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.vehicle_number} — {v.vehicle_type}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 flex items-center gap-1 font-bold text-stone-700">
                  <UserPlus className="h-3.5 w-3.5 text-[#e85d3f]" /> Select or Add Driver
                </label>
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
              </div>

              {selectedDriverId === 'new' && (
                <div className="space-y-2.5 rounded-xl border border-stone-200 bg-stone-50 p-3">
                  <input
                    required
                    value={newDriverName}
                    onChange={(e) => setNewDriverName(e.target.value)}
                    placeholder="Driver Full Name"
                    className="w-full rounded-lg border border-stone-300 bg-white p-2"
                  />
                  <input
                    required
                    value={newDriverPhone}
                    onChange={(e) => setNewDriverPhone(e.target.value)}
                    placeholder="Driver Mobile (+91...)"
                    className="w-full rounded-lg border border-stone-300 bg-white p-2 font-mono"
                  />
                  <input
                    required
                    value={newDriverDl}
                    onChange={(e) => setNewDriverDl(e.target.value.toUpperCase())}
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
                {busy ? 'Assigning...' : 'Confirm Truck & Driver'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

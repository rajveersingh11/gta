'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  Phone,
  Plus,
  ShieldAlert,
  Truck,
  UserPlus,
  Users,
} from 'lucide-react';
import { PartnerDriver, Vehicle, VehicleType } from '@/types/freight';
import { scanComplianceExpiries } from '@/lib/compliance/expiryScanner';
import { useToast } from '@/components/ui/ToastProvider';

export function PartnerFleetClient({
  initialVehicles,
  initialDrivers,
  vehicleHistory,
  ownerPan,
  ownerName,
  ownerPhone,
  bankAccountNo,
  bankIfsc,
}: {
  initialVehicles: Vehicle[];
  initialDrivers: PartnerDriver[];
  vehicleHistory: Array<{
    vehicleId: string;
    lrNumber: string;
    tripDate: string;
    driverName: string;
    origin: string;
    destination: string;
    status: string;
  }>;
  ownerPan: string;
  ownerName: string;
  ownerPhone: string;
  bankAccountNo: string;
  bankIfsc: string;
}) {
  const { pushToast } = useToast();
  const [vehicles, setVehicles] = useState<Vehicle[]>(initialVehicles);
  const [drivers, setDrivers] = useState<PartnerDriver[]>(initialDrivers);
  const [showAddDriver, setShowAddDriver] = useState(false);
  const [showAddTruck, setShowAddTruck] = useState(false);
  const [busy, setBusy] = useState(false);

  // Add Driver form
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('+91');
  const [driverDl, setDriverDl] = useState('');
  const [aadhaar4, setAadhaar4] = useState('');
  const [sarathiOk, setSarathiOk] = useState(true);
  const [assignedVehId, setAssignedVehId] = useState(initialVehicles[0]?.id || '');

  // Add Truck form
  const [vehNo, setVehNo] = useState('');
  const [vehType, setVehType] = useState<VehicleType>('20ft Closed');
  const expiringVehicleDocs = scanComplianceExpiries({ vehicles, trips: [] }).expiringVehicleDocs;
  const [rcOk, setRcOk] = useState(true);

  async function handleAddDriver(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch('/api/drivers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          driver_name: driverName,
          driver_phone: driverPhone,
          driver_dl_no: driverDl,
          dl_verified_sarathi: sarathiOk,
          aadhaar_last4: aadhaar4 || '',
          assigned_vehicle_id: assignedVehId || null,
          owner_pan: ownerPan,
        }),
      });
      const json = (await res.json()) as { driver?: PartnerDriver; error?: string };
      if (!res.ok || !json.driver) {
        throw new Error(json.error || 'Failed to add driver');
      }
      setDrivers((prev) => [json.driver!, ...prev]);
      setDriverName('');
      setDriverPhone('+91');
      setDriverDl('');
      setAadhaar4('');
      setShowAddDriver(false);
      pushToast(`Driver ${json.driver.driver_name} added to your fleet!`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Error adding driver', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleAddTruck(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch('/api/vehicles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vehicle_number: vehNo,
          vehicle_type: vehType,
          owner_name: ownerName,
          owner_pan: ownerPan,
          owner_phone: ownerPhone,
          bank_account_no: bankAccountNo,
          bank_ifsc: bankIfsc,
          tds_declaration_signed: false,
          rc_verified_mparivahan: rcOk,
          bs6_ncr_compliant: true,
        }),
      });
      const json = (await res.json()) as { vehicle?: Vehicle; error?: string };
      if (!res.ok || !json.vehicle) {
        throw new Error(json.error || 'Failed to add truck');
      }
      setVehicles((prev) => [json.vehicle!, ...prev]);
      setVehNo('');
      setShowAddTruck(false);
      pushToast(`Truck ${json.vehicle.vehicle_number} added!`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Error adding truck', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Drivers Section */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="flex items-center gap-2 text-xl font-extrabold text-[#24211f]">
              <Users className="h-5 w-5 text-[#e85d3f]" />
              My Verified Drivers ({drivers.length})
            </h1>
            <p className="text-xs text-stone-600">
              Add drivers with Sarathi HMV/TRANS DL &amp; mobile number so you can assign them
              to loads and send zero-rate POD links.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddDriver(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#e85d3f] px-3.5 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-[#d14c30]"
          >
            <UserPlus className="h-4 w-4" /> + Add Driver
          </button>
        </div>

        {drivers.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-6 text-center text-xs text-stone-500">
            No drivers added yet. Click <strong>+ Add Driver</strong> to register a driver
            with Sarathi HMV DL.
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {drivers.map((d) => {
              const truck = vehicles.find((v) => v.id === d.assigned_vehicle_id);
              return (
                <div
                  key={d.id}
                  className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-extrabold text-[#24211f]">
                        {d.driver_name}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1 font-mono text-stone-600">
                        <Phone className="h-3 w-3 text-[#e85d3f]" /> {d.driver_phone}
                      </div>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                        d.dl_verified_sarathi
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {d.dl_verified_sarathi ? 'SARATHI HMV ✓' : 'DL PENDING'}
                    </span>
                  </div>
                  <div className="mt-2.5 rounded-xl bg-stone-50 p-2.5 font-mono text-[11px] text-stone-600">
                    <div>DL: {d.driver_dl_no}</div>
                    <div className="mt-0.5">
                      Default Truck: {truck ? truck.vehicle_number : 'Any Available'}
                      {d.aadhaar_last4 ? ` • Aadhaar ****${d.aadhaar_last4}` : ''}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Trucks Section */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-extrabold text-[#24211f]">
              My Verified Fleet ({vehicles.length}) &amp; Sec 393(4) TDS
            </h2>
            <p className="text-xs text-stone-600">
              Keep mParivahan RC, Insurance, Fitness, and signed Section 393(4) declaration
              active for instant Gate-Out IMPS payouts.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddTruck(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#24211f] px-3.5 py-2 text-xs font-extrabold text-[#f4d06f] hover:bg-stone-800"
          >
            <Plus className="h-4 w-4" /> + Add Truck
          </button>
        </div>

        <div className="space-y-3">
          {vehicles.map((v) => {
            const defaultDriver = drivers.find((d) => d.assigned_vehicle_id === v.id);
            const history = vehicleHistory.filter((trip) => trip.vehicleId === v.id);
            return (
              <div
                key={v.id}
                className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Truck className="h-4 w-4 text-[#e85d3f]" />
                    <span className="font-mono text-sm font-extrabold">{v.vehicle_number}</span>
                    <span className="rounded bg-stone-100 px-2 py-0.5 font-semibold">
                      {v.vehicle_type}
                    </span>
                  </div>
                  {v.tds_declaration_signed ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 font-bold text-emerald-800">
                      <CheckCircle2 className="h-3 w-3" /> 0% TDS Active
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 font-bold text-rose-800">
                      <ShieldAlert className="h-3 w-3" /> Sec 393(4) Pending
                    </span>
                  )}
                </div>
                <div className="mt-2 text-stone-600">
                  Owner: {v.owner_name} | PAN: <span className="font-mono">{v.owner_pan}</span>
                  {defaultDriver && (
                    <>
                      {' '}
                      | Driver: <strong>{defaultDriver.driver_name}</strong>
                    </>
                  )}
                </div>
                <div className="mt-1 font-mono text-[11px] text-stone-500">
                  Bank: {v.bank_account_no} ({v.bank_ifsc}) | PUC: {v.puc_expiry || 'On File'} | Insurance:{' '}
                  {v.insurance_expiry || 'On File'} | Fitness: {v.fitness_expiry || 'On File'}
                </div>
                {expiringVehicleDocs.filter((d) => d.id === v.id).length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {expiringVehicleDocs
                      .filter((d) => d.id === v.id)
                      .map((doc) => (
                        <span
                          key={`${doc.id}-${doc.docType}`}
                          className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-bold ${
                            doc.expired
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {doc.docType} {doc.expired ? 'EXPIRED' : `due in ${doc.daysRemaining}d`}
                        </span>
                      ))}
                  </div>
                )}
                <details className="mt-3 border-t border-stone-100 pt-2">
                  <summary className="cursor-pointer font-bold text-stone-700">
                    Vehicle trip / driver history ({history.length})
                  </summary>
                  {history.length ? (
                    <ul className="mt-2 space-y-2">
                      {history.slice(0, 8).map((trip) => (
                        <li key={trip.lrNumber} className="rounded-lg bg-stone-50 p-2">
                          <div className="flex flex-wrap justify-between gap-1">
                            <span className="font-mono font-bold">{trip.lrNumber}</span>
                            <span>{new Date(trip.tripDate).toLocaleDateString()} · {trip.status}</span>
                          </div>
                          <div className="mt-1 text-stone-600">
                            {trip.driverName} · {trip.origin} → {trip.destination}
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-stone-500">No trip history for this vehicle.</p>
                  )}
                </details>
              </div>
            );
          })}
        </div>
      </div>

      {/* Add Driver Modal */}
      {showAddDriver && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-md">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <h3 className="text-base font-extrabold text-[#24211f]">
                Add Verified Driver (Sarathi HMV KYC)
              </h3>
              <button
                type="button"
                onClick={() => setShowAddDriver(false)}
                className="text-xs font-bold text-stone-500"
              >
                CLOSE
              </button>
            </div>
            <form onSubmit={handleAddDriver} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-semibold">Driver Full Name</label>
                <input
                  required
                  value={driverName}
                  onChange={(e) => setDriverName(e.target.value)}
                  placeholder="e.g. Rajesh Yadav"
                  className="w-full rounded-xl border border-stone-300 p-2.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">
                  Driver Live Mobile (WhatsApp POD Link)
                </label>
                <input
                  required
                  value={driverPhone}
                  onChange={(e) => setDriverPhone(e.target.value)}
                  placeholder="+919958112233"
                  className="w-full rounded-xl border border-stone-300 p-2.5 font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block font-semibold">Sarathi DL No.</label>
                  <input
                    required
                    value={driverDl}
                    onChange={(e) => setDriverDl(e.target.value.toUpperCase())}
                    placeholder="HR5520190045123"
                    className="w-full rounded-xl border border-stone-300 p-2.5 font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Aadhaar Last 4</label>
                  <input
                    maxLength={4}
                    value={aadhaar4}
                    onChange={(e) => setAadhaar4(e.target.value.replace(/\D/g, ''))}
                    placeholder="4821"
                    className="w-full rounded-xl border border-stone-300 p-2.5 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-semibold">Assign Default Truck</label>
                <select
                  value={assignedVehId}
                  onChange={(e) => setAssignedVehId(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 p-2.5 font-mono"
                >
                  <option value="">Any Truck</option>
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.vehicle_number} ({v.vehicle_type})
                    </option>
                  ))}
                </select>
              </div>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={sarathiOk}
                  onChange={(e) => setSarathiOk(e.target.checked)}
                  className="accent-[#e85d3f]"
                />
                HMV / TRANS Endorsement Verified on Sarathi Parivahan
              </label>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-[#e85d3f] py-3 text-xs font-extrabold text-white"
              >
                {busy ? 'Saving Driver...' : 'Save Verified Driver'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Add Truck Modal */}
      {showAddTruck && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-md">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <h3 className="text-base font-extrabold text-[#24211f]">
                Add Verified Container Truck
              </h3>
              <button
                type="button"
                onClick={() => setShowAddTruck(false)}
                className="text-xs font-bold text-stone-500"
              >
                CLOSE
              </button>
            </div>
            <form onSubmit={handleAddTruck} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-semibold">Vehicle Registration No.</label>
                <input
                  required
                  value={vehNo}
                  onChange={(e) => setVehNo(e.target.value.toUpperCase())}
                  placeholder="HR55CK9044"
                  className="w-full rounded-xl border border-stone-300 p-2.5 font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Container Category</label>
                <select
                  value={vehType}
                  onChange={(e) => setVehType(e.target.value as VehicleType)}
                  className="w-full rounded-xl border border-stone-300 p-2.5"
                >
                  <option value="14ft Closed">14ft Closed</option>
                  <option value="17ft Closed">17ft Closed</option>
                  <option value="20ft Closed">20ft Closed</option>
                  <option value="32ft SXL">32ft SXL</option>
                  <option value="32ft MXL">32ft MXL</option>
                </select>
              </div>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={rcOk}
                  onChange={(e) => setRcOk(e.target.checked)}
                  className="accent-[#e85d3f]"
                />
                mParivahan RC ACTIVE &amp; BS-VI NCR Compliant
              </label>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-[#24211f] py-3 text-xs font-extrabold text-[#f4d06f]"
              >
                {busy ? 'Adding Truck...' : 'Add Truck to Verified Fleet'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

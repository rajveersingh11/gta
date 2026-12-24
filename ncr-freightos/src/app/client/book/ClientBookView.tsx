'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2, ShieldCheck } from 'lucide-react';
import { Client, ClientLocation, FirmSettings, VehicleType } from '@/types/freight';
import { FLEET_MATRIX, NCR_BENCHMARK_LANES } from '@/lib/constants/rateCard';
import { formatINR } from '@/lib/utils/compliance';
import { ClientCreditGateResult } from '@/lib/utils/operations';
import { useToast } from '@/components/ui/ToastProvider';

function ContainerSilhouette({
  lengthFt,
  active,
}: {
  lengthFt: number;
  active: boolean;
}) {
  const widthPct =
    lengthFt === 14 ? 54 : lengthFt === 17 ? 64 : lengthFt === 20 ? 74 : 96;
  return (
    <svg viewBox="0 0 120 42" className="h-9 w-full">
      <rect
        x="4"
        y="6"
        width={widthPct}
        height="24"
        rx="3"
        fill={active ? '#e85d3f' : '#24211f'}
      />
      <path
        d={`M${4 + widthPct} 12 h12 l6 8 v10 h-18 z`}
        fill={active ? '#f4d06f' : '#57534e'}
      />
      <circle cx="20" cy="33" r="5" fill={active ? '#f4d06f' : '#44403c'} />
      <circle
        cx={widthPct + 10}
        cy="33"
        r="5"
        fill={active ? '#e85d3f' : '#44403c'}
      />
    </svg>
  );
}

export function ClientBookView({
  client,
  firm,
  creditGate,
}: {
  client: Client;
  firm: FirmSettings;
  creditGate: ClientCreditGateResult;
}) {
  const router = useRouter();
  const { pushToast } = useToast();
  const [vehicleType, setVehicleType] = useState<VehicleType>('20ft Closed');
  const [laneId, setLaneId] = useState(NCR_BENCHMARK_LANES[0].id);
  const [originHub, setOriginHub] = useState(
    client.industrial_hub || 'Noida Sec-63, UP'
  );
  const [locations, setLocations] = useState<ClientLocation[]>([]);
  const [selectedLocationId, setSelectedLocationId] = useState('');
  const [locationName, setLocationName] = useState('');
  const [locationAddress, setLocationAddress] = useState('');
  const [locationCity, setLocationCity] = useState('');
  const [locationContact, setLocationContact] = useState('');
  const [locationPhone, setLocationPhone] = useState('');
  const [showLocationEditor, setShowLocationEditor] = useState(false);
  const [savingLocation, setSavingLocation] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [consigneeName, setConsigneeName] = useState('');
  const [goodsDesc, setGoodsDesc] = useState('Corrugated Boxes - Finished Goods');
  const [weightKg, setWeightKg] = useState('5500');
  const [partyInv, setPartyInv] = useState('');
  const [busy, setBusy] = useState(false);
  const [doneLr, setDoneLr] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/client/locations', { cache: 'no-store' })
      .then(async (response) => {
        const result = (await response.json()) as { locations?: ClientLocation[]; error?: string };
        if (!response.ok) throw new Error(result.error || 'Unable to load saved pickup locations.');
        if (active) {
          const loaded = result.locations || [];
          setLocations(loaded);
          const defaultLoc = loaded.find((loc) => loc.is_default);
          if (defaultLoc) {
            setSelectedLocationId(defaultLoc.id);
            setOriginHub(`${defaultLoc.name}, ${defaultLoc.address}, ${defaultLoc.city}`);
          }
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setLocationError(error instanceof Error ? error.message : 'Unable to load saved pickup locations.');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const lane =
    NCR_BENCHMARK_LANES.find((l) => l.id === laneId) || NCR_BENCHMARK_LANES[0];
  const estimatedQuote = lane.rates[vehicleType].quote;
  const adv80 = Math.round(estimatedQuote * 0.8);
  const bal20 = estimatedQuote - adv80;
  const projectedWithQuote = creditGate.outstandingInr + estimatedQuote;
  const limitExceededForQuote =
    creditGate.creditLimitInr !== null && projectedWithQuote > creditGate.creditLimitInr;
  const bookingBlocked = !creditGate.allowed || limitExceededForQuote;

  async function handleBook(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch('/api/trips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: client.id,
          shipper_location_id: selectedLocationId || undefined,
          driver_name: 'To Be Assigned',
          driver_phone: firm.ops_phone,
          origin_hub: originHub,
          destination_hub: lane.destination,
          consignee_name: consigneeName || undefined,
          goods_description: `${vehicleType} — ${goodsDesc}`,
          charged_weight_kg: Number(weightKg || 0),
          party_invoice_no: partyInv || undefined,
          client_freight: estimatedQuote,
          truck_hire: lane.rates[vehicleType].hire,
        }),
      });
      const json = (await res.json()) as {
        bundle?: { trip: { lr_number: string } };
        error?: string;
      };
      if (!res.ok || !json.bundle) throw new Error(json.error || 'Booking failed');
      setDoneLr(json.bundle.trip.lr_number);
      pushToast(`Booking created: ${json.bundle.trip.lr_number}`, 'success');
      router.refresh();
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Failed to submit booking',
        'error'
      );
    } finally {
      setBusy(false);
    }
  }

  async function saveLocation() {
    setSavingLocation(true);
    setLocationError('');
    try {
      const res = await fetch('/api/client/locations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: locationName,
          address: locationAddress,
          city: locationCity,
          contactName: locationContact || undefined,
          contactPhone: locationPhone || undefined,
        }),
      });
      const json = (await res.json()) as { location?: ClientLocation; error?: string };
      if (!res.ok || !json.location) throw new Error(json.error || 'Unable to save location.');
      setLocations((current) => [...current, json.location!]);
      setSelectedLocationId(json.location.id);
      setOriginHub(`${json.location.name}, ${json.location.address}, ${json.location.city}`);
      setShowLocationEditor(false);
      setLocationName('');
      setLocationAddress('');
      setLocationCity('');
      setLocationContact('');
      setLocationPhone('');
      pushToast('Pickup location saved.', 'success');
    } catch (error) {
      setLocationError(error instanceof Error ? error.message : 'Unable to save location.');
    } finally {
      setSavingLocation(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#24211f]">
          Book Closed-Body Container (2–4 Hr NCR Spot Placement)
        </h1>
        <p className="text-xs text-stone-600">
          Backup Spot Vendor SLA • mParivahan &amp; Sarathi KYC • Numbered Bolt Seal • 5% GST
          RCM (0% TDS u/s 393(4))
        </p>
      </div>

      {bookingBlocked && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-rose-300 bg-rose-50 p-4 text-xs font-semibold text-rose-900"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
          <div className="space-y-1">
            <div className="font-extrabold">New Self-Bookings Temporarily Blocked</div>
            <ul className="list-disc pl-4 font-normal">
              {creditGate.reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
              {creditGate.allowed && limitExceededForQuote && (
                <li>
                  Projected exposure {formatINR(projectedWithQuote)} exceeds credit limit{' '}
                  {formatINR(creditGate.creditLimitInr!)}.
                </li>
              )}
            </ul>
            <p className="text-[11px] text-rose-800">
              Clear overdue invoices or contact Dispatch Desk ({firm.ops_phone}) to release hold.
            </p>
          </div>
        </div>
      )}

      {!bookingBlocked && creditGate.warnings.length > 0 && (
        <div className="flex items-start gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs font-semibold text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <span>{creditGate.warnings.join(' ')}</span>
        </div>
      )}

      {doneLr && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-xs font-bold text-emerald-900">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" />
            Spot Load Request submitted! Reference LR:{' '}
            <span className="font-mono">{doneLr}</span>
          </span>
          <Link
            href="/client/shipments"
            className="rounded-lg bg-emerald-700 px-3 py-1.5 text-white"
          >
            Track in Live Shipments →
          </Link>
        </div>
      )}

      {/* Visual Container Selector */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {FLEET_MATRIX.map((spec) => {
          const active = vehicleType === spec.type;
          const ft = parseInt(spec.type, 10) || 20;
          return (
            <button
              key={spec.type}
              type="button"
              onClick={() => setVehicleType(spec.type)}
              className={`rounded-2xl border p-4 text-left transition ${
                active
                  ? 'border-[#e85d3f] bg-[#24211f] text-white shadow-md'
                  : 'border-stone-200 bg-white hover:border-[#e85d3f]'
              }`}
            >
              <ContainerSilhouette lengthFt={ft} active={active} />
              <div className="mt-2 flex items-center justify-between">
                <span className="text-sm font-extrabold">{spec.type}</span>
                <span
                  className={`font-mono text-[10px] font-bold ${
                    active ? 'text-[#f4d06f]' : 'text-stone-500'
                  }`}
                >
                  {spec.payload}
                </span>
              </div>
              <div
                className={`mt-0.5 font-mono text-[11px] ${
                  active ? 'text-stone-300' : 'text-stone-500'
                }`}
              >
                {spec.dimensions}
              </div>
              <div
                className={`mt-1.5 text-[11px] ${
                  active ? 'text-stone-300' : 'text-stone-600'
                }`}
              >
                {spec.examples}
              </div>
            </button>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <form
          onSubmit={handleBook}
          className="lg:col-span-2 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm space-y-4 text-xs"
        >
          <h2 className="text-sm font-bold text-[#24211f]">Dispatch Particulars</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold">Saved pickup location</label>
              <select
                value={selectedLocationId}
                onChange={(e) => {
                  const selected = locations.find((location) => location.id === e.target.value);
                  setSelectedLocationId(selected?.id || '');
                  if (selected) setOriginHub(`${selected.name}, ${selected.address}, ${selected.city}`);
                }}
                className="w-full rounded-lg border border-stone-300 p-2.5"
              >
                <option value="">Use or enter a one-time pickup address</option>
                {locations.map((location) => (
                  <option key={location.id} value={location.id}>
                    {location.name} — {location.city}{location.is_default ? ' (Default)' : ''}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setShowLocationEditor((open) => !open)}
                className="mt-1 inline-flex min-h-[32px] items-center text-[11px] font-bold text-[#a83b27] underline"
              >
                {showLocationEditor ? 'Cancel adding location' : 'Add saved pickup location'}
              </button>
              {showLocationEditor && (
                <div className="mt-2 space-y-2 rounded-lg border border-stone-200 bg-stone-50 p-3">
                  <input aria-label="Location name" required minLength={2} maxLength={100} placeholder="Location name" value={locationName} onChange={(e) => setLocationName(e.target.value)} className="w-full rounded border p-2" />
                  <input aria-label="Pickup address" required minLength={5} maxLength={500} placeholder="Street address" value={locationAddress} onChange={(e) => setLocationAddress(e.target.value)} className="w-full rounded border p-2" />
                  <input aria-label="Pickup city" required minLength={2} maxLength={100} placeholder="City" value={locationCity} onChange={(e) => setLocationCity(e.target.value)} className="w-full rounded border p-2" />
                  <div className="grid grid-cols-2 gap-2">
                    <input aria-label="Pickup contact" maxLength={100} placeholder="Contact name (optional)" value={locationContact} onChange={(e) => setLocationContact(e.target.value)} className="w-full rounded border p-2" />
                    <input aria-label="Pickup contact phone" maxLength={20} placeholder="Contact phone (optional)" value={locationPhone} onChange={(e) => setLocationPhone(e.target.value)} className="w-full rounded border p-2" />
                  </div>
                  {locationError && <p role="alert" className="text-[11px] text-red-700">{locationError}</p>}
                  <button type="button" disabled={savingLocation || !locationName || !locationAddress || !locationCity} onClick={() => void saveLocation()} className="rounded bg-[#24211f] px-3 py-2 text-[11px] font-bold text-white disabled:opacity-50">
                    {savingLocation ? 'Saving…' : 'Save pickup location'}
                  </button>
                </div>
              )}
              {locationError && !showLocationEditor && <p role="alert" className="mt-1 text-[11px] text-red-700">{locationError}</p>}
            </div>
            <div>
              <label className="mb-1 block font-semibold">Pick-up Plant (NCR)</label>
              <input
                required
                value={originHub}
                onChange={(e) => {
                  setOriginHub(e.target.value);
                  setSelectedLocationId('');
                }}
                className="w-full rounded-lg border border-stone-300 p-2.5"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Destination Corridor</label>
              <select
                value={laneId}
                onChange={(e) => setLaneId(e.target.value)}
                className="w-full rounded-lg border border-stone-300 p-2.5"
              >
                {NCR_BENCHMARK_LANES.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.destination} (~{l.approxKm} km)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold">Consignee / Buyer Name</label>
              <input
                value={consigneeName}
                onChange={(e) => setConsigneeName(e.target.value)}
                placeholder="Buyer Legal Name"
                className="w-full rounded-lg border border-stone-300 p-2.5"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Party Invoice No.</label>
              <input
                value={partyInv}
                onChange={(e) => setPartyInv(e.target.value)}
                placeholder="INV-2026-..."
                className="w-full rounded-lg border border-stone-300 p-2.5"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Cargo Description</label>
              <input
                required
                value={goodsDesc}
                onChange={(e) => setGoodsDesc(e.target.value)}
                className="w-full rounded-lg border border-stone-300 p-2.5"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Estimated Weight (Kg)</label>
              <input
                type="number"
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
                className="w-full rounded-lg border border-stone-300 p-2.5 font-mono"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={busy || bookingBlocked}
            className="w-full rounded-xl bg-[#e85d3f] py-3 text-sm font-bold text-white shadow-sm hover:bg-[#d14c30] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy
              ? 'Submitting Request...'
              : bookingBlocked
                ? 'Booking Blocked — Clear Credit Hold / Overdue'
                : `Confirm Spot Container Request (${formatINR(estimatedQuote)})`}
          </button>
        </form>

        {/* Sticky Live 80/20 & 5% RCM Card */}
        <div className="lg:sticky lg:top-6 h-fit rounded-2xl border border-stone-800 bg-[#24211f] p-6 text-white shadow-sm">
          <div className="text-xs font-bold uppercase text-[#f4d06f]">
            Live Spot Estimate &amp; Tax Summary
          </div>
          <div className="mt-2 font-mono text-3xl font-extrabold">
            {formatINR(estimatedQuote)}
          </div>
          <p className="mt-1 text-xs text-stone-400">
            All-inclusive FTL freight ({vehicleType}) • Toll &amp; Green Tax included
          </p>

          <div className="mt-5 space-y-2.5 border-t border-stone-700 pt-4 text-xs">
            <div className="flex justify-between">
              <span className="text-stone-400">GST on GTA Bill:</span>
              <span className="font-mono font-bold text-emerald-400">
                ₹0 (5% RCM by Client)
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-stone-400">TDS Deduction:</span>
              <span className="font-mono font-bold text-emerald-400">
                0% (Sec 393(4))
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-stone-400">80% Advance on Gate-Out:</span>
              <span className="font-mono font-bold">{formatINR(adv80)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-stone-400">20% Balance on POD:</span>
              <span className="font-mono font-bold">{formatINR(bal20)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-stone-400">Virtual Account (NEFT/IMPS):</span>
              <span className="font-mono text-[#f4d06f]">
                {client.virtual_account_no || firm.bank_account_no}
              </span>
            </div>
          </div>

          <div className="mt-5 flex items-start gap-2 rounded-xl bg-stone-900 p-3 text-[11px] text-stone-300">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#f4d06f]" />
            <span>
              Includes mParivahan RC check, Sarathi HMV DL check, Pin-Hole roof leak test,
              numbered steel Bolt Seal, and 3-stage geotagged loading photos.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

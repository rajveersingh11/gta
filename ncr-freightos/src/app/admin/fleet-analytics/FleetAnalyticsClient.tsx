'use client';

import { FormEvent, useEffect, useState } from 'react';
import { RefreshCw, Wrench } from 'lucide-react';

interface VehicleMetric {
  vehicleId: string;
  vehicleNumber: string;
  tripCount: number;
  tripsMissingDeparture: number;
  activeHours: number;
  downtimeHours: number;
  availableHours: number;
  utilizationPercent: number;
}

interface VehicleOption {
  id: string;
  vehicle_number: string;
}

interface TripOption {
  id: string;
  lrNumber: string;
}

interface CostRecord {
  id: string;
  trip_id: string;
  trip_number: string;
  category: string;
  amount: number;
  description: string;
  evidence_ref: string | null;
  status?: 'PENDING' | 'APPROVED' | 'REJECTED' | 'VOID';
  review_note?: string | null;
  created_at: string;
}

interface DowntimeRecord {
  id: string;
  vehicle_id: string;
  vehicleNumber: string;
  starts_at: string;
  ends_at: string | null;
  reason: string;
}

interface ExpiringVehicleDoc {
  id: string;
  vehicle_number: string;
  docType: 'PUC' | 'INSURANCE' | 'FITNESS';
  expiryDate: string;
  daysRemaining: number;
  expired: boolean;
}

interface AnalyticsPayload {
  truncationWarning?: boolean;
  costByCategory?: Record<string, number>;
  vehicles: VehicleMetric[];
  expiringVehicleDocs?: ExpiringVehicleDoc[];
  vehicleOptions: VehicleOption[];
  tripOptions: TripOption[];
  costs: CostRecord[];
  downtime: DowntimeRecord[];
}

function getCostEvidencePath(reference: string | null): string | null {
  if (!reference) return null;
  const prefix = 'sandbox:trip-cost-evidence:';
  const path = reference.startsWith(prefix)
    ? reference.slice(prefix.length)
    : reference.startsWith('trip-cost-evidence:')
      ? reference.slice('trip-cost-evidence:'.length)
      : '';
  return /^trips\/[0-9a-f-]{36}\/cost-evidence\/[a-zA-Z0-9_-]+\.(pdf|jpg|png|webp)$/i.test(path)
    ? path
    : null;
}

export function FleetAnalyticsClient() {
  const [days, setDays] = useState(30);
  const [payload, setPayload] = useState<AnalyticsPayload>({
    vehicles: [],
    vehicleOptions: [],
    tripOptions: [],
    costs: [],
    downtime: [],
  });
  const [tripId, setTripId] = useState('');
  const [category, setCategory] = useState('FUEL');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [vehicleId, setVehicleId] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function loadAnalytics(range = days) {
    setLoading(true);
    setError('');
    try {
      const response = await fetch(`/api/admin/fleet-analytics?days=${range}`, { cache: 'no-store' });
      const result = (await response.json()) as AnalyticsPayload & { error?: string };
      if (!response.ok) throw new Error(result.error || 'Unable to load fleet analytics.');
      setPayload(result);
      setTripId((current) => current || result.tripOptions[0]?.id || '');
      setVehicleId((current) => current || result.vehicleOptions[0]?.id || '');
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load fleet analytics.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    fetch('/api/admin/fleet-analytics?days=30', { cache: 'no-store' })
      .then(async (response) => {
        const result = (await response.json()) as AnalyticsPayload & { error?: string };
        if (!response.ok) throw new Error(result.error || 'Unable to load fleet analytics.');
        if (active) {
          setPayload(result);
          setTripId(result.tripOptions[0]?.id || '');
          setVehicleId(result.vehicleOptions[0]?.id || '');
        }
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Unable to load fleet analytics.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function submitForm(
    event: FormEvent<HTMLFormElement>,
    body: Record<string, unknown>,
    file?: File | null
  ) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      let response: Response;
      if (file) {
        const formData = new FormData();
        Object.entries(body).forEach(([key, value]) => {
          if (value !== undefined) formData.set(key, String(value));
        });
        formData.set('evidence', file);
        response = await fetch('/api/admin/fleet-analytics', {
          method: 'POST',
          body: formData,
        });
      } else {
        response = await fetch('/api/admin/fleet-analytics', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        });
      }
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || 'Unable to save record.');
      setNotice('Record saved.');
      setEvidenceFile(null);
      await loadAnalytics();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to save record.');
    } finally {
      setBusy(false);
    }
  }

  async function closeDowntime(id: string) {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/admin/fleet-analytics', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'closeDowntime', id }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || 'Unable to close downtime.');
      await loadAnalytics();
    } catch (closeError) {
      setError(closeError instanceof Error ? closeError.message : 'Unable to close downtime.');
    } finally {
      setBusy(false);
    }
  }

  async function reviewCost(
    id: string,
    action: 'approveCost' | 'rejectCost' | 'voidCost'
  ) {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/admin/fleet-analytics', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, id }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || 'Unable to update cost status.');
      await loadAnalytics();
    } catch (reviewError) {
      setError(reviewError instanceof Error ? reviewError.message : 'Unable to update cost status.');
    } finally {
      setBusy(false);
    }
  }

  const costTotal = payload.costs
    .filter((item) => item.status !== 'REJECTED' && item.status !== 'VOID')
    .reduce((sum, item) => sum + Number(item.amount), 0);

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="font-mono text-xs font-bold uppercase text-[#e85d3f]">Fleet Operations</div>
          <h1 className="mt-1 text-2xl font-extrabold text-[#24211f]">Utilization &amp; Trip Costs</h1>
          <p className="mt-1 max-w-3xl text-sm text-stone-600">
            Utilization is recorded active trip hours divided by the available reporting window, beginning
            when each vehicle was added and excluding logged downtime. Trips without a departure timestamp
            are excluded and flagged; costs do not automatically change invoices or payout ledgers.
          </p>
        </div>
        <div className="flex gap-2">
          <select
            value={days}
            onChange={(event) => {
              const next = Number(event.target.value);
              setDays(next);
              void loadAnalytics(next);
            }}
            className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-semibold"
          >
            <option value={7}>7 days</option>
            <option value={30}>30 days</option>
            <option value={90}>90 days</option>
          </select>
          <button
            type="button"
            onClick={() => void loadAnalytics()}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-bold disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </header>

      {(payload.expiringVehicleDocs?.length || 0) > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
          <div className="font-bold">
            Vehicle Compliance Expiries ({payload.expiringVehicleDocs!.length} document(s) due within 7 days or expired)
          </div>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {payload.expiringVehicleDocs!.slice(0, 8).map((doc, idx) => (
              <span
                key={`${doc.id}-${doc.docType}-${idx}`}
                className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-bold ${
                  doc.expired
                    ? 'bg-rose-100 text-rose-800'
                    : 'bg-amber-200/70 text-amber-900'
                }`}
              >
                {doc.vehicle_number} · {doc.docType}{' '}
                {doc.expired ? 'EXPIRED' : `${doc.daysRemaining}d left`}
              </span>
            ))}
          </div>
        </div>
      )}

      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
      {payload.truncationWarning && (
        <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
          One or more datasets reached the query cap. Narrow the reporting window for complete totals.
        </p>
      )}

      <p className="font-mono text-[10px] font-semibold uppercase text-stone-500 md:hidden">
        Swipe table horizontally to see all vehicle metrics ↔
      </p>
      <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
        <table className="w-full min-w-[800px] text-left text-xs">
          <thead className="bg-stone-50 text-[10px] uppercase text-stone-500">
            <tr>
              <th className="p-3">Vehicle</th>
              <th className="p-3">Trips</th>
              <th className="p-3">Active hours</th>
              <th className="p-3">Downtime</th>
              <th className="p-3">Available hours</th>
              <th className="p-3">Utilization</th>
              <th className="p-3">Missing departure</th>
            </tr>
          </thead>
          <tbody>
            {payload.vehicles.map((vehicle) => (
              <tr key={vehicle.vehicleId} className="border-t border-stone-100">
                <td className="p-3 font-mono font-bold">{vehicle.vehicleNumber}</td>
                <td className="p-3">{vehicle.tripCount}</td>
                <td className="p-3">{vehicle.activeHours}h</td>
                <td className="p-3">{vehicle.downtimeHours}h</td>
                <td className="p-3">{vehicle.availableHours}h</td>
                <td className="p-3 font-bold">{vehicle.utilizationPercent}%</td>
                <td className="p-3">{vehicle.tripsMissingDeparture}</td>
              </tr>
            ))}
            {!loading && payload.vehicles.length === 0 && (
              <tr><td colSpan={7} className="p-6 text-center text-stone-500">No vehicles found.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <form
          onSubmit={(event) => void submitForm(event, {
            action: 'cost',
            tripId,
            category,
            amount: Number(amount),
            description,
          }, evidenceFile)}
          className="space-y-3 rounded-xl border border-stone-200 bg-white p-4"
        >
          <h2 className="font-bold">Record trip cost</h2>
          <label className="block text-xs font-semibold">
            Trip
            <select required value={tripId} onChange={(event) => setTripId(event.target.value)} className="mt-1 w-full rounded border p-2">
              <option value="">Select trip</option>
              {payload.tripOptions.map((trip) => <option key={trip.id} value={trip.id}>{trip.lrNumber}</option>)}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs font-semibold">
              Category
              <select value={category} onChange={(event) => setCategory(event.target.value)} className="mt-1 w-full rounded border p-2">
                {['FUEL', 'TOLL', 'DETENTION', 'MAINTENANCE', 'OTHER'].map((value) => <option key={value}>{value}</option>)}
              </select>
            </label>
            <label className="text-xs font-semibold">
              Amount (INR)
              <input required type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} className="mt-1 w-full rounded border p-2" />
            </label>
          </div>
          <label className="block text-xs font-semibold">
            Description
            <input required minLength={3} maxLength={500} value={description} onChange={(event) => setDescription(event.target.value)} className="mt-1 w-full rounded border p-2" />
          </label>
          <label className="block text-xs font-semibold">
            Receipt or cost evidence (optional, PDF/JPEG/PNG/WebP, max 5 MB)
            <input
              type="file"
              accept="application/pdf,image/jpeg,image/png,image/webp"
              onChange={(event) => setEvidenceFile(event.target.files?.[0] || null)}
              className="mt-1 w-full rounded border p-2"
            />
          </label>
          <button disabled={busy || !tripId} className="rounded-lg bg-[#24211f] px-3 py-2 text-xs font-bold text-white disabled:opacity-50">
            {busy ? 'Saving…' : 'Save cost record'}
          </button>
        </form>

        <form
          onSubmit={(event) => void submitForm(event, {
            action: 'downtime',
            vehicleId,
            startsAt: startsAt ? new Date(startsAt).toISOString() : '',
            endsAt: endsAt ? new Date(endsAt).toISOString() : undefined,
            reason,
          })}
          className="space-y-3 rounded-xl border border-stone-200 bg-white p-4"
        >
          <h2 className="font-bold">Record vehicle downtime</h2>
          <label className="block text-xs font-semibold">
            Vehicle
            <select required value={vehicleId} onChange={(event) => setVehicleId(event.target.value)} className="mt-1 w-full rounded border p-2">
              <option value="">Select vehicle</option>
              {payload.vehicleOptions.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.vehicle_number}</option>)}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs font-semibold">
              Start
              <input required type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} className="mt-1 w-full rounded border p-2" />
            </label>
            <label className="text-xs font-semibold">
              End (leave open if ongoing)
              <input type="datetime-local" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} className="mt-1 w-full rounded border p-2" />
            </label>
          </div>
          <label className="block text-xs font-semibold">
            Reason
            <input required minLength={3} maxLength={300} value={reason} onChange={(event) => setReason(event.target.value)} className="mt-1 w-full rounded border p-2" />
          </label>
          <button disabled={busy || !vehicleId} className="rounded-lg bg-[#24211f] px-3 py-2 text-xs font-bold text-white disabled:opacity-50">
            <Wrench className="mr-1 inline h-3.5 w-3.5" /> {busy ? 'Saving…' : 'Save downtime'}
          </button>
        </form>
      </div>

      <section className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-bold text-[#24211f]">Trip costs · {days} days</h2>
          <p className="text-sm font-bold">Active/Approved total: ₹{costTotal.toLocaleString('en-IN')}</p>
        </div>
        {payload.costByCategory && Object.keys(payload.costByCategory).length > 0 && (
          <div className="flex flex-wrap gap-2 text-xs">
            {Object.entries(payload.costByCategory).map(([cat, total]) => (
              <span key={cat} className="rounded-lg border border-stone-200 bg-white px-2.5 py-1 font-mono font-semibold">
                {cat}: ₹{Number(total).toLocaleString('en-IN')}
              </span>
            ))}
          </div>
        )}
        <p className="font-mono text-[10px] font-semibold uppercase text-stone-500 md:hidden">
        Swipe table horizontally to see all vehicle metrics ↔
      </p>
      <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead className="bg-stone-50 text-[10px] uppercase text-stone-500">
              <tr><th className="p-3">Date</th><th className="p-3">Trip</th><th className="p-3">Category</th><th className="p-3">Description</th><th className="p-3">Amount</th><th className="p-3">Status</th><th className="p-3">Evidence</th><th className="p-3">Actions</th></tr>
            </thead>
            <tbody>
              {payload.costs.map((cost) => {
                const evidencePath = getCostEvidencePath(cost.evidence_ref);
                const status = cost.status || 'PENDING';
                return (
                  <tr key={cost.id} className="border-t border-stone-100">
                    <td className="p-3">{new Date(cost.created_at).toLocaleDateString()}</td>
                    <td className="p-3 font-mono">{cost.trip_number}</td>
                    <td className="p-3">{cost.category}</td>
                    <td className="p-3">{cost.description}</td>
                    <td className="p-3">₹{Number(cost.amount).toLocaleString('en-IN')}</td>
                    <td className="p-3 font-mono font-bold">{status}</td>
                    <td className="p-3">
                      {evidencePath ? (
                        <a
                          href={`/api/storage/file?bucket=trip-cost-evidence&path=${encodeURIComponent(evidencePath)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="font-semibold text-[#a83b27] underline"
                        >
                          View evidence
                        </a>
                      ) : '—'}
                    </td>
                    <td className="p-3">
                      <div className="flex flex-wrap gap-1.5">
                        {status === 'PENDING' && (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void reviewCost(cost.id, 'approveCost')}
                              className="rounded bg-emerald-700 px-2 py-1 text-[10px] font-bold text-white disabled:opacity-50"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void reviewCost(cost.id, 'rejectCost')}
                              className="rounded border border-stone-300 px-2 py-1 text-[10px] font-bold disabled:opacity-50"
                            >
                              Reject
                            </button>
                          </>
                        )}
                        {(status === 'PENDING' || status === 'APPROVED') && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void reviewCost(cost.id, 'voidCost')}
                            className="rounded border border-rose-300 px-2 py-1 text-[10px] font-bold text-rose-700 disabled:opacity-50"
                          >
                            Void
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!loading && payload.costs.length === 0 && (
                <tr><td colSpan={8} className="p-6 text-center text-stone-500">No cost records for this period.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="font-bold text-[#24211f]">Downtime entries</h2>
        <div className="space-y-2">
          {payload.downtime.map((item) => (
            <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-stone-200 bg-white p-3 text-xs">
              <span><strong>{item.vehicleNumber}</strong> · {item.reason} · {new Date(item.starts_at).toLocaleString()} – {item.ends_at ? new Date(item.ends_at).toLocaleString() : 'Ongoing'}</span>
              {!item.ends_at && (
                <button type="button" disabled={busy} onClick={() => void closeDowntime(item.id)} className="rounded border border-stone-300 px-2 py-1 font-semibold disabled:opacity-50">Close downtime</button>
              )}
            </div>
          ))}
          {!loading && payload.downtime.length === 0 && <p className="text-xs text-stone-500">No downtime records.</p>}
        </div>
      </section>
    </section>
  );
}

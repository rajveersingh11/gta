'use client';

import React, { FormEvent, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, CalendarClock, Pause, Play, Plus, Repeat, XCircle } from 'lucide-react';
import {
  Client,
  ClientLocation,
  RecurringBookingFrequency,
  RecurringBookingStatus,
  VehicleType,
} from '@/types/freight';
import { FLEET_MATRIX, NCR_BENCHMARK_LANES } from '@/lib/constants/rateCard';
import { formatINR } from '@/lib/utils/compliance';
import { ClientCreditGateResult } from '@/lib/utils/operations';
import { useToast } from '@/components/ui/ToastProvider';

export interface ClientRecurringTemplateView {
  id: string;
  client_id: string;
  shipper_location_id: string | null;
  title: string;
  vehicle_type: VehicleType;
  origin_hub: string;
  destination_hub: string;
  consignee_name: string | null;
  goods_description: string | null;
  charged_weight_kg: number | null;
  client_freight: number;
  frequency: RecurringBookingFrequency;
  day_of_week: number | null;
  day_of_month: number | null;
  next_run_date: string;
  last_run_date: string | null;
  status: RecurringBookingStatus;
  created_at: string;
  updated_at: string;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function RecurringBookingsClient({
  client,
  locations,
  initialTemplates,
  defaultRunDate,
  creditGate,
}: {
  client: Client;
  locations: ClientLocation[];
  initialTemplates: ClientRecurringTemplateView[];
  defaultRunDate: string;
  creditGate: ClientCreditGateResult;
}) {
  const { pushToast } = useToast();
  const defaultLoc = locations.find((l) => l.is_default) || null;
  const [templates, setTemplates] = useState<ClientRecurringTemplateView[]>(initialTemplates);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [title, setTitle] = useState('');
  const [shipperLocationId, setShipperLocationId] = useState(defaultLoc?.id || '');
  const [laneId, setLaneId] = useState(NCR_BENCHMARK_LANES[0].id);
  const [vehicleType, setVehicleType] = useState<VehicleType>('20ft Closed');
  const [originHub, setOriginHub] = useState(
    defaultLoc
      ? `${defaultLoc.name}, ${defaultLoc.address}, ${defaultLoc.city}`
      : client.industrial_hub || 'Noida Sec-63, UP'
  );
  const [destinationHub, setDestinationHub] = useState(NCR_BENCHMARK_LANES[0].destination);
  const [consigneeName, setConsigneeName] = useState('');
  const [goodsDescription, setGoodsDescription] = useState('Finished Goods — Scheduled Dispatch');
  const [chargedWeightKg, setChargedWeightKg] = useState('5500');
  const [clientFreight, setClientFreight] = useState(
    String(NCR_BENCHMARK_LANES[0].rates['20ft Closed'].quote)
  );
  const [frequency, setFrequency] = useState<RecurringBookingFrequency>('WEEKLY');
  const [dayOfWeek, setDayOfWeek] = useState(1);
  const [dayOfMonth, setDayOfMonth] = useState(1);
  const [nextRunDate, setNextRunDate] = useState(defaultRunDate);

  function resetForm() {
    setEditingId(null);
    setTitle('');
    setShipperLocationId(defaultLoc?.id || '');
    setLaneId(NCR_BENCHMARK_LANES[0].id);
    setVehicleType('20ft Closed');
    setOriginHub(
      defaultLoc
        ? `${defaultLoc.name}, ${defaultLoc.address}, ${defaultLoc.city}`
        : client.industrial_hub || 'Noida Sec-63, UP'
    );
    setDestinationHub(NCR_BENCHMARK_LANES[0].destination);
    setConsigneeName('');
    setGoodsDescription('Finished Goods — Scheduled Dispatch');
    setChargedWeightKg('5500');
    setClientFreight(String(NCR_BENCHMARK_LANES[0].rates['20ft Closed'].quote));
    setFrequency('WEEKLY');
    setDayOfWeek(1);
    setDayOfMonth(1);
    setNextRunDate(defaultRunDate);
  }

  function startEdit(t: ClientRecurringTemplateView) {
    setEditingId(t.id);
    setTitle(t.title);
    setShipperLocationId(t.shipper_location_id || '');
    setVehicleType(t.vehicle_type);
    setOriginHub(t.origin_hub);
    setDestinationHub(t.destination_hub);
    const matchingLane = NCR_BENCHMARK_LANES.find(
      (l) => l.destination.toLowerCase() === t.destination_hub.toLowerCase()
    );
    setLaneId(matchingLane?.id || '');
    setConsigneeName(t.consignee_name || '');
    setGoodsDescription(t.goods_description || '');
    setChargedWeightKg(t.charged_weight_kg ? String(t.charged_weight_kg) : '');
    setClientFreight(String(t.client_freight));
    setFrequency(t.frequency);
    setDayOfWeek(t.day_of_week ?? 1);
    setDayOfMonth(t.day_of_month ?? 1);
    setNextRunDate(t.next_run_date);
  }

  function applyLaneRate(nextLaneId: string, nextVehicle: VehicleType) {
    const lane = NCR_BENCHMARK_LANES.find((l) => l.id === nextLaneId);
    if (lane) {
      setDestinationHub(lane.destination);
      setClientFreight(String(lane.rates[nextVehicle].quote));
    }
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = {
        ...(editingId ? { templateId: editingId } : {}),
        title,
        shipperLocationId: shipperLocationId || null,
        laneId: laneId || undefined,
        vehicleType,
        originHub,
        destinationHub,
        consigneeName: consigneeName || null,
        goodsDescription: goodsDescription || null,
        chargedWeightKg: chargedWeightKg ? Number(chargedWeightKg) : null,
        clientFreight: Number(clientFreight),
        frequency,
        dayOfWeek: frequency === 'WEEKLY' || frequency === 'BIWEEKLY' ? dayOfWeek : null,
        dayOfMonth: frequency === 'MONTHLY' ? dayOfMonth : null,
        nextRunDate,
      };
      const res = await fetch('/api/client/recurring-bookings', {
        method: editingId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        template?: ClientRecurringTemplateView;
        error?: string;
      };
      if (!res.ok || !json.template) {
        throw new Error(json.error || 'Unable to save schedule.');
      }
      if (editingId) {
        setTemplates((prev) =>
          prev.map((item) => (item.id === editingId ? json.template! : item))
        );
        pushToast('Recurring schedule updated.', 'success');
      } else {
        setTemplates((prev) => [json.template!, ...prev]);
        pushToast('Recurring schedule created.', 'success');
      }
      resetForm();
    } catch (error) {
      pushToast(error instanceof Error ? error.message : 'Save failed', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStatusChange(
    templateId: string,
    status: RecurringBookingStatus
  ) {
    setBusyId(templateId);
    try {
      const res = await fetch('/api/client/recurring-bookings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ templateId, status }),
      });
      const json = (await res.json()) as {
        template?: ClientRecurringTemplateView;
        error?: string;
      };
      if (!res.ok || !json.template) {
        throw new Error(json.error || 'Unable to update status.');
      }
      setTemplates((prev) =>
        prev.map((item) => (item.id === templateId ? json.template! : item))
      );
      pushToast(`Schedule marked ${status}.`, 'success');
    } catch (error) {
      pushToast(error instanceof Error ? error.message : 'Update failed', 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function handleRunNow(templateId: string) {
    setBusyId(templateId);
    try {
      const res = await fetch('/api/client/recurring-bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'run_now',
          templateId,
          runDate: defaultRunDate,
        }),
      });
      const json = (await res.json()) as {
        template?: ClientRecurringTemplateView;
        trip?: { lr_number: string };
        error?: string;
      };
      if (!res.ok || !json.template || !json.trip) {
        throw new Error(json.error || 'Could not create trip from template.');
      }
      setTemplates((prev) =>
        prev.map((item) => (item.id === templateId ? json.template! : item))
      );
      pushToast(`Trip created: ${json.trip.lr_number}`, 'success');
    } catch (error) {
      pushToast(error instanceof Error ? error.message : 'Run failed', 'error');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold text-[#24211f]">
            <Repeat className="h-6 w-6 text-[#e85d3f]" />
            Recurring Loads
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            Save repeatable lane schedules and trigger a booking in one click. Same-day duplicate runs are automatically blocked.
          </p>
        </div>
        <Link
          href="/client/book"
          className="rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-bold text-[#24211f] hover:border-[#e85d3f]"
        >
          One-off Booking
        </Link>
      </header>

      {!creditGate.allowed && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-rose-300 bg-rose-50 p-4 text-xs font-semibold text-rose-900"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
          <div className="space-y-1">
            <div className="font-extrabold">Recurring Trip Dispatch Paused by Credit Gate</div>
            <div>{creditGate.reasons.join(' ')}</div>
          </div>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="grid gap-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm md:grid-cols-2"
      >
        <div className="flex items-center justify-between md:col-span-2">
          <h2 className="text-sm font-extrabold text-[#24211f]">
            {editingId ? 'Edit Recurring Schedule' : 'New Recurring Schedule'}
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs font-semibold text-stone-500 hover:text-[#24211f]"
            >
              Cancel edit
            </button>
          )}
        </div>

        <label className="space-y-1 text-xs font-semibold text-stone-700">
          Schedule Title
          <input
            type="text"
            required
            minLength={2}
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Weekly Noida -> Bhiwadi 20ft"
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-normal"
          />
        </label>

        <label className="space-y-1 text-xs font-semibold text-stone-700">
          Saved Pickup Location
          <select
            value={shipperLocationId}
            onChange={(e) => {
              const id = e.target.value;
              setShipperLocationId(id);
              const found = locations.find((l) => l.id === id);
              if (found) {
                setOriginHub(`${found.name}, ${found.address}, ${found.city}`);
              }
            }}
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-normal"
          >
            <option value="">Custom origin hub</option>
            {locations.map((loc) => (
              <option key={loc.id} value={loc.id}>
                {loc.name} ({loc.city}){loc.is_default ? ' — Default' : ''}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1 text-xs font-semibold text-stone-700">
          Benchmark Lane
          <select
            value={laneId}
            onChange={(e) => {
              setLaneId(e.target.value);
              applyLaneRate(e.target.value, vehicleType);
            }}
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-normal"
          >
            <option value="">Custom destination</option>
            {NCR_BENCHMARK_LANES.map((lane) => (
              <option key={lane.id} value={lane.id}>
                NCR → {lane.destination} ({lane.approxKm} km)
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1 text-xs font-semibold text-stone-700">
          Vehicle Type
          <select
            value={vehicleType}
            onChange={(e) => {
              const next = e.target.value as VehicleType;
              setVehicleType(next);
              applyLaneRate(laneId, next);
            }}
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-normal"
          >
            {FLEET_MATRIX.map((v) => (
              <option key={v.type} value={v.type}>
                {v.type} ({v.payload})
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1 text-xs font-semibold text-stone-700">
          Origin Hub
          <input
            type="text"
            required
            value={originHub}
            onChange={(e) => setOriginHub(e.target.value)}
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-normal"
          />
        </label>

        <label className="space-y-1 text-xs font-semibold text-stone-700">
          Destination Hub
          <input
            type="text"
            required
            value={destinationHub}
            onChange={(e) => setDestinationHub(e.target.value)}
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-normal"
          />
        </label>

        <label className="space-y-1 text-xs font-semibold text-stone-700">
          Consignee Name
          <input
            type="text"
            value={consigneeName}
            onChange={(e) => setConsigneeName(e.target.value)}
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-normal"
          />
        </label>

        <label className="space-y-1 text-xs font-semibold text-stone-700">
          Goods Description
          <input
            type="text"
            value={goodsDescription}
            onChange={(e) => setGoodsDescription(e.target.value)}
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-normal"
          />
        </label>

        <label className="space-y-1 text-xs font-semibold text-stone-700">
          Charged Weight (kg)
          <input
            type="number"
            min={0}
            step="10"
            value={chargedWeightKg}
            onChange={(e) => setChargedWeightKg(e.target.value)}
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-normal"
          />
        </label>

        <label className="space-y-1 text-xs font-semibold text-stone-700">
          Estimated Freight (INR)
          <input
            type="number"
            required
            min={1}
            value={clientFreight}
            onChange={(e) => setClientFreight(e.target.value)}
            className="w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm font-normal"
          />
        </label>

        <label className="space-y-1 text-xs font-semibold text-stone-700">
          Frequency
          <select
            value={frequency}
            onChange={(e) => setFrequency(e.target.value as RecurringBookingFrequency)}
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-normal"
          >
            <option value="DAILY">Daily</option>
            <option value="WEEKLY">Weekly</option>
            <option value="BIWEEKLY">Bi-weekly</option>
            <option value="MONTHLY">Monthly</option>
          </select>
        </label>

        {(frequency === 'WEEKLY' || frequency === 'BIWEEKLY') && (
          <label className="space-y-1 text-xs font-semibold text-stone-700">
            Preferred Day
            <select
              value={dayOfWeek}
              onChange={(e) => setDayOfWeek(Number(e.target.value))}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-normal"
            >
              {WEEKDAYS.map((day, idx) => (
                <option key={day} value={idx}>
                  {day}
                </option>
              ))}
            </select>
          </label>
        )}

        {frequency === 'MONTHLY' && (
          <label className="space-y-1 text-xs font-semibold text-stone-700">
            Day of Month (1-28)
            <input
              type="number"
              min={1}
              max={28}
              value={dayOfMonth}
              onChange={(e) => setDayOfMonth(Number(e.target.value))}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-normal"
            />
          </label>
        )}

        <label className="space-y-1 text-xs font-semibold text-stone-700">
          Next Run Date
          <input
            type="date"
            required
            value={nextRunDate}
            onChange={(e) => setNextRunDate(e.target.value)}
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-normal"
          />
        </label>

        <div className="flex items-end md:col-span-2">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-xl bg-[#e85d3f] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#d14f33] disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            {submitting
              ? 'Saving...'
              : editingId
                ? 'Update Schedule'
                : 'Save Recurring Schedule'}
          </button>
        </div>
      </form>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-[#24211f]">Saved Schedules ({templates.length})</h2>
          <span className="font-mono text-[11px] text-stone-500">
            Duplicate runs on the same date return 409
          </span>
        </div>

        {templates.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center text-sm text-stone-500">
            No recurring load schedules saved yet. Create one above to enable one-click repeat dispatches.
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {templates.map((t) => {
              const isBusy = busyId === t.id;
              return (
                <article
                  key={t.id}
                  className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-extrabold text-[#24211f]">{t.title}</h3>
                      <p className="mt-0.5 text-xs text-stone-600">
                        {t.origin_hub} → {t.destination_hub}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                        t.status === 'ACTIVE'
                          ? 'bg-emerald-100 text-emerald-800'
                          : t.status === 'PAUSED'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-stone-200 text-stone-700'
                      }`}
                    >
                      {t.status}
                    </span>
                  </div>

                  <dl className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-[#f6f4f1] p-3 text-xs">
                    <div>
                      <dt className="text-stone-500">Vehicle</dt>
                      <dd className="font-semibold text-[#24211f]">{t.vehicle_type}</dd>
                    </div>
                    <div>
                      <dt className="text-stone-500">Est. Freight</dt>
                      <dd className="font-mono font-bold text-[#24211f]">
                        {formatINR(t.client_freight)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-stone-500">Frequency</dt>
                      <dd className="font-semibold text-[#24211f]">
                        {t.frequency}
                        {t.frequency === 'WEEKLY' || t.frequency === 'BIWEEKLY'
                          ? ` (${WEEKDAYS[t.day_of_week ?? 1]})`
                          : t.frequency === 'MONTHLY'
                            ? ` (Day ${t.day_of_month ?? 1})`
                            : ''}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-stone-500">Next / Last Run</dt>
                      <dd className="font-mono text-[11px] text-[#24211f]">
                        {t.next_run_date} / {t.last_run_date || 'Never'}
                      </dd>
                    </div>
                  </dl>

                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={isBusy || t.status !== 'ACTIVE' || !creditGate.allowed}
                      onClick={() => handleRunNow(t.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#24211f] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#3a3532] disabled:opacity-40"
                    >
                      <CalendarClock className="h-3.5 w-3.5 text-[#f4d06f]" />
                      Create Trip Now
                    </button>
                    {t.status !== 'CANCELLED' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => startEdit(t)}
                        className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                      >
                        Edit
                      </button>
                    )}
                    {t.status === 'ACTIVE' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStatusChange(t.id, 'PAUSED')}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-300 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-50"
                      >
                        <Pause className="h-3.5 w-3.5" />
                        Pause
                      </button>
                    )}
                    {t.status === 'PAUSED' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStatusChange(t.id, 'ACTIVE')}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
                      >
                        <Play className="h-3.5 w-3.5" />
                        Resume
                      </button>
                    )}
                    {t.status !== 'CANCELLED' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStatusChange(t.id, 'CANCELLED')}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Cancel
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

'use client';

import React, { FormEvent, useCallback, useEffect, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';

interface AuditEvent {
  id: string;
  actor_id: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  request_id: string;
  details: Record<string, unknown>;
  created_at: string;
}

export function AuditLogClient() {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [action, setAction] = useState('');
  const [entityType, setEntityType] = useState('');
  const [entityId, setEntityId] = useState('');
  const [since, setSince] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadEvents = useCallback(async (event?: FormEvent) => {
    event?.preventDefault();
    setLoading(true);
    setError('');

    try {
      const params = new URLSearchParams({ limit: '100' });
      if (action.trim()) params.set('action', action.trim());
      if (entityType.trim()) params.set('entityType', entityType.trim());
      if (entityId.trim()) params.set('entityId', entityId.trim());
      if (since) params.set('since', new Date(since).toISOString());
      const response = await fetch(`/api/admin/audit?${params.toString()}`, {
        cache: 'no-store',
      });
      const payload = (await response.json()) as {
        events?: AuditEvent[];
        error?: string;
      };
      if (!response.ok || !payload.events) {
        throw new Error(payload.error || 'Unable to load audit history.');
      }
      setEvents(payload.events);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : 'Unable to load audit history.'
      );
    } finally {
      setLoading(false);
    }
  }, [action, entityId, entityType, since]);

  useEffect(() => {
    let active = true;
    fetch('/api/admin/audit?limit=100', { cache: 'no-store' })
      .then(async (response) => {
        const payload = (await response.json()) as {
          events?: AuditEvent[];
          error?: string;
        };
        if (!response.ok || !payload.events) {
          throw new Error(payload.error || 'Unable to load audit history.');
        }
        if (active) setEvents(payload.events);
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : 'Unable to load audit history.'
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="font-mono text-xs font-bold uppercase text-[#e85d3f]">
            Operations Governance
          </div>
          <h1 className="mt-1 text-2xl font-extrabold text-[#24211f]">
            Audit History
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            Search recorded trip, payment, fleet, and claim changes.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadEvents()}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-bold text-stone-700 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </header>

      <form
        onSubmit={(event) => void loadEvents(event)}
        className="grid gap-3 rounded-xl border border-stone-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5"
      >
        <label className="text-xs font-semibold text-stone-700">
          Action
          <input
            value={action}
            onChange={(event) => setAction(event.target.value)}
            placeholder="e.g. TRIP_PAYMENT_RECORDED"
            className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-normal"
          />
        </label>
        <label className="text-xs font-semibold text-stone-700">
          Entity type
          <input
            value={entityType}
            onChange={(event) => setEntityType(event.target.value)}
            placeholder="trip, vehicle, claim"
            className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-normal"
          />
        </label>
        <label className="text-xs font-semibold text-stone-700">
          Entity ID
          <input
            value={entityId}
            onChange={(event) => setEntityId(event.target.value)}
            placeholder="Trip, client, or claim ID"
            className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-normal"
          />
        </label>
        <label className="text-xs font-semibold text-stone-700">
          Since
          <input
            type="datetime-local"
            value={since}
            onChange={(event) => setSince(event.target.value)}
            className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-normal"
          />
        </label>
        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 self-end rounded-lg bg-[#24211f] px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
        >
          <Search className="h-3.5 w-3.5" />
          Search
        </button>
      </form>

      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
        <table className="w-full min-w-[850px] text-left text-xs">
          <thead className="border-b border-stone-200 bg-stone-50 text-[11px] uppercase text-stone-500">
            <tr>
              <th className="px-4 py-3">Time</th>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">Entity</th>
              <th className="px-4 py-3">Actor</th>
              <th className="px-4 py-3">Details</th>
              <th className="px-4 py-3">Request</th>
            </tr>
          </thead>
          <tbody>
            {!loading && events.length === 0 && !error && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-stone-500">
                  No audit events match these filters.
                </td>
              </tr>
            )}
            {events.map((item) => (
              <tr key={item.id} className="border-b border-stone-100 align-top last:border-0">
                <td className="whitespace-nowrap px-4 py-3 text-stone-600">
                  {new Date(item.created_at).toLocaleString()}
                </td>
                <td className="px-4 py-3 font-bold text-[#24211f]">{item.action}</td>
                <td className="px-4 py-3">
                  <div className="font-semibold">{item.entity_type}</div>
                  <div className="mt-0.5 break-all font-mono text-[10px] text-stone-500">
                    {item.entity_id || '-'}
                  </div>
                </td>
                <td className="px-4 py-3">
                  <div>{item.actor_role}</div>
                  <div className="mt-0.5 font-mono text-[10px] text-stone-500">
                    {item.actor_id}
                  </div>
                </td>
                <td className="max-w-sm whitespace-pre-wrap break-words px-4 py-3 font-mono text-[10px] text-stone-600">
                  {JSON.stringify(item.details)}
                </td>
                <td className="max-w-32 break-all px-4 py-3 font-mono text-[10px] text-stone-500">
                  {item.request_id}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {loading && (
          <div className="p-8 text-center text-sm text-stone-500">
            Loading audit events...
          </div>
        )}
      </div>
    </section>
  );
}

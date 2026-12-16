'use client';

import React, { FormEvent, useCallback, useEffect, useState } from 'react';
import { Download, RefreshCw, Search } from 'lucide-react';

interface AuditEvent {
  id: string;
  actor_id: string;
  actor_role: string;
  tenant_id_hash?: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  request_id: string;
  details: Record<string, unknown>;
  created_at: string;
}

const PAGE_SIZE = 50;

export function AuditLogClient() {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [action, setAction] = useState('');
  const [entityType, setEntityType] = useState('');
  const [entityId, setEntityId] = useState('');
  const [actorId, setActorId] = useState('');
  const [actorRole, setActorRole] = useState('');
  const [requestId, setRequestId] = useState('');
  const [since, setSince] = useState('');
  const [until, setUntil] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const buildParams = useCallback(
    (nextOffset: number, format?: 'csv' | 'json') => {
      const params = new URLSearchParams({
        limit: String(format ? 1000 : PAGE_SIZE),
        offset: String(format ? 0 : nextOffset),
      });
      if (action.trim()) params.set('action', action.trim());
      if (entityType.trim()) params.set('entityType', entityType.trim());
      if (entityId.trim()) params.set('entityId', entityId.trim());
      if (actorId.trim()) params.set('actorId', actorId.trim());
      if (actorRole) params.set('actorRole', actorRole);
      if (requestId.trim()) params.set('requestId', requestId.trim());
      if (since) params.set('since', new Date(since).toISOString());
      if (until) params.set('until', new Date(until).toISOString());
      if (format) params.set('format', format);
      return params;
    },
    [action, actorId, actorRole, entityId, entityType, requestId, since, until]
  );

  const loadEvents = useCallback(
    async (event?: FormEvent, nextOffset = 0) => {
      event?.preventDefault();
      setLoading(true);
      setError('');
      try {
        const response = await fetch(`/api/admin/audit?${buildParams(nextOffset).toString()}`, {
          cache: 'no-store',
        });
        const payload = (await response.json()) as {
          events?: AuditEvent[];
          total?: number;
          error?: string;
        };
        if (!response.ok || !payload.events) {
          throw new Error(payload.error || 'Unable to load audit history.');
        }
        setEvents(payload.events);
        setTotal(payload.total ?? payload.events.length);
        setOffset(nextOffset);
      } catch (loadError) {
        setError(
          loadError instanceof Error ? loadError.message : 'Unable to load audit history.'
        );
      } finally {
        setLoading(false);
      }
    },
    [buildParams]
  );

  useEffect(() => {
    let active = true;
    fetch(`/api/admin/audit?limit=${PAGE_SIZE}&offset=0`, { cache: 'no-store' })
      .then(async (response) => {
        const payload = (await response.json()) as {
          events?: AuditEvent[];
          total?: number;
          error?: string;
        };
        if (!response.ok || !payload.events) {
          throw new Error(payload.error || 'Unable to load audit history.');
        }
        if (active) {
          setEvents(payload.events);
          setTotal(payload.total ?? payload.events.length);
        }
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
            Search, paginate, and export append-only trip, payment, fleet, access, and claim events.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={`/api/admin/audit?${buildParams(0, 'csv').toString()}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-bold text-stone-700"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </a>
          <a
            href={`/api/admin/audit?${buildParams(0, 'json').toString()}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-bold text-stone-700"
          >
            <Download className="h-3.5 w-3.5" /> Export JSON
          </a>
          <button
            type="button"
            onClick={() => void loadEvents(undefined, offset)}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-bold text-stone-700 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </header>

      <form
        onSubmit={(event) => void loadEvents(event, 0)}
        className="grid gap-3 rounded-xl border border-stone-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4"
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
            placeholder="trip, vehicle, portal_user"
            className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-normal"
          />
        </label>
        <label className="text-xs font-semibold text-stone-700">
          Entity ID
          <input
            value={entityId}
            onChange={(event) => setEntityId(event.target.value)}
            placeholder="Trip, client, or user ID"
            className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-normal"
          />
        </label>
        <label className="text-xs font-semibold text-stone-700">
          Request ID
          <input
            value={requestId}
            onChange={(event) => setRequestId(event.target.value)}
            placeholder="x-request-id correlation"
            className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-mono font-normal"
          />
        </label>
        <label className="text-xs font-semibold text-stone-700">
          Actor role
          <select
            value={actorRole}
            onChange={(event) => setActorRole(event.target.value)}
            className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 font-normal"
          >
            <option value="">All roles</option>
            <option value="admin">admin</option>
            <option value="client">client</option>
            <option value="partner">partner</option>
            <option value="driver">driver</option>
          </select>
        </label>
        <label className="text-xs font-semibold text-stone-700">
          Actor ID
          <input
            value={actorId}
            onChange={(event) => setActorId(event.target.value)}
            placeholder="User ID"
            className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-mono font-normal"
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
        <label className="text-xs font-semibold text-stone-700">
          Until
          <input
            type="datetime-local"
            value={until}
            onChange={(event) => setUntil(event.target.value)}
            className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-normal"
          />
        </label>
        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 self-end rounded-lg bg-[#24211f] px-4 py-2 text-xs font-bold text-white disabled:opacity-50 sm:col-span-2 lg:col-span-1"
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

      {total > PAGE_SIZE && (
        <div className="flex items-center justify-between text-xs text-stone-600">
          <span>
            Showing {offset + 1}–{Math.min(offset + PAGE_SIZE, total)} of {total}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={offset === 0 || loading}
              onClick={() => void loadEvents(undefined, Math.max(0, offset - PAGE_SIZE))}
              className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-semibold disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={offset + PAGE_SIZE >= total || loading}
              onClick={() => void loadEvents(undefined, offset + PAGE_SIZE)}
              className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-semibold disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

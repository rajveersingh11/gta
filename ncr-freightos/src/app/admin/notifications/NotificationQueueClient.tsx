'use client';

import { Fragment, useCallback, useEffect, useState } from 'react';
import { RefreshCw, RotateCcw } from 'lucide-react';

interface NotificationRow {
  id: string;
  trip_id: string;
  channel: string;
  event_type: string;
  status: string;
  attempts: number;
  provider_message_id?: string | null;
  provider_status_code?: number | null;
  last_attempt_at: string | null;
  next_attempt_at: string;
  last_error: string | null;
  created_at: string;
}

interface NotificationAttempt {
  id: string;
  attempt_no: number;
  http_status: number | null;
  provider_message_id: string | null;
  response_snippet: string | null;
  error_message: string | null;
  attempted_at: string;
}

interface Metrics {
  PENDING: number;
  PROCESSING: number;
  SENT: number;
  FAILED: number;
}

export function NotificationQueueClient() {
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [metrics, setMetrics] = useState<Metrics>({ PENDING: 0, PROCESSING: 0, SENT: 0, FAILED: 0 });
  const [statusFilter, setStatusFilter] = useState('');
  const [eventFilter, setEventFilter] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [attemptsById, setAttemptsById] = useState<Record<string, NotificationAttempt[]>>({});
  const [offset, setOffset] = useState(0);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [dispatchBusy, setDispatchBusy] = useState(false);
  const [dispatchNotice, setDispatchNotice] = useState('');
  const [providerStatus, setProviderStatus] = useState<{
    webhookConfigured: boolean;
    cronSecretConfigured: boolean;
  } | null>(null);
  const [error, setError] = useState('');
  const pageSize = 50;

  const loadNotifications = useCallback(
    async (nextOffset = offset, nextStatus = statusFilter, nextEvent = eventFilter) => {
      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams({
          limit: String(pageSize),
          offset: String(nextOffset),
        });
        if (nextStatus) params.set('status', nextStatus);
        if (nextEvent) params.set('eventType', nextEvent);
        const response = await fetch(`/api/admin/notifications?${params.toString()}`, {
          cache: 'no-store',
        });
        const payload = (await response.json()) as {
          notifications?: NotificationRow[];
          metrics?: Metrics;
          providerStatus?: { webhookConfigured: boolean; cronSecretConfigured: boolean };
          total?: number;
          error?: string;
        };
        if (!response.ok || !payload.notifications) {
          throw new Error(payload.error || 'Unable to load notification queue.');
        }
        setNotifications(payload.notifications);
        if (payload.metrics) setMetrics(payload.metrics);
        if (payload.providerStatus) setProviderStatus(payload.providerStatus);
        setTotal(payload.total || 0);
        setSelectedIds([]);
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : 'Unable to load notification queue.');
      } finally {
        setLoading(false);
      }
    },
    [eventFilter, offset, statusFilter]
  );

  useEffect(() => {
    let active = true;
    fetch(`/api/admin/notifications?limit=${pageSize}&offset=0`, { cache: 'no-store' })
      .then(async (response) => {
        const payload = (await response.json()) as {
          notifications?: NotificationRow[];
          metrics?: Metrics;
          total?: number;
          error?: string;
        };
        if (!response.ok || !payload.notifications) {
          throw new Error(payload.error || 'Unable to load notification queue.');
        }
        if (active) {
          setNotifications(payload.notifications);
          if (payload.metrics) setMetrics(payload.metrics);
          setTotal(payload.total || 0);
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : 'Unable to load notification queue.'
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

  async function retryIds(ids: string[], key: string) {
    if (!ids.length) return;
    setBusyId(key);
    setError('');
    try {
      const response = await fetch('/api/admin/notifications', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(ids.length === 1 ? { id: ids[0] } : { ids }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error || 'Unable to retry notifications.');
      await loadNotifications();
    } catch (retryError) {
      setError(retryError instanceof Error ? retryError.message : 'Unable to retry notifications.');
    } finally {
      setBusyId(null);
    }
  }

  async function loadAttempts(id: string) {
    if (attemptsById[id]) {
      setAttemptsById((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      return;
    }
    try {
      const response = await fetch(`/api/admin/notifications?attemptsFor=${encodeURIComponent(id)}`, {
        cache: 'no-store',
      });
      const payload = (await response.json()) as { attempts?: NotificationAttempt[]; error?: string };
      if (!response.ok) throw new Error(payload.error || 'Unable to load attempts.');
      setAttemptsById((prev) => ({ ...prev, [id]: payload.attempts || [] }));
    } catch (attemptError) {
      setError(attemptError instanceof Error ? attemptError.message : 'Unable to load attempt history.');
    }
  }

  async function handleDispatchNow() {
    setDispatchBusy(true);
    setError('');
    setDispatchNotice('');
    try {
      const response = await fetch('/api/admin/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'dispatchNow' }),
      });
      const payload = (await response.json()) as {
        scan?: { expiringPucCount: number; expiringEwayBillCount: number; queuedEwayAlerts: number };
        dispatch?: { claimed: number; sent: number; retried: number; failed: number } | null;
        webhookConfigured?: boolean;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error || 'Unable to run dispatch & expiry scan.');
      }
      const scanText = payload.scan
        ? `Scan: ${payload.scan.expiringPucCount} PUC, ${payload.scan.expiringEwayBillCount} EWB expiring (${payload.scan.queuedEwayAlerts} queued).`
        : '';
      const dispatchText = payload.dispatch
        ? ` Dispatched ${payload.dispatch.claimed} (${payload.dispatch.sent} sent, ${payload.dispatch.retried} retried, ${payload.dispatch.failed} failed).`
        : payload.webhookConfigured === false
          ? ' Webhook not configured — alerts queued only.'
          : '';
      setDispatchNotice(`${scanText}${dispatchText}`.trim());
      await loadNotifications();
    } catch (dispatchError) {
      setError(
        dispatchError instanceof Error ? dispatchError.message : 'Unable to run dispatch.'
      );
    } finally {
      setDispatchBusy(false);
    }
  }

  const failedSelected = selectedIds.filter((id) =>
    notifications.some((n) => n.id === id && n.status === 'FAILED')
  );

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="font-mono text-xs font-bold uppercase text-[#e85d3f]">Operations</div>
          <h1 className="mt-1 text-2xl font-extrabold text-[#24211f]">Notification Queue</h1>
          <p className="mt-1 text-sm text-stone-600">
            Delivery metrics, attempt history, filtering, and single/bulk failed-message replay.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {providerStatus && (
            <span
              className={`rounded-lg border px-2.5 py-1.5 font-mono text-[11px] font-bold ${
                providerStatus.webhookConfigured
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-amber-200 bg-amber-50 text-amber-800'
              }`}
            >
              {providerStatus.webhookConfigured
                ? 'Webhook Ready'
                : 'Webhook Unconfigured (Queue Only)'}
            </span>
          )}
          <button
            type="button"
            onClick={() => void handleDispatchNow()}
            disabled={dispatchBusy || loading}
            className="inline-flex items-center gap-2 rounded-lg bg-[#e85d3f] px-3 py-2 text-xs font-bold text-white hover:bg-[#d14c30] disabled:opacity-50"
          >
            <RotateCcw className={`h-3.5 w-3.5 ${dispatchBusy ? 'animate-spin' : ''}`} />
            {dispatchBusy ? 'Scanning...' : 'Run Dispatch & Expiry Scan'}
          </button>
          <button
            type="button"
            onClick={() => void loadNotifications()}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-bold text-stone-700 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </header>

      {dispatchNotice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900">
          {dispatchNotice}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {(
          [
            ['PENDING', metrics.PENDING, 'text-amber-700'],
            ['PROCESSING', metrics.PROCESSING, 'text-sky-700'],
            ['SENT', metrics.SENT, 'text-emerald-700'],
            ['FAILED', metrics.FAILED, 'text-rose-700'],
          ] as const
        ).map(([label, value, color]) => (
          <div key={label} className="rounded-xl border border-stone-200 bg-white p-3.5">
            <div className="font-mono text-[10px] font-bold uppercase text-stone-500">{label}</div>
            <div className={`mt-1 font-mono text-xl font-extrabold ${color}`}>{value}</div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-stone-200 bg-white p-3.5 text-xs">
        <label className="font-semibold text-stone-700">
          Status
          <select
            value={statusFilter}
            onChange={(e) => {
              setOffset(0);
              setStatusFilter(e.target.value);
              void loadNotifications(0, e.target.value, eventFilter);
            }}
            className="mt-1 block rounded-lg border border-stone-300 bg-white px-2.5 py-1.5"
          >
            <option value="">All</option>
            <option value="PENDING">PENDING</option>
            <option value="PROCESSING">PROCESSING</option>
            <option value="SENT">SENT</option>
            <option value="FAILED">FAILED</option>
          </select>
        </label>
        <label className="font-semibold text-stone-700">
          Event
          <select
            value={eventFilter}
            onChange={(e) => {
              setOffset(0);
              setEventFilter(e.target.value);
              void loadNotifications(0, statusFilter, e.target.value);
            }}
            className="mt-1 block rounded-lg border border-stone-300 bg-white px-2.5 py-1.5"
          >
            <option value="">All events</option>
            <option value="ETA_UPDATE">ETA_UPDATE</option>
            <option value="POD_REMINDER">POD_REMINDER</option>
            <option value="TRIP_EXCEPTION">TRIP_EXCEPTION</option>
            <option value="DRIVER_ASSIGNED">DRIVER_ASSIGNED</option>
            <option value="TRIP_CANCELLATION">TRIP_CANCELLATION</option>
            <option value="CLIENT_CHANGE">CLIENT_CHANGE</option>
            <option value="HALTING_CLAIM">HALTING_CLAIM</option>
          </select>
        </label>
        <button
          type="button"
          disabled={failedSelected.length === 0 || busyId !== null}
          onClick={() => void retryIds(failedSelected, 'bulk')}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#24211f] px-3 py-2 font-bold text-white disabled:opacity-40"
        >
          <RotateCcw className="h-3 w-3" />
          Retry Selected ({failedSelected.length})
        </button>
      </div>

      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}

      <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
        <table className="w-full min-w-[840px] text-left text-xs">
          <thead className="bg-stone-50 text-[10px] uppercase text-stone-500">
            <tr>
              <th className="p-3">Pick</th>
              <th className="p-3">Trip</th>
              <th className="p-3">Event / Channel</th>
              <th className="p-3">Status / Receipt</th>
              <th className="p-3">Attempts</th>
              <th className="p-3">Last error</th>
              <th className="p-3">Action</th>
            </tr>
          </thead>
          <tbody>
            {notifications.map((notification) => {
              const attempts = attemptsById[notification.id];
              const isFailed = notification.status === 'FAILED';
              const checked = selectedIds.includes(notification.id);
              return (
                <Fragment key={notification.id}>
                  <tr className="border-t border-stone-100 align-top">
                    <td className="p-3">
                      <input
                        type="checkbox"
                        disabled={!isFailed}
                        checked={checked}
                        onChange={(e) =>
                          setSelectedIds((prev) =>
                            e.target.checked
                              ? [...prev, notification.id]
                              : prev.filter((item) => item !== notification.id)
                          )
                        }
                      />
                    </td>
                    <td className="p-3 font-mono">{notification.trip_id}</td>
                    <td className="p-3">{notification.event_type} · {notification.channel}</td>
                    <td className="p-3">
                      <div className="font-semibold">{notification.status}</div>
                      {notification.provider_message_id && (
                        <div className="font-mono text-[10px] text-stone-500">
                          ID: {notification.provider_message_id}
                        </div>
                      )}
                    </td>
                    <td className="p-3">
                      <div>{notification.attempts} / 5</div>
                      <button
                        type="button"
                        onClick={() => void loadAttempts(notification.id)}
                        className="mt-1 text-[10px] font-bold text-[#e85d3f] underline"
                      >
                        {attempts ? 'Hide history' : 'History'}
                      </button>
                    </td>
                    <td className="max-w-sm p-3 text-red-700">{notification.last_error || '—'}</td>
                    <td className="p-3">
                      {isFailed && (
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => void retryIds([notification.id], notification.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-stone-300 px-2 py-1 font-semibold disabled:opacity-50"
                        >
                          <RotateCcw className="h-3 w-3" />
                          {busyId === notification.id ? 'Requeuing…' : 'Retry'}
                        </button>
                      )}
                    </td>
                  </tr>
                  {attempts && (
                    <tr key={`${notification.id}-attempts`} className="bg-stone-50">
                      <td colSpan={7} className="px-6 py-3 text-[11px] text-stone-700">
                        {attempts.length === 0 ? (
                          <span>No attempt history rows recorded yet.</span>
                        ) : (
                          <ul className="space-y-1 font-mono">
                            {attempts.map((a) => (
                              <li key={a.id}>
                                #{a.attempt_no} · HTTP {a.http_status ?? 'ERR'} ·{' '}
                                {new Date(a.attempted_at).toLocaleString()}{' '}
                                {a.provider_message_id ? `· id=${a.provider_message_id}` : ''}{' '}
                                {a.error_message ? `· ${a.error_message}` : ''}
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            {!loading && notifications.length === 0 && (
              <tr>
                <td colSpan={7} className="p-6 text-center text-stone-500">
                  No notification records found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {total > pageSize && (
        <div className="flex items-center justify-between text-xs text-stone-600">
          <span>
            Showing {offset + 1}–{Math.min(offset + pageSize, total)} of {total}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={offset === 0 || loading}
              onClick={() => {
                const next = Math.max(0, offset - pageSize);
                setOffset(next);
                void loadNotifications(next);
              }}
              className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-semibold disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={offset + pageSize >= total || loading}
              onClick={() => {
                const next = offset + pageSize;
                setOffset(next);
                void loadNotifications(next);
              }}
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

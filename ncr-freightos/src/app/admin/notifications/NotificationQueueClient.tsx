'use client';

import { useEffect, useState } from 'react';
import { RefreshCw, RotateCcw } from 'lucide-react';

interface NotificationRow {
  id: string;
  trip_id: string;
  channel: string;
  event_type: string;
  status: string;
  attempts: number;
  last_attempt_at: string | null;
  next_attempt_at: string;
  last_error: string | null;
  created_at: string;
}

export function NotificationQueueClient() {
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');

  async function loadNotifications() {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/admin/notifications', { cache: 'no-store' });
      const payload = (await response.json()) as {
        notifications?: NotificationRow[];
        error?: string;
      };
      if (!response.ok || !payload.notifications) {
        throw new Error(payload.error || 'Unable to load notification queue.');
      }
      setNotifications(payload.notifications);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load notification queue.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    fetch('/api/admin/notifications', { cache: 'no-store' })
      .then(async (response) => {
        const payload = (await response.json()) as {
          notifications?: NotificationRow[];
          error?: string;
        };
        if (!response.ok || !payload.notifications) {
          throw new Error(payload.error || 'Unable to load notification queue.');
        }
        if (active) setNotifications(payload.notifications);
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : 'Unable to load notification queue.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function retryNotification(id: string) {
    setBusyId(id);
    setError('');
    try {
      const response = await fetch('/api/admin/notifications', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error || 'Unable to retry notification.');
      await loadNotifications();
    } catch (retryError) {
      setError(retryError instanceof Error ? retryError.message : 'Unable to retry notification.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="font-mono text-xs font-bold uppercase text-[#e85d3f]">Operations</div>
          <h1 className="mt-1 text-2xl font-extrabold text-[#24211f]">Notification Queue</h1>
          <p className="mt-1 text-sm text-stone-600">Recent delivery state and failed-message replay.</p>
        </div>
        <button
          type="button"
          onClick={() => void loadNotifications()}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-bold text-stone-700 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </header>

      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}

      <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
        <table className="w-full min-w-[760px] text-left text-xs">
          <thead className="bg-stone-50 text-[10px] uppercase text-stone-500">
            <tr>
              <th className="p-3">Trip</th>
              <th className="p-3">Event / Channel</th>
              <th className="p-3">Status</th>
              <th className="p-3">Attempts</th>
              <th className="p-3">Last error</th>
              <th className="p-3">Action</th>
            </tr>
          </thead>
          <tbody>
            {notifications.map((notification) => (
              <tr key={notification.id} className="border-t border-stone-100 align-top">
                <td className="p-3 font-mono">{notification.trip_id}</td>
                <td className="p-3">{notification.event_type} · {notification.channel}</td>
                <td className="p-3">{notification.status}</td>
                <td className="p-3">{notification.attempts} / 5</td>
                <td className="max-w-sm p-3 text-red-700">{notification.last_error || '—'}</td>
                <td className="p-3">
                  {notification.status === 'FAILED' && (
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() => void retryNotification(notification.id)}
                      className="inline-flex items-center gap-1 rounded-md border border-stone-300 px-2 py-1 font-semibold disabled:opacity-50"
                    >
                      <RotateCcw className="h-3 w-3" />
                      {busyId === notification.id ? 'Requeuing…' : 'Retry'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {!loading && notifications.length === 0 && (
              <tr><td colSpan={6} className="p-6 text-center text-stone-500">No notification records found.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

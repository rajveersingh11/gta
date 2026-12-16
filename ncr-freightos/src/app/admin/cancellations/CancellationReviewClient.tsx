'use client';

import { useEffect, useState } from 'react';
import { Check, RefreshCw, X } from 'lucide-react';

interface Cancellation {
  id: string;
  trip_id: string;
  requester_role: string;
  reason: string;
  financial_review_required: boolean;
  status: string;
  decision_note: string | null;
  created_at: string;
  decided_at: string | null;
  trips: { lr_number: string; origin_hub: string; destination_hub: string } | Array<{
    lr_number: string;
    origin_hub: string;
    destination_hub: string;
  }> | null;
}

export function CancellationReviewClient() {
  const [requests, setRequests] = useState<Cancellation[]>([]);
  const [note, setNote] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadRequests() {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/admin/cancellations', { cache: 'no-store' });
      const payload = (await response.json()) as { cancellations?: Cancellation[]; error?: string };
      if (!response.ok || !payload.cancellations) {
        throw new Error(payload.error || 'Unable to load cancellation requests.');
      }
      setRequests(payload.cancellations);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load cancellation requests.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    fetch('/api/admin/cancellations', { cache: 'no-store' })
      .then(async (response) => {
        const payload = (await response.json()) as { cancellations?: Cancellation[]; error?: string };
        if (!response.ok || !payload.cancellations) {
          throw new Error(payload.error || 'Unable to load cancellation requests.');
        }
        if (active) setRequests(payload.cancellations);
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : 'Unable to load cancellation requests.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function decide(id: string, decision: 'APPROVED' | 'REJECTED') {
    setBusyId(id);
    setError('');
    try {
      const response = await fetch('/api/admin/cancellations', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id, decision, note }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error || 'Unable to resolve request.');
      await loadRequests();
      setNote('');
    } catch (decisionError) {
      setError(decisionError instanceof Error ? decisionError.message : 'Unable to resolve request.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="font-mono text-xs font-bold uppercase text-[#e85d3f]">Manual Review Required</div>
          <h1 className="mt-1 text-2xl font-extrabold text-[#24211f]">Trip Cancellation Requests</h1>
          <p className="mt-1 text-sm text-stone-600">Approval does not issue refunds or post financial adjustments.</p>
        </div>
        <button
          type="button"
          onClick={() => void loadRequests()}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-bold disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </header>
      <label className="block rounded-xl border border-stone-200 bg-white p-4 text-xs font-semibold text-stone-700">
        Decision note (optional)
        <textarea
          value={note}
          onChange={(event) => setNote(event.target.value)}
          maxLength={500}
          className="mt-1 w-full rounded-lg border border-stone-300 p-2 text-sm font-normal"
        />
      </label>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <div className="space-y-3">
        {requests.map((request) => {
          const trip = Array.isArray(request.trips) ? request.trips[0] : request.trips;
          return (
            <article key={request.id} className="rounded-xl border border-stone-200 bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="font-mono text-sm font-bold">{trip?.lr_number || request.trip_id}</div>
                  <div className="mt-1 text-xs text-stone-600">
                    {trip ? `${trip.origin_hub} → ${trip.destination_hub}` : 'Trip details unavailable'}
                  </div>
                  <div className="mt-1 text-[11px] text-stone-500">
                    Requested by {request.requester_role} · {new Date(request.created_at).toLocaleString()}
                  </div>
                </div>
                <span className={`rounded-full px-2 py-1 text-[10px] font-bold ${
                  request.status === 'PENDING'
                    ? 'bg-amber-100 text-amber-800'
                    : request.status === 'APPROVED'
                      ? 'bg-red-100 text-red-800'
                      : 'bg-stone-100 text-stone-700'
                }`}>{request.status}</span>
              </div>
              <p className="mt-3 whitespace-pre-wrap text-sm text-stone-800">{request.reason}</p>
              {request.financial_review_required && (
                <p className="mt-2 rounded-md bg-amber-50 p-2 text-xs font-semibold text-amber-900">
                  Payments exist. Review accounting and any refund separately; no refund is automatic.
                </p>
              )}
              {request.decision_note && (
                <p className="mt-2 text-xs text-stone-600">Decision note: {request.decision_note}</p>
              )}
              {request.status === 'PENDING' && (
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => void decide(request.id, 'APPROVED')}
                    className="inline-flex items-center gap-1 rounded-lg bg-red-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" /> {busyId === request.id ? 'Saving…' : 'Approve cancellation'}
                  </button>
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => void decide(request.id, 'REJECTED')}
                    className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-3 py-2 text-xs font-bold disabled:opacity-50"
                  >
                    <X className="h-3.5 w-3.5" /> Reject
                  </button>
                </div>
              )}
            </article>
          );
        })}
        {!loading && requests.length === 0 && (
          <p className="rounded-xl border border-dashed border-stone-300 bg-white p-6 text-sm text-stone-500">
            No cancellation requests found.
          </p>
        )}
      </div>
    </section>
  );
}

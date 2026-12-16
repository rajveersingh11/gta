'use client';

import { useState } from 'react';

export function TripCancellationRequest({
  tripId,
  cancellationStatus,
  podStatus,
}: {
  tripId: string;
  cancellationStatus?: 'ACTIVE' | 'PENDING' | 'CANCELLED';
  podStatus: string;
}) {
  const [status, setStatus] = useState(cancellationStatus || 'ACTIVE');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (status === 'PENDING') {
    return <p className="text-xs font-semibold text-amber-700">Cancellation pending admin review.</p>;
  }
  if (status === 'CANCELLED') {
    return <p className="text-xs font-semibold text-red-700">Trip cancelled by admin approval.</p>;
  }
  if (['Digital POD', 'Hard Copy POD', 'Settled'].includes(podStatus)) return null;

  async function submitRequest(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`/api/trips/${tripId}/cancellation`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ reason }),
      });
      const payload = (await response.json()) as { error?: string; cancellation?: { status: string } };
      if (!response.ok || !payload.cancellation) {
        throw new Error(payload.error || 'Unable to request cancellation.');
      }
      setStatus('PENDING');
      setReason('');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to request cancellation.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submitRequest} className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
      <label className="block text-xs font-semibold text-stone-700">
        Request trip cancellation
        <textarea
          required
          minLength={10}
          maxLength={500}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Explain why this trip should be cancelled"
          className="mt-1 w-full rounded-md border border-stone-300 bg-white p-2 text-sm"
        />
      </label>
      <p className="mt-1 text-[11px] text-stone-600">
        An administrator must approve this request. Payments and refunds are not automatically changed.
      </p>
      {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
      <button
        type="submit"
        disabled={busy || reason.trim().length < 10}
        className="mt-2 rounded-md bg-[#24211f] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
      >
        {busy ? 'Submitting…' : 'Submit cancellation request'}
      </button>
    </form>
  );
}

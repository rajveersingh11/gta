'use client';

import React, { useState } from 'react';
import {
  ClientAccountChangeFields,
  ClientAccountChangeRequest,
  ClientInvoiceChangeFields,
} from '@/types/freight';

interface AccountRequest extends ClientAccountChangeRequest {
  client?: { company_name: string; gstin: string };
  trip?: { lr_number: string };
}

const FIELD_LABELS: Record<keyof ClientAccountChangeFields, string> = {
  company_name: 'Company name',
  billing_address: 'Billing address',
  dispatch_contact: 'Dispatch contact',
  dispatch_whatsapp: 'Dispatch phone / WhatsApp',
  accounts_email: 'Accounts email',
};

const INVOICE_FIELD_LABELS: Record<keyof ClientInvoiceChangeFields, string> = {
  invoice_no: 'Invoice number',
  invoice_date: 'Invoice date',
  due_date: 'Due date',
};

export function AdminAccountChangesLoader({
  initialRequests,
}: {
  initialRequests: AccountRequest[];
}) {
  const [requests, setRequests] = useState<AccountRequest[]>(initialRequests);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');

  async function loadRequests() {
    const response = await fetch('/api/admin/account-change-requests', { cache: 'no-store' });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || 'Unable to load account requests.');
    setRequests(body.requests || []);
  }

  async function resolve(requestId: string, decision: 'APPROVED' | 'REJECTED') {
    setBusyId(requestId);
    setError('');
    try {
      const response = await fetch('/api/admin/account-change-requests', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: requestId, decision, note: notes[requestId] || '' }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Unable to resolve account request.');
      await loadRequests();
    } catch (resolveError) {
      setError(resolveError instanceof Error ? resolveError.message : 'Unable to resolve account request.');
    } finally {
      setBusyId('');
    }
  }

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-extrabold text-[#24211f]">Client account change approvals</h1>
        <p className="mt-1 text-sm text-stone-600">Review client account and invoice corrections before they are applied.</p>
      </header>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {requests.length === 0 && (
        <p className="rounded-xl border border-stone-200 bg-white p-5 text-sm text-stone-600">No account change requests.</p>
      )}
      {requests.map((request) => (
        <article key={request.id} className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-bold text-[#24211f]">{request.client?.company_name || 'Unknown client'}</h2>
              <p className="font-mono text-xs text-stone-500">{request.client?.gstin || 'GSTIN unavailable'}</p>
            </div>
            <span className={`rounded-full px-3 py-1 text-xs font-bold ${request.status === 'PENDING' ? 'bg-amber-100 text-amber-800' : request.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'}`}>
              {request.status}
            </span>
          </div>
          <p className="mt-3 text-sm text-stone-700">{request.reason}</p>
          {request.request_type === 'INVOICE_UPDATE' && (
            <p className="mt-1 font-mono text-xs text-stone-500">
              Shipment: {request.trip?.lr_number || request.trip_id || 'Unknown'}
            </p>
          )}
          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            {Object.entries(request.requested_changes).map(([field, value]) => (
              <div key={field} className="rounded-lg bg-stone-50 p-3">
                <dt className="text-[10px] font-bold uppercase text-stone-500">
                  {request.request_type === 'ACCOUNT_UPDATE'
                    ? FIELD_LABELS[field as keyof ClientAccountChangeFields]
                    : INVOICE_FIELD_LABELS[field as keyof ClientInvoiceChangeFields]}
                </dt>
                <dd className="mt-1 break-words text-sm text-stone-800">{String(value ?? '')}</dd>
              </div>
            ))}
          </dl>
          {request.status === 'PENDING' && (
            <div className="mt-4 space-y-3">
              <label className="block text-xs font-semibold text-stone-700">
                Review note
                <textarea
                  value={notes[request.id] || ''}
                  onChange={(event) => setNotes({ ...notes, [request.id]: event.target.value })}
                  maxLength={500}
                  rows={2}
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-normal"
                />
              </label>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={Boolean(busyId)}
                  onClick={() => resolve(request.id, 'APPROVED')}
                  className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                >
                  {busyId === request.id ? 'Saving...' : 'Approve changes'}
                </button>
                <button
                  type="button"
                  disabled={Boolean(busyId)}
                  onClick={() => resolve(request.id, 'REJECTED')}
                  className="rounded-lg border border-red-300 px-4 py-2 text-xs font-bold text-red-800 disabled:opacity-50"
                >
                  Reject request
                </button>
              </div>
            </div>
          )}
          {request.status !== 'PENDING' && request.review_note && (
            <p className="mt-3 text-xs text-stone-600">Review note: {request.review_note}</p>
          )}
        </article>
      ))}
    </div>
  );
}

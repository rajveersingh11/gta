'use client';

import React, { FormEvent, useState } from 'react';
import {
  Client,
  ClientAccountChangeFields,
  ClientAccountChangeRequest,
  ClientInvoiceChangeFields,
  TripBundle,
} from '@/types/freight';

type FieldName = keyof ClientAccountChangeFields;
type InvoiceFieldName = keyof ClientInvoiceChangeFields;
type ChangeRequest = ClientAccountChangeRequest;

const FIELD_LABELS: Record<FieldName, string> = {
  company_name: 'Company name',
  billing_address: 'Billing address',
  dispatch_contact: 'Dispatch contact',
  dispatch_whatsapp: 'Dispatch phone / WhatsApp',
  accounts_email: 'Accounts email',
};

const INVOICE_FIELD_LABELS: Record<InvoiceFieldName, string> = {
  invoice_no: 'Invoice number',
  invoice_date: 'Invoice date',
  due_date: 'Due date',
};

function getValue(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export function ClientAccountChanges({
  client,
  initialRequests,
  bundles,
}: {
  client: Client;
  initialRequests: ClientAccountChangeRequest[];
  bundles: TripBundle[];
}) {
  const [values, setValues] = useState<Record<FieldName, string>>({
    company_name: client.company_name,
    billing_address: client.billing_address,
    dispatch_contact: client.dispatch_contact || '',
    dispatch_whatsapp: client.dispatch_whatsapp,
    accounts_email: client.accounts_email || '',
  });
  const [reason, setReason] = useState('');
  const [requestType, setRequestType] = useState<ClientAccountChangeRequest['request_type']>('ACCOUNT_UPDATE');
  const [tripId, setTripId] = useState(bundles[0]?.trip.id || '');
  const [invoiceValues, setInvoiceValues] = useState<Record<InvoiceFieldName, string>>({
    invoice_no: bundles[0]?.financials.invoice_no || '',
    invoice_date: bundles[0]?.financials.invoice_date || '',
    due_date: bundles[0]?.financials.due_date || '',
  });
  const [requests, setRequests] = useState<ChangeRequest[]>(initialRequests);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  async function loadRequests() {
    const response = await fetch('/api/client/account-change-requests', { cache: 'no-store' });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || 'Unable to load account requests.');
    setRequests(body.requests || []);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    const currentValues: Record<FieldName, string> = {
      company_name: client.company_name,
      billing_address: client.billing_address,
      dispatch_contact: client.dispatch_contact || '',
      dispatch_whatsapp: client.dispatch_whatsapp,
      accounts_email: client.accounts_email || '',
    };
    const accountChanges = Object.fromEntries(
      Object.entries(values).filter(([key, value]) => value.trim() !== currentValues[key as FieldName].trim())
    );
    const selectedBundle = bundles.find((bundle) => bundle.trip.id === tripId);
    const invoiceCurrentValues: Record<InvoiceFieldName, string> = {
      invoice_no: selectedBundle?.financials.invoice_no || '',
      invoice_date: selectedBundle?.financials.invoice_date || '',
      due_date: selectedBundle?.financials.due_date || '',
    };
    const invoiceChanges = Object.fromEntries(
      Object.entries(invoiceValues).filter(
        ([key, value]) => value.trim() !== invoiceCurrentValues[key as InvoiceFieldName].trim()
      )
    );
    const changes = requestType === 'ACCOUNT_UPDATE' ? accountChanges : invoiceChanges;
    if (Object.keys(changes).length === 0) {
      setError('Update at least one detail before submitting.');
      setBusy(false);
      return;
    }
    if (requestType === 'INVOICE_UPDATE' && !selectedBundle) {
      setError('Select an invoice for this change request.');
      setBusy(false);
      return;
    }
    try {
      const response = await fetch('/api/client/account-change-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          requestType === 'ACCOUNT_UPDATE'
            ? { requestType, changes, reason }
            : { requestType, tripId, changes, reason }
        ),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Unable to submit account request.');
      setReason('');
      setNotice('Your request has been submitted for administrator review.');
      await loadRequests();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Unable to submit account request.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-extrabold text-[#24211f]">Account details</h1>
        <p className="mt-1 text-sm text-stone-600">
          Request account or invoice corrections. Changes take effect only after an administrator approves them.
        </p>
      </header>

      <form onSubmit={submit} className="grid gap-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm md:grid-cols-2">
        <label className="space-y-1 text-xs font-semibold text-stone-700 md:col-span-2">
          Request type
          <select
            value={requestType}
            onChange={(event) => setRequestType(event.target.value as ClientAccountChangeRequest['request_type'])}
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-normal"
          >
            <option value="ACCOUNT_UPDATE">Account details</option>
            <option value="INVOICE_UPDATE">Invoice details</option>
          </select>
        </label>
        {requestType === 'ACCOUNT_UPDATE' &&
          Object.entries(FIELD_LABELS).map(([field, label]) => {
            const key = field as FieldName;
            const multiline = key === 'billing_address';
            return (
              <label key={field} className={`space-y-1 text-xs font-semibold text-stone-700 ${multiline ? 'md:col-span-2' : ''}`}>
                {label}
                {multiline ? (
                  <textarea
                    value={values[key]}
                    onChange={(event) => setValues({ ...values, [key]: event.target.value })}
                    maxLength={500}
                    rows={3}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-normal"
                  />
                ) : (
                  <input
                    type={key === 'accounts_email' ? 'email' : 'text'}
                    value={values[key]}
                    onChange={(event) => setValues({ ...values, [key]: event.target.value })}
                    maxLength={
                      key === 'company_name'
                        ? 200
                        : key === 'dispatch_contact'
                          ? 100
                          : key === 'dispatch_whatsapp'
                            ? 15
                            : 254
                    }
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-normal"
                  />
                )}
              </label>
            );
          })}
        {requestType === 'INVOICE_UPDATE' && (
          <>
            <label className="space-y-1 text-xs font-semibold text-stone-700 md:col-span-2">
              Shipment / invoice
              <select
                value={tripId}
                onChange={(event) => {
                  const nextTripId = event.target.value;
                  const bundle = bundles.find((item) => item.trip.id === nextTripId);
                  setTripId(nextTripId);
                  setInvoiceValues({
                    invoice_no: bundle?.financials.invoice_no || '',
                    invoice_date: bundle?.financials.invoice_date || '',
                    due_date: bundle?.financials.due_date || '',
                  });
                }}
                required
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-normal"
              >
                {bundles.map((bundle) => (
                  <option key={bundle.trip.id} value={bundle.trip.id}>
                    {bundle.trip.lr_number} - {bundle.financials.invoice_no || 'Invoice not issued'}
                  </option>
                ))}
              </select>
            </label>
            {Object.entries(INVOICE_FIELD_LABELS).map(([field, label]) => {
              const key = field as InvoiceFieldName;
              return (
                <label key={field} className="space-y-1 text-xs font-semibold text-stone-700">
                  {label}
                  <input
                    type={key === 'invoice_no' ? 'text' : 'date'}
                    value={invoiceValues[key]}
                    onChange={(event) => setInvoiceValues({ ...invoiceValues, [key]: event.target.value })}
                    maxLength={key === 'invoice_no' ? 30 : undefined}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-normal"
                  />
                </label>
              );
            })}
            {bundles.length === 0 && (
              <p className="text-sm text-stone-600 md:col-span-2">There are no shipments available for invoice changes.</p>
            )}
          </>
        )}
        <label className="space-y-1 text-xs font-semibold text-stone-700 md:col-span-2">
          Reason for change
          <textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            required
            minLength={3}
            maxLength={500}
            rows={2}
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-normal"
          />
        </label>
        {error && <p role="alert" className="text-sm text-red-700 md:col-span-2">{error}</p>}
        {notice && <p role="status" className="text-sm text-emerald-700 md:col-span-2">{notice}</p>}
        <div className="md:col-span-2">
          <button
            type="submit"
            disabled={busy || requests.some((request) => request.status === 'PENDING')}
            className="rounded-lg bg-[#24211f] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"
          >
            {busy ? 'Submitting...' : 'Submit for approval'}
          </button>
          {requests.some((request) => request.status === 'PENDING') && (
            <span className="ml-3 text-xs text-amber-800">One request is already awaiting review.</span>
          )}
        </div>
      </form>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-[#24211f]">Request history</h2>
        {requests.length === 0 && (
          <p className="rounded-xl border border-stone-200 bg-white p-4 text-sm text-stone-600">No account change requests yet.</p>
        )}
        {requests.map((request) => (
          <article key={request.id} className="rounded-xl border border-stone-200 bg-white p-4">
            <div className="flex flex-wrap justify-between gap-2">
              <span className="text-xs text-stone-500">{new Date(request.created_at).toLocaleString()}</span>
              <span className={`text-xs font-bold ${request.status === 'APPROVED' ? 'text-emerald-700' : request.status === 'REJECTED' ? 'text-red-700' : 'text-amber-700'}`}>
                {request.status}
              </span>
            </div>
            <p className="mt-2 text-sm text-stone-700">{request.reason}</p>
            {request.request_type === 'INVOICE_UPDATE' && (
              <p className="mt-1 font-mono text-xs text-stone-500">
                LR:{' '}
                {bundles.find((b) => b.trip.id === request.trip_id)?.trip.lr_number ||
                  request.trip_id}
              </p>
            )}
            <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
              {Object.entries(request.requested_changes).map(([field, value]) => (
                <div key={field}>
                  <dt className="font-bold text-stone-500">
                    {request.request_type === 'ACCOUNT_UPDATE'
                      ? FIELD_LABELS[field as FieldName]
                      : INVOICE_FIELD_LABELS[field as InvoiceFieldName]}
                  </dt>
                  <dd className="break-words text-stone-800">{getValue(value)}</dd>
                </div>
              ))}
            </dl>
            {request.review_note && <p className="mt-3 text-xs text-stone-600">Admin note: {request.review_note}</p>}
          </article>
        ))}
      </section>
    </div>
  );
}

'use client';

import React, { useState } from 'react';
import { AlertTriangle, Building2, CheckCircle2, FileUp, Settings, Truck } from 'lucide-react';
import {
  Client,
  EmissionClass,
  FirmSettings,
  GrapStage,
  TripBundle,
  Vehicle,
  VehicleType,
} from '@/types/freight';
import { formatINR } from '@/lib/utils/compliance';
import { evaluateClientCreditGate } from '@/lib/utils/operations';

export function MastersClient({
  initialClients,
  initialVehicles,
  bundles,
  initialFirm,
}: {
  initialClients: Client[];
  initialVehicles: Vehicle[];
  bundles: TripBundle[];
  initialFirm: FirmSettings;
}) {
  const [clients, setClients] = useState(initialClients);
  const [vehicles, setVehicles] = useState(initialVehicles);
  const [firm, setFirm] = useState(initialFirm);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Add client form
  const [companyName, setCompanyName] = useState('');
  const [gstin, setGstin] = useState('');
  const [hub, setHub] = useState('Noida Sector 63');
  const [address, setAddress] = useState('');
  const [whatsapp, setWhatsapp] = useState('+91');
  const [newCreditLimit, setNewCreditLimit] = useState('');
  const [creditLimitDrafts, setCreditLimitDrafts] = useState<Record<string, string>>({});

  // Add vehicle form
  const [vehNo, setVehNo] = useState('');
  const [vehType, setVehType] = useState<VehicleType>('20ft Closed');
  const [ownerName, setOwnerName] = useState('');
  const [ownerPan, setOwnerPan] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('+91');
  const [bankAc, setBankAc] = useState('');
  const [bankIfsc, setBankIfsc] = useState('');
  const [tdsSigned, setTdsSigned] = useState(true);
  const [rcVerified, setRcVerified] = useState(true);
  const [emissionClass, setEmissionClass] = useState<EmissionClass>('DIESEL_BS6');
  const [pucExpiry, setPucExpiry] = useState('');

  async function handleAddClient(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          company_name: companyName,
          gstin,
          industrial_hub: hub,
          billing_address: address,
          dispatch_whatsapp: whatsapp,
          credit_limit_inr:
            newCreditLimit.trim() === '' ? null : Number(newCreditLimit),
        }),
      });
      const json = (await res.json()) as { client?: Client; error?: string };
      if (!res.ok || !json.client) throw new Error(json.error || 'Failed to add client');
      setClients((prev) => [json.client!, ...prev]);
      setCompanyName('');
      setGstin('');
      setAddress('');
      setNewCreditLimit('');
      setMsg('Factory client added.');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Error adding client');
    } finally {
      setBusy(false);
    }
  }

  async function handleAddVehicle(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/vehicles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vehicle_number: vehNo,
          vehicle_type: vehType,
          owner_name: ownerName,
          owner_pan: ownerPan,
          owner_phone: ownerPhone,
          bank_account_no: bankAc,
          bank_ifsc: bankIfsc,
          tds_declaration_signed: tdsSigned,
          rc_verified_mparivahan: rcVerified,
          bs6_ncr_compliant: emissionClass !== 'DIESEL_BS4_OR_OLDER',
          emission_class: emissionClass,
          puc_expiry: pucExpiry || null,
        }),
      });
      const json = (await res.json()) as { vehicle?: Vehicle; error?: string };
      if (!res.ok || !json.vehicle) throw new Error(json.error || 'Failed to add vehicle');
      setVehicles((prev) => [json.vehicle!, ...prev]);
      setVehNo('');
      setOwnerName('');
      setOwnerPan('');
      setBankAc('');
      setBankIfsc('');
      setEmissionClass('DIESEL_BS6');
      setPucExpiry('');
      setMsg('Verified vehicle added.');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Error adding vehicle');
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateClientCredit(
    client: Client,
    patch: { credit_limit_inr?: number | null; credit_hold?: boolean }
  ) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/clients', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ client_id: client.id, ...patch }),
      });
      const json = (await res.json()) as { client?: Client; error?: string };
      if (!res.ok || !json.client) {
        throw new Error(json.error || 'Failed to update client credit controls');
      }
      setClients((prev) => prev.map((x) => (x.id === client.id ? json.client! : x)));
      setMsg(`Credit controls updated for ${client.company_name}.`);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Error updating credit controls');
    } finally {
      setBusy(false);
    }
  }

  async function toggleVehicleTds(v: Vehicle) {
    const res = await fetch('/api/vehicles', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: v.id,
        tds_declaration_signed: !v.tds_declaration_signed,
      }),
    });
    const json = (await res.json()) as { vehicle?: Vehicle };
    if (res.ok && json.vehicle) {
      setVehicles((prev) => prev.map((x) => (x.id === v.id ? json.vehicle! : x)));
    }
  }

  async function handleSaveFirm(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/firm-settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(firm),
      });
      const json = (await res.json()) as { settings?: FirmSettings; error?: string };
      if (!res.ok || !json.settings) throw new Error(json.error || 'Failed to update firm');
      setFirm(json.settings);
      setMsg('Firm details updated across LR PDFs, 5% RCM Invoices, and 0% TDS Declarations!');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Error saving firm settings');
    } finally {
      setBusy(false);
    }
  }

  async function handleFirmDocUpload(
    field:
      | 'doc_gst_reg06_url'
      | 'doc_pan_card_url'
      | 'doc_cancelled_cheque_url'
      | 'doc_udyam_cert_url',
    file: File | undefined
  ) {
    if (!file) return;
    setBusy(true);
    setMsg(null);
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('bucket', 'kyc-docs');
      form.append('key', field);

      const uploadRes = await fetch('/api/storage/upload', {
        method: 'POST',
        body: form,
      });
      const uploadJson = (await uploadRes.json()) as {
        storageRef?: string;
        error?: string;
      };
      if (!uploadRes.ok || !uploadJson.storageRef) {
        throw new Error(uploadJson.error || 'Document upload failed');
      }

      const patchRes = await fetch('/api/firm-settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [field]: uploadJson.storageRef }),
      });
      const patchJson = (await patchRes.json()) as {
        settings?: FirmSettings;
        error?: string;
      };
      if (!patchRes.ok || !patchJson.settings) {
        throw new Error(patchJson.error || 'Failed to save document link');
      }
      setFirm(patchJson.settings);
      setMsg('Statutory document uploaded to private kyc-docs vault and linked to Client Vault!');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Document upload failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#24211f]">
          Factory Clients, Verified Fleet &amp; Firm Settings
        </h1>
        <p className="text-xs text-stone-600">
          Centralize GSTINs, RC/PAN/Bank-matched truck owners with Section 393(4) TDS tracking,
          and update your GTA Firm Details anytime.
        </p>
      </div>

      {msg && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900">
          {msg}
        </div>
      )}

      {/* Clients Section */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          <h2 className="flex items-center gap-2 text-sm font-bold text-[#24211f]">
            <Building2 className="h-4 w-4 text-[#e85d3f]" />
            Onboarded SME Factory Clients ({clients.length})
          </h2>
          <div className="mt-3 space-y-2.5">
            {clients.map((c) => {
              const gate = evaluateClientCreditGate({ client: c, bundles });
              const draftVal =
                creditLimitDrafts[c.id] ??
                (c.credit_limit_inr !== null && c.credit_limit_inr !== undefined
                  ? String(c.credit_limit_inr)
                  : '');
              return (
                <div
                  key={c.id}
                  className={`rounded-xl border p-3 text-xs ${
                    c.credit_hold
                      ? 'border-rose-300 bg-rose-50/60'
                      : 'border-stone-200 bg-stone-50'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-[#24211f]">{c.company_name}</span>
                      {c.credit_hold && (
                        <span className="rounded-full bg-rose-600 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                          CREDIT HOLD
                        </span>
                      )}
                      {gate.overdueCount > 0 && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-900">
                          {gate.overdueCount} OVERDUE
                        </span>
                      )}
                    </div>
                    <span className="rounded bg-[#24211f] px-2 py-0.5 font-mono text-[10px] text-[#f4d06f]">
                      GSTIN: {c.gstin}
                    </span>
                  </div>
                  <div className="mt-1 text-stone-600">{c.billing_address}</div>
                  <div className="mt-1 font-mono text-[11px] text-stone-500">
                    Hub: {c.industrial_hub} • VA: {c.virtual_account_no || 'Manual NEFT'} •{' '}
                    {c.payment_terms} • Exposure: {formatINR(gate.outstandingInr)} /{' '}
                    {c.credit_limit_inr !== null && c.credit_limit_inr !== undefined
                      ? formatINR(Number(c.credit_limit_inr))
                      : 'Unlimited'}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-stone-200 pt-2">
                    <label className="text-[10px] font-semibold text-stone-600">
                      Credit Limit (INR, blank = unlimited):
                    </label>
                    <input
                      type="number"
                      min={0}
                      placeholder="Unlimited"
                      value={draftVal}
                      onChange={(e) =>
                        setCreditLimitDrafts((prev) => ({
                          ...prev,
                          [c.id]: e.target.value,
                        }))
                      }
                      className="w-28 rounded border border-stone-300 bg-white px-2 py-1 font-mono text-[11px]"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        handleUpdateClientCredit(c, {
                          credit_limit_inr:
                            draftVal.trim() === '' ? null : Number(draftVal),
                        })
                      }
                      className="rounded border border-stone-300 bg-white px-2.5 py-1 text-[10px] font-bold hover:bg-stone-100"
                    >
                      Save Limit
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        handleUpdateClientCredit(c, { credit_hold: !c.credit_hold })
                      }
                      className={`ml-auto rounded px-2.5 py-1 text-[10px] font-bold ${
                        c.credit_hold
                          ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                          : 'bg-rose-600 text-white hover:bg-rose-700'
                      }`}
                    >
                      {c.credit_hold ? 'Release Hold' : 'Place Credit Hold'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <form
          onSubmit={handleAddClient}
          className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm text-xs space-y-2.5"
        >
          <h3 className="text-sm font-bold text-[#24211f]">Add Factory Client</h3>
          <input
            required
            placeholder="Company Legal Name"
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            className="w-full rounded-lg border border-stone-300 p-2"
          />
          <input
            required
            maxLength={15}
            placeholder="15-Digit GSTIN"
            value={gstin}
            onChange={(e) => setGstin(e.target.value.toUpperCase())}
            className="w-full rounded-lg border border-stone-300 p-2 font-mono"
          />
          <input
            placeholder="Industrial Hub (e.g. Noida Sec-63)"
            value={hub}
            onChange={(e) => setHub(e.target.value)}
            className="w-full rounded-lg border border-stone-300 p-2"
          />
          <input
            required
            placeholder="Billing / Plant Address"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="w-full rounded-lg border border-stone-300 p-2"
          />
          <input
            required
            placeholder="Dispatch WhatsApp (+91...)"
            value={whatsapp}
            onChange={(e) => setWhatsapp(e.target.value)}
            className="w-full rounded-lg border border-stone-300 p-2 font-mono"
          />
          <input
            type="number"
            min={0}
            placeholder="Optional Credit Limit (INR, blank = unlimited)"
            value={newCreditLimit}
            onChange={(e) => setNewCreditLimit(e.target.value)}
            className="w-full rounded-lg border border-stone-300 p-2 font-mono"
          />
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-[#e85d3f] py-2 font-bold text-white"
          >
            Save Factory Client
          </button>
        </form>
      </div>

      {/* Vehicles Section */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          <h2 className="flex items-center gap-2 text-sm font-bold text-[#24211f]">
            <Truck className="h-4 w-4 text-[#e85d3f]" />
            Verified Closed-Body Fleet &amp; Sec 393(4) TDS Guardrail ({vehicles.length})
          </h2>
          <div className="mt-3 space-y-2.5">
            {vehicles.map((v) => {
              const annualPay = bundles
                .filter((b) => b.vehicle?.owner_pan === v.owner_pan)
                .reduce((s, b) => s + Number(b.financials.total_truck_pay), 0);
              const tdsAlert = annualPay > 30000 && !v.tds_declaration_signed;
              return (
                <div
                  key={v.id}
                  className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono text-sm font-bold text-[#24211f]">
                        {v.vehicle_number}
                      </span>{' '}
                      <span className="rounded bg-stone-200 px-2 py-0.5 text-[10px] font-bold">
                        {v.vehicle_type}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleVehicleTds(v)}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        v.tds_declaration_signed
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {v.tds_declaration_signed ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : (
                        <AlertTriangle className="h-3 w-3" />
                      )}
                      {v.tds_declaration_signed
                        ? 'Sec 393(4) Signed'
                        : 'Missing Sec 393(4) Decl'}
                    </button>
                  </div>
                  <div className="mt-1 text-stone-700">
                    Owner: <strong>{v.owner_name}</strong> | PAN:{' '}
                    <span className="font-mono">{v.owner_pan}</span> | A/C:{' '}
                    <span className="font-mono">
                      {v.bank_account_no} ({v.bank_ifsc})
                    </span>
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-stone-500">
                    Annual Booked/Paid: {formatINR(annualPay)} • mParivahan RC:{' '}
                    {v.rc_verified_mparivahan ? 'VERIFIED' : 'PENDING'}
                  </div>
                  {tdsAlert && (
                    <div className="mt-2 rounded bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-800">
                      Compliance Warning: Exceeds ₹30k single / ₹1L aggregate without signed
                      Section 393(4) declaration!
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <form
          onSubmit={handleAddVehicle}
          className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm text-xs space-y-2.5"
        >
          <h3 className="text-sm font-bold text-[#24211f]">Add Verified Container Truck</h3>
          <input
            required
            placeholder="Vehicle No (e.g. HR55AB1234)"
            value={vehNo}
            onChange={(e) => setVehNo(e.target.value.toUpperCase())}
            className="w-full rounded-lg border border-stone-300 p-2 font-mono"
          />
          <select
            value={vehType}
            onChange={(e) => setVehType(e.target.value as VehicleType)}
            className="w-full rounded-lg border border-stone-300 p-2"
          >
            <option value="14ft Closed">14ft Closed</option>
            <option value="17ft Closed">17ft Closed</option>
            <option value="20ft Closed">20ft Closed</option>
            <option value="32ft SXL">32ft SXL</option>
            <option value="32ft MXL">32ft MXL</option>
          </select>
          <input
            required
            placeholder="RC Owner / Fleet Name"
            value={ownerName}
            onChange={(e) => setOwnerName(e.target.value)}
            className="w-full rounded-lg border border-stone-300 p-2"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              required
              maxLength={10}
              placeholder="Owner PAN"
              value={ownerPan}
              onChange={(e) => setOwnerPan(e.target.value.toUpperCase())}
              className="rounded-lg border border-stone-300 p-2 font-mono"
            />
            <input
              required
              placeholder="Owner Phone"
              value={ownerPhone}
              onChange={(e) => setOwnerPhone(e.target.value)}
              className="rounded-lg border border-stone-300 p-2 font-mono"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              required
              placeholder="Bank A/C No."
              value={bankAc}
              onChange={(e) => setBankAc(e.target.value)}
              className="rounded-lg border border-stone-300 p-2 font-mono"
            />
            <input
              required
              maxLength={11}
              placeholder="IFSC Code"
              value={bankIfsc}
              onChange={(e) => setBankIfsc(e.target.value.toUpperCase())}
              className="rounded-lg border border-stone-300 p-2 font-mono"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={emissionClass}
              onChange={(e) => setEmissionClass(e.target.value as EmissionClass)}
              className="w-full min-w-0 rounded-lg border border-stone-300 p-2"
            >
              <option value="DIESEL_BS6">Diesel BS-VI</option>
              <option value="CNG">CNG</option>
              <option value="LNG">LNG</option>
              <option value="ELECTRIC">Electric (EV)</option>
              <option value="DIESEL_BS4_OR_OLDER">Diesel BS-IV / Older</option>
            </select>
            <input
              type="date"
              aria-label="PUC Expiry Date"
              title="PUC Expiry Date"
              value={pucExpiry}
              onChange={(e) => setPucExpiry(e.target.value)}
              className="w-full min-w-0 rounded-lg border border-stone-300 p-2 font-mono"
            />
          </div>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={rcVerified}
              onChange={(e) => setRcVerified(e.target.checked)}
              className="accent-[#e85d3f]"
            />
            mParivahan RC &amp; Compliance Verified
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={tdsSigned}
              onChange={(e) => setTdsSigned(e.target.checked)}
              className="accent-[#e85d3f]"
            />
            Sec 393(4) 0% TDS Declaration Collected
          </label>
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-[#24211f] py-2 font-bold text-white"
          >
            Save Verified Vehicle
          </button>
        </form>
      </div>

      {/* Editable Firm Settings */}
      <form
        id="firm-settings"
        onSubmit={handleSaveFirm}
        className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm"
      >
        <div className="border-b border-stone-200 pb-3">
          <h2 className="flex items-center gap-2 text-base font-bold text-[#24211f]">
            <Settings className="h-4 w-4 text-[#e85d3f]" />
            Editable GTA Firm &amp; Bank Details (Syncs to All PDFs)
          </h2>
          <p className="mt-1 text-xs text-stone-500">
            Test with placeholder defaults during demo, then update your actual Trade Name,
            GSTIN, PAN, Udyam, and Current Account details here anytime.
          </p>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
          <div>
            <label className="mb-1 block font-semibold">Trade Name</label>
            <input
              value={firm.trade_name}
              onChange={(e) => setFirm({ ...firm, trade_name: e.target.value })}
              className="w-full rounded-lg border border-stone-300 p-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Proprietor Full Name</label>
            <input
              value={firm.proprietor_name}
              onChange={(e) => setFirm({ ...firm, proprietor_name: e.target.value })}
              className="w-full rounded-lg border border-stone-300 p-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">GSTIN (Transporter ID)</label>
            <input
              value={firm.gstin}
              onChange={(e) => setFirm({ ...firm, gstin: e.target.value.toUpperCase() })}
              className="w-full rounded-lg border border-stone-300 p-2 font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">PAN Number</label>
            <input
              value={firm.pan}
              onChange={(e) => setFirm({ ...firm, pan: e.target.value.toUpperCase() })}
              className="w-full rounded-lg border border-stone-300 p-2 font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Udyam MSME No.</label>
            <input
              value={firm.udyam_no}
              onChange={(e) => setFirm({ ...firm, udyam_no: e.target.value.toUpperCase() })}
              className="w-full rounded-lg border border-stone-300 p-2 font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Dispatch / Ops Phone</label>
            <input
              value={firm.ops_phone}
              onChange={(e) => setFirm({ ...firm, ops_phone: e.target.value })}
              className="w-full rounded-lg border border-stone-300 p-2 font-mono"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block font-semibold">Registered NCR Office Address</label>
            <input
              value={firm.registered_address}
              onChange={(e) => setFirm({ ...firm, registered_address: e.target.value })}
              className="w-full rounded-lg border border-stone-300 p-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Accounts Email</label>
            <input
              value={firm.accounts_email}
              onChange={(e) => setFirm({ ...firm, accounts_email: e.target.value })}
              className="w-full rounded-lg border border-stone-300 p-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Bank Account Name</label>
            <input
              value={firm.bank_account_name}
              onChange={(e) => setFirm({ ...firm, bank_account_name: e.target.value })}
              className="w-full rounded-lg border border-stone-300 p-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Bank &amp; Branch</label>
            <input
              value={firm.bank_name_branch}
              onChange={(e) => setFirm({ ...firm, bank_name_branch: e.target.value })}
              className="w-full rounded-lg border border-stone-300 p-2"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block font-semibold">Account No.</label>
              <input
                value={firm.bank_account_no}
                onChange={(e) => setFirm({ ...firm, bank_account_no: e.target.value })}
                className="w-full rounded-lg border border-stone-300 p-2 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">IFSC Code</label>
              <input
                value={firm.bank_ifsc}
                onChange={(e) => setFirm({ ...firm, bank_ifsc: e.target.value.toUpperCase() })}
                className="w-full rounded-lg border border-stone-300 p-2 font-mono"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-semibold">Delhi NCR CAQM / GRAP Stage</label>
            <select
              value={firm.grap_stage || 'NONE'}
              onChange={(e) =>
                setFirm({ ...firm, grap_stage: e.target.value as GrapStage })
              }
              className="w-full min-w-0 rounded-lg border border-stone-300 p-2"
            >
              <option value="NONE">None (Normal Ops — Nov 2026 BS-IV Rule Applies)</option>
              <option value="STAGE_1">GRAP Stage I (Poor AQI)</option>
              <option value="STAGE_2">GRAP Stage II (Very Poor AQI)</option>
              <option value="STAGE_3">GRAP Stage III (Severe — BS-IV Blocked)</option>
              <option value="STAGE_4">GRAP Stage IV (Severe+ — Strict Clean-Fuel Only)</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block font-semibold">
              Default Free Gate Waiting Hours (1–168h)
            </label>
            <input
              type="number"
              min={1}
              max={168}
              value={firm.detention_free_hours_default ?? 24}
              onChange={(e) =>
                setFirm({
                  ...firm,
                  detention_free_hours_default: Math.max(
                    1,
                    Math.min(168, Number(e.target.value || 24))
                  ),
                })
              }
              className="w-full rounded-lg border border-stone-300 p-2 font-mono"
            />
          </div>
        </div>

        {/* 4 Static Firm Onboarding Document Uploads */}
        <div className="mt-6 border-t border-stone-200 pt-5">
          <div className="text-xs font-bold text-[#24211f]">
            5-Document Factory Vendor Onboarding Packet (Private `kyc-docs` Vault)
          </div>
          <p className="mt-0.5 text-[11px] text-stone-500">
            Upload your GST REG-06, Self-Attested PAN, Cancelled Cheque, and Udyam Certificate
            (PDF/PNG/JPG, max 5 MB). Doc #5 (0% TDS Declaration) generates dynamically.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
            {(
              [
                ['doc_gst_reg06_url', '1. GST REG-06 (3 Pages)'],
                ['doc_pan_card_url', '2. Self-Attested PAN'],
                ['doc_cancelled_cheque_url', '3. Cancelled Cheque'],
                ['doc_udyam_cert_url', '4. Udyam MSME Cert'],
              ] as const
            ).map(([field, label]) => {
              const currentUrl = firm[field];
              return (
                <div
                  key={field}
                  className="rounded-xl border border-stone-200 bg-stone-50 p-3 space-y-2"
                >
                  <div className="font-bold text-[#24211f]">{label}</div>
                  <div className="font-mono text-[10px]">
                    {currentUrl ? (
                      <a
                        href={currentUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="font-bold text-emerald-700 underline"
                      >
                        UPLOADED — Preview
                      </a>
                    ) : (
                      <span className="text-amber-700">NOT UPLOADED</span>
                    )}
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#24211f] px-3 py-1.5 text-[11px] font-bold text-[#f4d06f] hover:bg-stone-800">
                    <FileUp className="h-3.5 w-3.5" />
                    {currentUrl ? 'Replace File' : 'Upload PDF/Img'}
                    <input
                      type="file"
                      accept=".pdf,image/*"
                      className="hidden"
                      disabled={busy}
                      onChange={(e) => handleFirmDocUpload(field, e.target.files?.[0])}
                    />
                  </label>
                </div>
              );
            })}
          </div>
        </div>

        <div className="mt-4 flex justify-end">
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-[#e85d3f] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#d14c30]"
          >
            {busy ? 'Saving...' : 'Update Firm Settings'}
          </button>
        </div>
      </form>
    </div>
  );
}

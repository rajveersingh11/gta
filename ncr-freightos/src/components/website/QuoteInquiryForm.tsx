'use client';

import React, { useState } from 'react';
import { CheckCircle2, FileCheck2, Send, Truck } from 'lucide-react';
import { FirmSettings, VehicleType } from '@/types/freight';
import { FLEET_MATRIX, NCR_BENCHMARK_LANES } from '@/lib/constants/rateCard';
import { formatWhatsAppUrl } from '@/lib/utils/compliance';
import { useToast } from '@/components/ui/ToastProvider';

export function QuoteInquiryForm({
  firm,
  defaultType = 'SPOT_QUOTE',
}: {
  firm: FirmSettings;
  defaultType?: 'SPOT_QUOTE' | 'VENDOR_PACKET';
}) {
  const { pushToast } = useToast();
  const [requestType, setRequestType] = useState<'SPOT_QUOTE' | 'VENDOR_PACKET'>(
    defaultType
  );
  const [contactName, setContactName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [phoneWhatsapp, setPhoneWhatsapp] = useState('+91');
  const [originHub, setOriginHub] = useState('Noida Sector 63, UP');
  const [destinationHub, setDestinationHub] = useState(
    NCR_BENCHMARK_LANES[0].destination
  );
  const [vehicleType, setVehicleType] = useState<VehicleType>('20ft Closed');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contact_name: contactName,
          company_name: companyName,
          phone_whatsapp: phoneWhatsapp,
          origin_hub: originHub,
          destination_hub: destinationHub,
          vehicle_type: vehicleType,
          request_type: requestType,
          notes,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Submission failed');
      setSubmitted(true);
      pushToast('Request received! Dispatch desk will send your quote within 10 mins.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to send inquiry', 'error');
    } finally {
      setBusy(false);
    }
  }

  const waUrl = formatWhatsAppUrl(
    firm.ops_phone,
    `Namaste ${firm.trade_name}, I submitted a ${
      requestType === 'VENDOR_PACKET' ? '5-Doc Vendor Packet' : 'Spot Container Quote'
    } inquiry from your website.\nCompany: ${companyName || 'Factory'}\nRoute: ${originHub} -> ${destinationHub}\nContainer: ${vehicleType}`
  );

  if (submitted) {
    return (
      <div className="rounded-3xl border border-emerald-300 bg-emerald-50 p-6 text-emerald-950 shadow-sm">
        <CheckCircle2 className="h-8 w-8 text-emerald-600" />
        <h3 className="mt-3 text-lg font-extrabold">
          Inquiry Logged with Our NCR Dispatch Desk!
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-emerald-900">
          Thank you, <strong>{contactName}</strong>. Our operations coordinator will share live
          vehicle placement &amp; freight rate for <strong>{companyName}</strong> within 10
          minutes.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <a
            href={waUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white"
          >
            <Send className="h-3.5 w-3.5" /> Ping Immediately on WhatsApp
          </a>
          <button
            type="button"
            onClick={() => {
              setSubmitted(false);
              setNotes('');
            }}
            className="rounded-xl border border-emerald-400 bg-white px-4 py-2.5 text-xs font-bold text-emerald-900"
          >
            Submit Another Load
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      id="quote-form"
      onSubmit={handleSubmit}
      className="rounded-3xl border border-stone-200 bg-white p-6 shadow-lg text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-3">
        <div>
          <h3 className="text-base font-extrabold text-[#24211f]">
            Request 10-Minute Spot Quote or Vendor Packet
          </h3>
          <p className="text-[11px] text-stone-500">
            Zero obligation • GST 5% RCM &amp; 0% TDS Sec 393(4) compliant
          </p>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-xl bg-stone-100 p-1">
        <button
          type="button"
          onClick={() => setRequestType('SPOT_QUOTE')}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 font-bold transition ${
            requestType === 'SPOT_QUOTE'
              ? 'bg-[#24211f] text-[#f4d06f]'
              : 'text-stone-600'
          }`}
        >
          <Truck className="h-3.5 w-3.5" /> Spot Truck Quote
        </button>
        <button
          type="button"
          onClick={() => setRequestType('VENDOR_PACKET')}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 font-bold transition ${
            requestType === 'VENDOR_PACKET'
              ? 'bg-[#24211f] text-[#f4d06f]'
              : 'text-stone-600'
          }`}
        >
          <FileCheck2 className="h-3.5 w-3.5" /> 5-Doc Vendor Packet
        </button>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block font-bold text-stone-700">Your Name</label>
          <input
            required
            value={contactName}
            onChange={(e) => setContactName(e.target.value)}
            placeholder="Dispatch / Purchase Manager"
            className="w-full rounded-xl border border-stone-300 p-2.5"
          />
        </div>
        <div>
          <label className="mb-1 block font-bold text-stone-700">Factory / Company</label>
          <input
            required
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            placeholder="Company Legal Name"
            className="w-full rounded-xl border border-stone-300 p-2.5"
          />
        </div>
        <div>
          <label className="mb-1 block font-bold text-stone-700">WhatsApp / Mobile</label>
          <input
            required
            value={phoneWhatsapp}
            onChange={(e) => setPhoneWhatsapp(e.target.value)}
            placeholder="+919810112233"
            className="w-full rounded-xl border border-stone-300 p-2.5 font-mono"
          />
        </div>
        <div>
          <label className="mb-1 block font-bold text-stone-700">Container Size</label>
          <select
            value={vehicleType}
            onChange={(e) => setVehicleType(e.target.value as VehicleType)}
            className="w-full rounded-xl border border-stone-300 p-2.5"
          >
            {FLEET_MATRIX.map((f) => (
              <option key={f.type} value={f.type}>
                {f.type} ({f.payload})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block font-bold text-stone-700">Pick-Up Hub (NCR)</label>
          <input
            required
            value={originHub}
            onChange={(e) => setOriginHub(e.target.value)}
            className="w-full rounded-xl border border-stone-300 p-2.5"
          />
        </div>
        <div>
          <label className="mb-1 block font-bold text-stone-700">Destination City</label>
          <input
            required
            value={destinationHub}
            onChange={(e) => setDestinationHub(e.target.value)}
            className="w-full rounded-xl border border-stone-300 p-2.5"
          />
        </div>
      </div>

      <div className="mt-3">
        <label className="mb-1 block font-bold text-stone-700">
          Cargo Details / Loading Time (Optional)
        </label>
        <input
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="e.g. 5.5 MT corrugated cartons, loading today 4 PM"
          className="w-full rounded-xl border border-stone-300 p-2.5"
        />
      </div>

      <button
        type="submit"
        disabled={busy}
        className="mt-4 w-full rounded-xl bg-[#e85d3f] py-3 text-sm font-extrabold text-white shadow-sm hover:bg-[#d14c30] disabled:opacity-50"
      >
        {busy
          ? 'Sending Request...'
          : requestType === 'VENDOR_PACKET'
            ? 'Request 5-Document Onboarding Packet'
            : 'Get Confirmed Spot Rate in 10 Mins'}
      </button>
    </form>
  );
}

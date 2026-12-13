'use client';

import React, { useState } from 'react';
import { Copy, MapPin, MessageSquare, Send } from 'lucide-react';
import { FirmSettings, VehicleType } from '@/types/freight';
import {
  FLEET_MATRIX,
  NCR_BENCHMARK_LANES,
  NCR_INDUSTRIAL_HUBS,
} from '@/lib/constants/rateCard';
import { formatINR, formatWhatsAppUrl } from '@/lib/utils/compliance';
import { useToast } from '@/components/ui/ToastProvider';

export function RatesClient({ firm }: { firm: FirmSettings }) {
  const { pushToast } = useToast();
  const [selectedLaneId, setSelectedLaneId] = useState(NCR_BENCHMARK_LANES[0].id);
  const [vehicleType, setVehicleType] = useState<VehicleType>('20ft Closed');
  const [contactName, setContactName] = useState('Rajesh ji');
  const [whatsappNo, setWhatsappNo] = useState('+919810112233');
  const [originHub, setOriginHub] = useState('Noida Sec-63');
  const [placementTime, setPlacementTime] = useState(
    'Today 4:30 PM — Verified vehicle ready in NCR'
  );
  const [scriptTab, setScriptTab] = useState<'intro' | 'quote' | 'monthend'>('quote');

  const lane =
    NCR_BENCHMARK_LANES.find((l) => l.id === selectedLaneId) || NCR_BENCHMARK_LANES[0];
  const benchmark = lane.rates[vehicleType];
  const [truckHire, setTruckHire] = useState(benchmark.hire);
  const [clientQuote, setClientQuote] = useState(benchmark.quote);

  function selectLaneOrVehicle(nextLaneId: string, nextVehicle: VehicleType) {
    setSelectedLaneId(nextLaneId);
    setVehicleType(nextVehicle);
    const l = NCR_BENCHMARK_LANES.find((x) => x.id === nextLaneId) || NCR_BENCHMARK_LANES[0];
    setTruckHire(l.rates[nextVehicle].hire);
    setClientQuote(l.rates[nextVehicle].quote);
  }

  const spread = clientQuote - truckHire;
  const marginPct = clientQuote > 0 ? (spread / clientQuote) * 100 : 0;
  const advIn = Math.round(clientQuote * 0.8);
  const advOut = Math.round(truckHire * 0.8);
  const day0Surplus = advIn - advOut;
  const spec = FLEET_MATRIX.find((f) => f.type === vehicleType) || FLEET_MATRIX[2];

  const scripts = {
    intro: `Namaste ${contactName},\n\nMain ${firm.proprietor_name} bol raha hoon — ${firm.trade_name}, Noida se. Hum Delhi NCR (Noida, Ghaziabad, Faridabad, Manesar) se All-India 14ft, 17ft, 20ft aur 32ft SXL/MXL Closed Waterproof Containers operate karte hain.\n\nHum aapke regular transporter ko replace karne nahi aaye hain — bas ek reliable *Backup Spot Vendor* banna chahte hain jab:\n• Urgent / same-day loading ho (2–4 hrs placement)\n• Month-end rush (24th–31st) mein regular gaadi fail ho jaaye\n\nCompliance 100% ready hai:\n✅ GST Registered (5% RCM — no ITC hassle | GSTIN: ${firm.gstin})\n✅ 0% TDS Exempt (Sec 393(4) / 194C(6) declaration ready)\n✅ Verified truck/driver + Bolt Seal + Live loading photos\n\nKya main aapka vendor registration packet (5-doc PDF) yahan share kar doon, taaki next urgent requirement par hum 10 minute mein rate aur gaadi de sakein?\n\nRegards,\n${firm.proprietor_name} | ${firm.trade_name}`,
    quote: `Namaste ${contactName}, aapki requirement ka live confirmed rate:\n\n📍 *Route:* ${originHub} ➔ ${lane.destination}\n🚛 *Vehicle:* ${vehicleType} Waterproof Container (Payload ${spec.payload})\n💰 *All-Inclusive Freight:* ${formatINR(clientQuote)}/- (Toll & Green Tax included)\n🧾 *GST:* 5% under RCM (Client payable; zero GST charged on bill)\n📑 *TDS:* 0% (Section 393(4) / 194C(6) declaration attached)\n⏱️ *Placement Time:* ${placementTime}\n🔒 *Security:* Numbered Bolt Seal + mParivahan KYC + Live loading pics\n\n*Standard Terms:*\n• Free Time: 24 hrs loading / 24 hrs unloading (${formatINR(spec.haltingPerDay)}/day halting after)\n• Payment: 80% on loading & LR handover | 20% on POD submission\n\nConfirm karein toh 15 minute mein Vehicle No., RC, aur Driver DL details bhej deta hoon.`,
    monthend: `Namaste ${contactName},\n\nMonth-end dispatch rush (25th–31st) start hone wala hai aur market mein closed containers (14ft/20ft/32ft) ki shortage aur rates dono badh rahe hain.\n\nHumne is week Ludhiana / Jaipur / Rudrapur / Kanpur / Ahmedabad lanes ke liye verified containers block kar rakhe hain.\n\nAgar aapke paas 25th–31st ka tentative dispatch plan ya koi urgent load hai, toh route + truck size share kar dijiye — hum advance mein gaadi lock karke best rate hold kar denge taaki aapki month-end billing delay na ho.\n\nReady on call/WhatsApp anytime!\n— ${firm.proprietor_name}, ${firm.trade_name} (${firm.ops_phone})`,
  };

  async function copyScript() {
    await navigator.clipboard.writeText(scripts[scriptTab]);
    pushToast('WhatsApp message copied to clipboard.', 'success');
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#24211f]">
          Delhi NCR Benchmark Rate Card &amp; WhatsApp Quote Builder
        </h1>
        <p className="text-xs text-stone-600">
          Click any cell in the corridor matrix to populate the Margin Lock Simulator and live
          WhatsApp rate bubble.
        </p>
      </div>

      {/* Benchmark Rate Card */}
      <div className="rounded-2xl border border-stone-200 bg-white shadow-sm overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 px-5 py-3.5">
          <h2 className="text-sm font-bold text-[#24211f]">
            NCR Closed-Container Benchmark FTL Rates (Market Hire / Factory Quote)
          </h2>
          <span className="font-mono text-[11px] text-stone-500">
            Peak surge ±12%–18% during month-end (25th–31st)
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead className="bg-stone-100 font-mono text-[11px] uppercase text-stone-600">
              <tr>
                <th className="px-4 py-2.5">Destination Hub</th>
                <th className="px-4 py-2.5">Dist.</th>
                {FLEET_MATRIX.map((f) => (
                  <th key={f.type} className="px-4 py-2.5">
                    {f.type}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200">
              {NCR_BENCHMARK_LANES.map((row) => (
                <tr key={row.id} className="hover:bg-stone-50">
                  <td className="px-4 py-3 font-semibold text-[#24211f]">
                    {row.destination}
                  </td>
                  <td className="px-4 py-3 font-mono text-stone-500">~{row.approxKm} km</td>
                  {FLEET_MATRIX.map((f) => {
                    const r = row.rates[f.type];
                    const active = selectedLaneId === row.id && vehicleType === f.type;
                    return (
                      <td key={f.type} className="px-4 py-2.5">
                        <button
                          type="button"
                          onClick={() => selectLaneOrVehicle(row.id, f.type)}
                          className={`w-full rounded-xl border p-2 text-left font-mono text-[11px] transition ${
                            active
                              ? 'border-[#e85d3f] bg-[#24211f] text-white shadow-sm'
                              : 'border-stone-200 hover:border-stone-400'
                          }`}
                        >
                          <div className={active ? 'text-stone-300' : 'text-stone-500'}>
                            Hire: {formatINR(r.hire)}
                          </div>
                          <div className={active ? 'font-bold text-[#f4d06f]' : 'font-bold text-emerald-700'}>
                            Quote: {formatINR(r.quote)}
                          </div>
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Margin Lock Simulator + WhatsApp Bubble Preview */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-bold text-[#24211f]">
            10-Minute Margin Lock &amp; Day-0 Cashflow Waterfall
          </h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 text-xs">
            <div>
              <label className="mb-1 block font-semibold">Origin NCR Hub</label>
              <input
                value={originHub}
                onChange={(e) => setOriginHub(e.target.value)}
                className="w-full rounded-lg border border-stone-300 p-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Destination Hub</label>
              <select
                value={selectedLaneId}
                onChange={(e) => selectLaneOrVehicle(e.target.value, vehicleType)}
                className="w-full rounded-lg border border-stone-300 p-2"
              >
                {NCR_BENCHMARK_LANES.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.destination}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold">Container Category</label>
              <select
                value={vehicleType}
                onChange={(e) =>
                  selectLaneOrVehicle(selectedLaneId, e.target.value as VehicleType)
                }
                className="w-full rounded-lg border border-stone-300 p-2"
              >
                {FLEET_MATRIX.map((f) => (
                  <option key={f.type} value={f.type}>
                    {f.type} ({f.payload})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold">Placement SLA</label>
              <input
                value={placementTime}
                onChange={(e) => setPlacementTime(e.target.value)}
                className="w-full rounded-lg border border-stone-300 p-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Live Truck Hire (INR)</label>
              <input
                type="number"
                value={truckHire}
                onChange={(e) => setTruckHire(Number(e.target.value))}
                className="w-full rounded-lg border border-stone-300 p-2 font-mono font-bold"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Factory Quote (INR, 5% RCM)</label>
              <input
                type="number"
                value={clientQuote}
                onChange={(e) => setClientQuote(Number(e.target.value))}
                className="w-full rounded-lg border border-stone-300 p-2 font-mono font-bold"
              />
            </div>
          </div>

          {/* Visual Margin Gauge & Day-0 Cashflow Waterfall */}
          <div className="mt-5 rounded-xl bg-[#24211f] p-4 font-mono text-xs text-white">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <div className="text-[10px] text-stone-400">SPREAD</div>
                <div className="text-base font-extrabold text-[#f4d06f]">
                  {formatINR(spread)}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-stone-400">MARGIN %</div>
                <div
                  className={`text-base font-extrabold ${
                    marginPct >= 8 ? 'text-emerald-400' : 'text-[#e85d3f]'
                  }`}
                >
                  {marginPct.toFixed(2)}%
                </div>
              </div>
              <div>
                <div className="text-[10px] text-stone-400">DAY-0 80% IN</div>
                <div className="text-base font-bold text-white">{formatINR(advIn)}</div>
              </div>
              <div>
                <div className="text-[10px] text-stone-400">DAY-0 80% OUT</div>
                <div className="text-base font-bold text-stone-300">{formatINR(advOut)}</div>
              </div>
            </div>

            <div className="mt-4 space-y-2 border-t border-stone-800 pt-3">
              <div className="flex justify-between text-[11px]">
                <span className="text-stone-400">Margin Gauge (Target 7%–11%)</span>
                <span className={marginPct >= 8 ? 'text-emerald-400' : 'text-[#e85d3f]'}>
                  {marginPct >= 8 ? 'HEALTHY SPREAD' : 'BELOW 8% FLOOR'}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-stone-800">
                <div
                  className={`h-full transition-all ${
                    marginPct >= 8 ? 'bg-emerald-500' : 'bg-[#e85d3f]'
                  }`}
                  style={{ width: `${Math.min(100, Math.max(0, (marginPct / 15) * 100))}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] text-emerald-400">
                <span>Day-0 Gate-Out Cash Surplus:</span>
                <strong>
                  {day0Surplus >= 0 ? `+${formatINR(day0Surplus)}` : formatINR(day0Surplus)}
                </strong>
              </div>
            </div>
          </div>
        </div>

        {/* WhatsApp Chat Bubble Preview */}
        <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-bold text-[#24211f]">
              <MessageSquare className="h-4 w-4 text-emerald-600" />
              WhatsApp Sales &amp; Rate Quote Builder
            </h2>
            <div className="flex gap-1">
              {(
                [
                  ['quote', 'Spot Quote'],
                  ['intro', 'Cold Pitch'],
                  ['monthend', 'Month-End Rush'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setScriptTab(id)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                    scriptTab === id
                      ? 'bg-[#e85d3f] text-white'
                      : 'bg-stone-100 text-stone-700'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
            <input
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              placeholder="Factory Contact Name"
              className="rounded-lg border border-stone-300 p-2"
            />
            <input
              value={whatsappNo}
              onChange={(e) => setWhatsappNo(e.target.value)}
              placeholder="+919810112233"
              className="rounded-lg border border-stone-300 p-2 font-mono"
            />
          </div>

          {/* WhatsApp Bubble Container */}
          <div className="mt-3 rounded-xl border border-stone-200 bg-[#efeae2] p-3.5">
            <div className="max-h-60 overflow-y-auto whitespace-pre-wrap rounded-xl rounded-tl-none bg-[#d9fdd3] p-3 font-sans text-xs leading-relaxed text-[#111b21] shadow-sm">
              {scripts[scriptTab]}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={copyScript}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-3.5 py-2 text-xs font-bold hover:bg-stone-100"
            >
              <Copy className="h-3.5 w-3.5" /> Copy Message
            </button>
            <a
              href={formatWhatsAppUrl(whatsappNo, scripts[scriptTab])}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
            >
              <Send className="h-3.5 w-3.5" /> Send on WhatsApp
            </a>
          </div>
        </div>
      </div>

      {/* Industrial Hubs Map */}
      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <h2 className="flex items-center gap-2 text-sm font-bold text-[#24211f]">
          <MapPin className="h-4 w-4 text-[#e85d3f]" />
          Delhi NCR Priority Industrial Hubs (Field &amp; Calling Map)
        </h2>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {NCR_INDUSTRIAL_HUBS.map((h) => (
            <div
              key={h.zone}
              className="rounded-xl border border-stone-200 bg-stone-50 p-3.5 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#24211f]">{h.zone}</span>
                <span className="rounded bg-[#f4d06f] px-2 py-0.5 font-mono text-[10px] font-bold text-[#24211f]">
                  {h.bestWindow}
                </span>
              </div>
              <p className="mt-1 text-stone-700">{h.clusters}</p>
              <p className="mt-1 text-[11px] text-stone-500">
                Cargo: {h.cargo} | Ideal: <strong>{h.idealVehicles}</strong>
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

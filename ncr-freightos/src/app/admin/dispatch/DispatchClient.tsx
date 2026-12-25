'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Columns3,
  ExternalLink,
  FileText,
  Inbox,
  IndianRupee,
  LayoutList,
  MessageSquare,
  Plus,
  Search,
  Wallet,
} from 'lucide-react';
import {
  Client,
  FirmSettings,
  PaymentEventType,
  PaymentRail,
  QuoteLead,
  TripBundle,
  Vehicle,
} from '@/types/freight';
import { TEN_POINT_KYC_STEPS } from '@/lib/constants/rateCard';
import {
  checkOwnerTdsGuardrail,
  formatINR,
  formatWhatsAppUrl,
} from '@/lib/utils/compliance';
import { scanComplianceExpiries } from '@/lib/compliance/expiryScanner';
import {
  computeDetentionStatus,
  evaluateClientCreditGate,
} from '@/lib/utils/operations';
import {
  downloadLorryReceiptPdf,
  downloadRcmInvoicePdf,
} from '@/components/pdf/pdfDownload';
import { useToast } from '@/components/ui/ToastProvider';
import {
  KycStatusBadge,
  MarginBadge,
  PodStatusBadge,
} from '@/components/ui/StatusBadge';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { PhotoLightbox } from '@/components/ui/PhotoLightbox';

interface DispatchClientProps {
  initialBundles: TripBundle[];
  clients: Client[];
  vehicles: Vehicle[];
  firm: FirmSettings;
  initialLeads?: QuoteLead[];
}

type FilterKey =
  | 'all'
  | 'kyc_locked'
  | 'ready_imps'
  | 'in_transit'
  | 'pod_pending'
  | 'settled';

function countKycPassed(b: TripBundle): number {
  return TEN_POINT_KYC_STEPS.filter(
    (s) => b.trip.kyc_checklist?.[s.key]?.passed === true
  ).length;
}

export function DispatchClient({
  initialBundles,
  clients,
  vehicles,
  firm,
  initialLeads = [],
}: DispatchClientProps) {
  const { pushToast } = useToast();
  const [bundles, setBundles] = useState<TripBundle[]>(initialBundles);
  const [leads, setLeads] = useState<QuoteLead[]>(initialLeads);
  const [showLeadsInbox, setShowLeadsInbox] = useState(false);
  const [updatingLeadId, setUpdatingLeadId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterKey>('all');
  const [viewMode, setViewMode] = useState<'compact' | 'excel24'>('compact');
  const [drawerTripId, setDrawerTripId] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<{ src: string; label: string } | null>(
    null
  );

  const [showNewTrip, setShowNewTrip] = useState(false);
  const [paymentModalTrip, setPaymentModalTrip] = useState<TripBundle | null>(null);
  const [busy, setBusy] = useState(false);
  const [ledgerLoading, setLedgerLoading] = useState(false);

  // New trip form state
  const [clientId, setClientId] = useState(clients[0]?.id || '');
  const [vehicleId, setVehicleId] = useState(vehicles[0]?.id || '');
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [originHub, setOriginHub] = useState('Noida Sec-63, UP');
  const [destHub, setDestHub] = useState('Jaipur (VKI / Sitapura), RJ');
  const [goodsDesc, setGoodsDesc] = useState('Corrugated Cartons - Auto Parts');
  const [chargedWt, setChargedWt] = useState('5500');
  const [partyInv, setPartyInv] = useState('');
  const [ewayBill, setEwayBill] = useState('');
  const [boltSeal, setBoltSeal] = useState('');
  const [clientFreight, setClientFreight] = useState('22000');
  const [truckHire, setTruckHire] = useState('19500');
  const [adminCreditOverride, setAdminCreditOverride] = useState(false);
  const [waypointsDraft, setWaypointsDraft] = useState<
    Array<{ stop_type: 'PICKUP' | 'DROP'; location_name: string; city: string }>
  >([]);

  // Manual UTR modal state
  const [eventType, setEventType] = useState<PaymentEventType>('CLIENT_ADV_IN');
  const [payRail, setPayRail] = useState<PaymentRail>('MANUAL_NEFT_IMPS');
  const [payAmount, setPayAmount] = useState('');
  const [utrNo, setUtrNo] = useState('');
  const [etaDeliveries, setEtaDeliveries] = useState<Record<string, string>>({});

  // KPI aggregations
  const totalBilling = bundles.reduce(
    (s, b) => s + Number(b.financials.total_client_bill),
    0
  );
  const totalProfit = bundles.reduce(
    (s, b) => s + Number(b.financials.gross_profit),
    0
  );
  const totalClientIn = bundles.reduce(
    (s, b) =>
      s + Number(b.financials.client_adv_recd) + Number(b.financials.client_bal_recd),
    0
  );
  const totalClientPending = bundles.reduce(
    (s, b) => s + Math.max(0, Number(b.financials.client_pending)),
    0
  );
  const totalTruckPending = bundles.reduce(
    (s, b) => s + Math.max(0, Number(b.financials.truck_pending)),
    0
  );
  const netCashFlow = bundles.reduce(
    (s, b) => s + Number(b.financials.trip_cash_flow),
    0
  );
  const avgMargin = totalBilling > 0 ? (totalProfit / totalBilling) * 100 : 0;
  const collectionPct = totalBilling > 0 ? Math.min(100, (totalClientIn / totalBilling) * 100) : 0;
  const newLeadCount = leads.filter((l) => l.status === 'NEW').length;

  async function handleLeadStatusUpdate(
    leadId: string,
    status: QuoteLead['status']
  ): Promise<boolean> {
    setUpdatingLeadId(leadId);
    try {
      const res = await fetch('/api/leads', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: leadId, status }),
      });
      const json = await res.json();
      if (!res.ok) {
        pushToast(json.error || 'Failed to update lead status', 'error');
        return false;
      }
      setLeads((prev) => prev.map((l) => (l.id === leadId ? json.lead : l)));
      pushToast(`Lead marked ${status}`, 'success');
      return true;
    } catch {
      pushToast('Network error updating lead status', 'error');
      return false;
    } finally {
      setUpdatingLeadId(null);
    }
  }

  async function handleConvertLeadToTrip(lead: QuoteLead) {
    setOriginHub(lead.origin_hub || 'Noida Sec-63, UP');
    setDestHub(lead.destination_hub || 'Jaipur (VKI / Sitapura), RJ');
    if (lead.vehicle_type) {
      setGoodsDesc(`Industrial Cargo (${lead.vehicle_type}) — ${lead.company_name}`);
    }
    const matchedClient = clients.find((c) =>
      c.company_name.toLowerCase().includes(lead.company_name.toLowerCase().slice(0, 6))
    );
    if (matchedClient) {
      setClientId(matchedClient.id);
    }
    if (lead.status !== 'CONVERTED') {
      await handleLeadStatusUpdate(lead.id, 'CONVERTED');
    }
    setShowNewTrip(true);
  }

  const filteredBundles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bundles.filter((b) => {
      if (filter === 'kyc_locked' && b.trip.kyc_complete) return false;
      if (filter === 'ready_imps') {
        const reqAdv = Math.round(b.financials.truck_hire * 0.8);
        const ready =
          b.trip.kyc_complete &&
          b.financials.client_adv_recd >= reqAdv &&
          b.financials.truck_adv_paid === 0;
        if (!ready) return false;
      }
      if (filter === 'in_transit' && b.trip.pod_status !== 'In Transit') return false;
      if (
        filter === 'pod_pending' &&
        (b.trip.pod_status === 'Settled' || b.trip.pod_status === 'Digital POD')
      )
        return false;
      if (filter === 'settled' && b.trip.pod_status !== 'Settled') return false;

      if (!q) return true;
      return (
        b.trip.lr_number.toLowerCase().includes(q) ||
        b.client.company_name.toLowerCase().includes(q) ||
        b.trip.origin_hub.toLowerCase().includes(q) ||
        b.trip.destination_hub.toLowerCase().includes(q) ||
        (b.vehicle?.vehicle_number || '').toLowerCase().includes(q) ||
        (b.trip.bolt_seal_number || '').toLowerCase().includes(q)
      );
    });
  }, [bundles, filter, search]);

  const drawerBundle = useMemo(
    () => bundles.find((b) => b.trip.id === drawerTripId) || null,
    [bundles, drawerTripId]
  );

  const selectedVehicle = vehicles.find((v) => v.id === vehicleId);
  const selectedFleetCount = selectedVehicle
    ? vehicles.filter((v) =>
        selectedVehicle.fleet_id && v.fleet_id
          ? v.fleet_id === selectedVehicle.fleet_id
          : v.owner_pan === selectedVehicle.owner_pan
      ).length
    : undefined;
  const tdsCheck = selectedVehicle
    ? checkOwnerTdsGuardrail(
        selectedVehicle,
        Number(truckHire || 0),
        bundles,
        selectedFleetCount
      )
    : null;
  const selectedClient = clients.find((c) => c.id === clientId);
  const clientCreditGate = selectedClient
    ? evaluateClientCreditGate({
        client: selectedClient,
        bundles,
        newFreight: Number(clientFreight || 0),
      })
    : null;

  async function refreshBundles() {
    setLedgerLoading(true);
    try {
      const res = await fetch('/api/trips', { cache: 'no-store' });
      const data = (await res.json()) as { bundles?: TripBundle[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to refresh trip ledger');
      if (data.bundles) setBundles(data.bundles);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to refresh trip ledger', 'error');
    } finally {
      setLedgerLoading(false);
    }
  }

  async function handleCreateTrip(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch('/api/trips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: clientId,
          vehicle_id: vehicleId || null,
          driver_name: driverName,
          driver_phone: driverPhone,
          origin_hub: originHub,
          destination_hub: destHub,
          goods_description: goodsDesc,
          charged_weight_kg: Number(chargedWt || 0),
          party_invoice_no: partyInv || undefined,
          eway_bill_no: ewayBill || undefined,
          bolt_seal_number: boltSeal || undefined,
          client_freight: Number(clientFreight),
          truck_hire: Number(truckHire),
          admin_credit_override: adminCreditOverride,
          ...(waypointsDraft.filter((w) => w.location_name.trim().length >= 2).length > 0
            ? {
                waypoints: waypointsDraft
                  .filter((w) => w.location_name.trim().length >= 2)
                  .map((w) => ({
                    stop_type: w.stop_type,
                    location_name: w.location_name.trim(),
                    city: w.city.trim() || undefined,
                  })),
              }
            : {}),
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Failed to book trip');
      await refreshBundles();
      setShowNewTrip(false);
      setAdminCreditOverride(false);
      setWaypointsDraft([]);
      pushToast('Trip booked & linked to 80/20 margin ledger.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Error creating trip', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!paymentModalTrip) return;
    const amount = Number(payAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      pushToast('Enter a payment amount greater than zero', 'error');
      return;
    }
    if (!utrNo.trim()) {
      pushToast('Enter the bank UTR or reference number', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/trips/${paymentModalTrip.trip.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'record_payment',
          eventType,
          rail: payRail,
          amount: Number(payAmount),
          utrNumber: utrNo,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Failed to record payment');
      await refreshBundles();
      setPaymentModalTrip(null);
      setUtrNo('');
      setPayAmount('');
      pushToast('Bank UTR recorded & 80/20 cashflow updated.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Payment error', 'error');
    } finally {
      setBusy(false);
    }
  }

  const filterChips: Array<{ key: FilterKey; label: string }> = [
    { key: 'all', label: `All (${bundles.length})` },
    {
      key: 'kyc_locked',
      label: `KYC Locked (${bundles.filter((b) => !b.trip.kyc_complete).length})`,
    },
    {
      key: 'ready_imps',
      label: `Ready for 80% IMPS (${
        bundles.filter(
          (b) =>
            b.trip.kyc_complete &&
            b.financials.client_adv_recd >= Math.round(b.financials.truck_hire * 0.8) &&
            b.financials.truck_adv_paid === 0
        ).length
      })`,
    },
    { key: 'in_transit', label: 'In Transit' },
    { key: 'settled', label: 'Settled' },
  ];

  const complianceScan = useMemo(
    () =>
      scanComplianceExpiries({
        vehicles: [],
        trips: bundles.map((b) => b.trip),
      }),
    [bundles]
  );

  return (
    <div className="space-y-5">
      {complianceScan.expiringEwayBills.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
            <span>
              E-Way Bill Expiry Alert: {complianceScan.expiringEwayBills.length} active trip(s)
              {complianceScan.expiringEwayBills
                .slice(0, 3)
                .map((item) => ` ${item.lr_number} (${item.expired ? 'EXPIRED' : `${item.hoursRemaining}h left`})`)
                .join(',')}
            </span>
          </div>
          <span className="font-mono text-[11px] font-bold text-amber-800">
            Extend Part-B / EWB
          </span>
        </div>
      )}
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#24211f]">
            Dispatch Control Tower
          </h1>
          <p className="text-xs text-stone-600">
            Zero Working Capital Lock-Up • Click any trip row to inspect 10-Point KYC, UTRs, and
            dock photos.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setShowLeadsInbox((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold shadow-sm transition ${
              showLeadsInbox
                ? 'border-[#24211f] bg-[#24211f] text-[#f4d06f]'
                : 'border-stone-300 bg-white text-[#24211f] hover:bg-stone-100'
            }`}
          >
            <Inbox className="h-4 w-4" />
            Website Leads ({leads.length})
            {newLeadCount > 0 && (
              <span className="rounded-full bg-[#e85d3f] px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                {newLeadCount} NEW
              </span>
            )}
          </button>
          <a
            href="/api/reports/gstr1?month=all&format=b2b"
            className="rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-bold text-[#24211f] shadow-sm hover:bg-stone-100"
          >
            Export GSTR-1 B2B CSV
          </a>
          <button
            type="button"
            onClick={() => setShowNewTrip(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#e85d3f] px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#d14c30]"
          >
            <Plus className="h-4 w-4" /> New Trip / Book LR
          </button>
        </div>
      </div>

      {/* CAQM / GRAP Stage Active Advisory Banner */}
      {firm.grap_stage && firm.grap_stage !== 'NONE' && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-xs font-semibold ${
            firm.grap_stage === 'STAGE_3' || firm.grap_stage === 'STAGE_4'
              ? 'border-rose-300 bg-rose-50 text-rose-900'
              : 'border-amber-300 bg-amber-50 text-amber-900'
          }`}
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              Delhi NCR CAQM {firm.grap_stage.replace('_', ' ')} Active — verify BS-VI / CNG /
              LNG / EV emission class &amp; valid PUC before assigning vehicles to Delhi entry
              lanes.
            </span>
          </div>
          <Link
            href="/admin/masters#firm-settings"
            className="whitespace-nowrap rounded-lg border border-current px-2.5 py-1 text-[11px] font-bold hover:opacity-80"
          >
            Manage Stage
          </Link>
        </div>
      )}

      {/* KPI Strip with inline bars */}
      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-5">
        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase text-stone-500">
            Total Freight Billed
          </div>
          <div className="mt-1 font-mono text-xl font-extrabold text-[#24211f]">
            {formatINR(totalBilling)}
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-stone-100">
            <div
              className="h-full rounded-full bg-[#24211f]"
              style={{ width: `${collectionPct}%` }}
            />
          </div>
          <div className="mt-1 font-mono text-[10px] text-stone-500">
            {collectionPct.toFixed(0)}% Collected ({formatINR(totalClientIn)})
          </div>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase text-stone-500">
            <span>Gross Profit Spread</span>
            <MarginBadge marginPct={avgMargin} />
          </div>
          <div className="mt-1 font-mono text-xl font-extrabold text-emerald-700">
            {formatINR(totalProfit)}
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-stone-100">
            <div
              className="h-full rounded-full bg-emerald-600"
              style={{ width: `${Math.min(100, (avgMargin / 15) * 100)}%` }}
            />
          </div>
          <div className="mt-1 font-mono text-[10px] text-emerald-700">
            Target Spread: 7%–11% (Floor ≥ 8%)
          </div>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase text-stone-500">Client Pending</div>
          <div className="mt-1 font-mono text-xl font-extrabold text-[#e85d3f]">
            {formatINR(totalClientPending)}
          </div>
          <div className="mt-2 text-[11px] text-stone-500">
            20% POD &amp; Gate-Out receivables
          </div>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase text-stone-500">Truck Pending</div>
          <div className="mt-1 font-mono text-xl font-extrabold text-amber-700">
            {formatINR(totalTruckPending)}
          </div>
          <div className="mt-2 text-[11px] text-stone-500">
            Locked until KYC + Factory credit
          </div>
        </div>

        <div className="rounded-2xl border border-stone-800 bg-[#24211f] p-4 text-white shadow-sm">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-[#f4d06f]">
            <Wallet className="h-3.5 w-3.5" /> Net Cash-Flow Surplus
          </div>
          <div className="mt-1 font-mono text-xl font-extrabold text-white">
            {netCashFlow >= 0 ? `+${formatINR(netCashFlow)}` : formatINR(netCashFlow)}
          </div>
          <div className="mt-2 text-[11px] text-emerald-400">
            Zero working capital blocked (≥ ₹0)
          </div>
        </div>
      </div>

      {/* Website Quote & Vendor Packet Leads Inbox */}
      {showLeadsInbox && (
        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-3">
            <div className="flex items-center gap-2">
              <Inbox className="h-4 w-4 text-[#e85d3f]" />
              <h2 className="text-sm font-extrabold text-[#24211f]">
                Website Quote &amp; Vendor Packet Leads
              </h2>
              {newLeadCount > 0 && (
                <span className="rounded-full bg-[#e85d3f]/15 px-2 py-0.5 text-[11px] font-bold text-[#e85d3f]">
                  {newLeadCount} New
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowLeadsInbox(false)}
              className="text-xs font-bold text-stone-500 hover:text-[#24211f]"
            >
              Collapse
            </button>
          </div>

          {leads.length === 0 ? (
            <p className="py-4 text-xs text-stone-500">
              No public website quote or vendor packet inquiries yet.
            </p>
          ) : (
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              {leads.map((lead) => (
                <div
                  key={lead.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-stone-200 bg-stone-50 p-3.5 text-xs"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-extrabold text-[#24211f]">
                          {lead.company_name}
                        </div>
                        <div className="text-stone-600">
                          {lead.contact_name} • <span className="font-mono">{lead.phone_whatsapp}</span>
                        </div>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          lead.status === 'NEW'
                            ? 'bg-amber-100 text-amber-800'
                            : lead.status === 'QUOTED'
                              ? 'bg-sky-100 text-sky-800'
                              : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {lead.status}
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-stone-700">
                      <span className="rounded bg-white px-2 py-0.5 font-semibold border border-stone-200">
                        {lead.origin_hub} → {lead.destination_hub}
                      </span>
                      <span className="rounded bg-white px-2 py-0.5 font-semibold border border-stone-200">
                        {lead.vehicle_type}
                      </span>
                      <span className="rounded bg-[#24211f] px-2 py-0.5 text-[10px] font-bold text-[#f4d06f]">
                        {lead.request_type === 'VENDOR_PACKET' ? '5-Doc Packet' : 'Spot Quote'}
                      </span>
                    </div>

                    {lead.notes && (
                      <p className="mt-2 text-[11px] text-stone-600 line-clamp-2">
                        {lead.notes}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 pt-2.5">
                    <a
                      href={formatWhatsAppUrl(
                        lead.phone_whatsapp,
                        `Namaste ${lead.contact_name} ji, from ${firm.trade_name} Dispatch Desk regarding your ${lead.origin_hub} to ${lead.destination_hub} (${lead.vehicle_type}) inquiry.`
                      )}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                    >
                      <MessageSquare className="h-3.5 w-3.5" /> WhatsApp Reply
                    </a>

                    <div className="flex items-center gap-1.5">
                      {lead.status === 'NEW' && (
                        <button
                          type="button"
                          disabled={updatingLeadId === lead.id}
                          onClick={() => handleLeadStatusUpdate(lead.id, 'QUOTED')}
                          className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-[#24211f] hover:bg-stone-100 disabled:opacity-50"
                        >
                          Mark Quoted
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={updatingLeadId === lead.id}
                        onClick={() => handleConvertLeadToTrip(lead)}
                        className="rounded-lg bg-[#e85d3f] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#d14c30] disabled:opacity-50"
                      >
                        Convert to Trip
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Filter & View Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-white p-3.5 shadow-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          {filterChips.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => setFilter(c.key)}
              title={
                c.key === 'kyc_locked'
                  ? 'Trips that have not passed all 10 gate checks'
                  : c.key === 'ready_imps'
                    ? 'KYC complete, 80% client advance received, and truck advance not yet paid'
                    : undefined
              }
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                filter === c.key
                  ? 'bg-[#24211f] text-[#f4d06f]'
                  : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-stone-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search LR, factory, truck, seal..."
              className="w-56 rounded-lg border border-stone-300 py-1.5 pl-8 pr-3 text-xs focus:border-[#e85d3f] focus:outline-none"
            />
          </div>

          <div className="flex rounded-lg border border-stone-300 bg-stone-100 p-0.5 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setViewMode('compact')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 ${
                viewMode === 'compact' ? 'bg-white text-[#24211f] shadow-sm' : 'text-stone-500'
              }`}
            >
              <LayoutList className="h-3.5 w-3.5" /> Control View
            </button>
            <button
              type="button"
              onClick={() => setViewMode('excel24')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 ${
                viewMode === 'excel24' ? 'bg-white text-[#24211f] shadow-sm' : 'text-stone-500'
              }`}
            >
              <Columns3 className="h-3.5 w-3.5" /> 24-Col Ledger
            </button>
          </div>
        </div>
      </div>

      {/* Ledger Table */}
      <div className="rounded-2xl border border-stone-200 bg-white shadow-sm overflow-hidden">
        {ledgerLoading ? (
          <div className="p-6 text-sm text-stone-500" role="status" aria-live="polite">
            Refreshing trip ledger...
          </div>
        ) : filteredBundles.length === 0 ? (
          <div className="p-8 text-center">
            <div className="text-sm font-bold text-[#24211f]">No trips match this view</div>
            <p className="mt-1 text-xs text-stone-500">
              Clear the search or choose another dispatch status.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setFilter('all');
              }}
              className="mt-3 min-h-11 rounded-lg border border-stone-300 px-4 text-xs font-bold"
            >
              Clear filters
            </button>
          </div>
        ) : (
          <>
            <div className="space-y-3 p-3 md:hidden">
              {filteredBundles.map((b) => (
                <article key={b.trip.id} className="rounded-xl border border-stone-200 bg-white p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-mono text-sm font-extrabold text-[#24211f]">
                        {b.trip.lr_number}
                      </div>
                      <div className="mt-0.5 text-xs text-stone-500">{b.trip.trip_date}</div>
                    </div>
                    <PodStatusBadge status={b.trip.pod_status} />
                  </div>
                  <div className="mt-3 text-xs">
                    <div className="font-bold text-[#24211f]">{b.client.company_name}</div>
                    <div className="mt-0.5 text-stone-600">
                      {b.trip.origin_hub} → {b.trip.destination_hub}
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-stone-200 pt-3">
                    <KycStatusBadge
                      complete={b.trip.kyc_complete}
                      passedCount={countKycPassed(b)}
                    />
                    <div className="text-right">
                      <div className="font-mono text-xs font-bold text-emerald-700">
                        {formatINR(b.financials.gross_profit)}
                      </div>
                      <MarginBadge marginPct={b.financials.margin_pct} />
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setDrawerTripId(b.trip.id)}
                      className="min-h-11 rounded-lg bg-[#e85d3f] px-3 text-xs font-bold text-white"
                    >
                      Inspect Trip
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPaymentModalTrip(b);
                        setPayAmount(String(Math.round(b.financials.total_client_bill * 0.8)));
                      }}
                      className="min-h-11 rounded-lg border border-stone-300 px-3 text-xs font-bold"
                    >
                      Record UTR
                    </button>
                  </div>
                </article>
              ))}
            </div>
            <div className="hidden md:block">
        {viewMode === 'compact' ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-left text-xs">
              <thead className="border-b border-stone-200 bg-stone-50 font-mono text-[11px] uppercase text-stone-500">
                <tr>
                  <th className="px-4 py-3">LR &amp; Date</th>
                  <th className="px-4 py-3">Client &amp; Corridor</th>
                  <th className="px-4 py-3">Container &amp; Seal</th>
                  <th className="px-4 py-3">Gate KYC</th>
                  <th className="px-4 py-3">80/20 Cashflow</th>
                  <th className="px-4 py-3 text-right">Spread</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Quick Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200">
                {filteredBundles.map((b) => {
                  const f = b.financials;
                  const passedCount = countKycPassed(b);
                  const clientPct =
                    f.total_client_bill > 0
                      ? Math.min(
                          100,
                          ((f.client_adv_recd + f.client_bal_recd) / f.total_client_bill) * 100
                        )
                      : 0;
                  const truckPct =
                    f.total_truck_pay > 0
                      ? Math.min(
                          100,
                          ((f.truck_adv_paid + f.truck_bal_paid) / f.total_truck_pay) * 100
                        )
                      : 0;

                  return (
                    <tr
                      key={b.trip.id}
                      onClick={() => setDrawerTripId(b.trip.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          setDrawerTripId(b.trip.id);
                        }
                      }}
                      className="cursor-pointer transition hover:bg-amber-50/40 focus:outline-none focus-visible:bg-amber-50"
                    >
                      <td className="px-4 py-3.5">
                        <div className="font-mono font-extrabold text-[#24211f]">
                          {b.trip.lr_number}
                        </div>
                        <div className="font-mono text-[11px] text-stone-500">
                          {b.trip.trip_date}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-bold text-[#24211f]">
                          {b.client.company_name}
                        </div>
                        <div className="text-[11px] text-stone-600">
                          {b.trip.origin_hub} → {b.trip.destination_hub}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-mono font-bold">
                          {b.vehicle?.vehicle_number || 'Unassigned'}
                        </div>
                        <div className="text-[11px] text-stone-500">
                          {b.vehicle?.vehicle_type || '-'} •{' '}
                          <span className="font-mono">{b.trip.bolt_seal_number || 'No Seal'}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <KycStatusBadge
                          complete={b.trip.kyc_complete}
                          passedCount={passedCount}
                        />
                      </td>
                      <td className="px-4 py-3.5 min-w-[170px]">
                        <div className="flex justify-between font-mono text-[10px]">
                          <span className="text-emerald-700">
                            In: {formatINR(f.client_adv_recd + f.client_bal_recd)}
                          </span>
                          <span className="text-stone-500">/{formatINR(f.total_client_bill)}</span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-stone-100">
                          <div
                            className="h-full bg-emerald-600"
                            style={{ width: `${clientPct}%` }}
                          />
                        </div>
                        <div className="mt-1 flex justify-between font-mono text-[10px]">
                          <span className="text-amber-700">
                            Out: {formatINR(f.truck_adv_paid + f.truck_bal_paid)}
                          </span>
                          <span className="text-stone-500">/{formatINR(f.total_truck_pay)}</span>
                        </div>
                        <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-stone-100">
                          <div
                            className="h-full bg-[#e85d3f]"
                            style={{ width: `${truckPct}%` }}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono">
                        <div className="font-extrabold text-emerald-700">
                          {formatINR(f.gross_profit)}
                        </div>
                        <div className="mt-0.5">
                          <MarginBadge marginPct={f.margin_pct} />
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <PodStatusBadge status={b.trip.pod_status} />
                      </td>
                      <td
                        className="px-4 py-3.5 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDrawerTripId(b.trip.id)}
                            className="min-h-11 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-[11px] font-bold hover:bg-stone-100"
                          >
                            Inspect
                          </button>
                          <Link
                            href={`/admin/kyc/${b.trip.id}`}
                            className="rounded-lg bg-[#24211f] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-stone-700"
                          >
                            Gate KYC
                          </Link>
                          <button
                            type="button"
                            onClick={() => {
                              setPaymentModalTrip(b);
                              setPayAmount(
                                String(Math.round(b.financials.total_client_bill * 0.8))
                              );
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-[11px] font-bold hover:bg-stone-100"
                          >
                            <IndianRupee className="h-3 w-3" /> UTR
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[2050px] text-left font-mono text-[11px]">
              <thead className="border-b border-stone-200 bg-stone-100 text-[10px] uppercase text-stone-600">
                <tr>
                  {[
                    'A: Date',
                    'B: LR_No',
                    'C: Client_Name',
                    'D: Route',
                    'E: Vehicle_Type',
                    'F: Vehicle_No',
                    'G: Bolt_Seal',
                    'H: Owner_Vendor',
                    'I: Client_Freight',
                    'J: Client_Halt',
                    'K: Total_Client_Bill',
                    'L: Truck_Hire',
                    'M: Truck_Halt',
                    'N: Total_Truck_Pay',
                    'O: Gross_Profit',
                    'P: Margin_%',
                    'Q: Client_Adv_Recd',
                    'R: Client_Bal_Recd',
                    'S: Client_Pending',
                    'T: Truck_Adv_Paid',
                    'U: Truck_Bal_Paid',
                    'V: Truck_Pending',
                    'W: Trip_Cash_Flow',
                    'X: POD_Status',
                  ].map((col, index) => (
                    <th
                      key={col}
                      className={`whitespace-nowrap px-3 py-2.5 ${
                        index === 0
                          ? 'sticky left-0 z-20 bg-stone-100'
                          : index === 1
                            ? 'sticky left-[92px] z-20 bg-stone-100'
                            : ''
                      }`}
                    >
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200">
                {filteredBundles.map((b) => {
                  const f = b.financials;
                  return (
                    <tr
                      key={b.trip.id}
                      onClick={() => setDrawerTripId(b.trip.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          setDrawerTripId(b.trip.id);
                        }
                      }}
                      className="cursor-pointer hover:bg-amber-50/40 focus:outline-none focus-visible:bg-amber-50"
                    >
                      <td className="sticky left-0 z-10 bg-white px-3 py-2.5">
                        {b.trip.trip_date}
                      </td>
                      <td className="sticky left-[92px] z-10 bg-white px-3 py-2.5 font-bold">
                        {b.trip.lr_number}
                      </td>
                      <td className="px-3 py-2.5 font-sans font-semibold">
                        {b.client.company_name}
                      </td>
                      <td className="px-3 py-2.5 font-sans">
                        {b.trip.origin_hub} → {b.trip.destination_hub}
                      </td>
                      <td className="px-3 py-2.5">{b.vehicle?.vehicle_type || '-'}</td>
                      <td className="px-3 py-2.5">{b.vehicle?.vehicle_number || '-'}</td>
                      <td className="px-3 py-2.5">{b.trip.bolt_seal_number || '-'}</td>
                      <td className="px-3 py-2.5 font-sans">
                        {b.vehicle?.owner_name || '-'}
                      </td>
                      <td className="px-3 py-2.5">{formatINR(f.client_freight)}</td>
                      <td className="px-3 py-2.5">{formatINR(f.client_halting)}</td>
                      <td className="px-3 py-2.5 font-bold">
                        {formatINR(f.total_client_bill)}
                      </td>
                      <td className="px-3 py-2.5">{formatINR(f.truck_hire)}</td>
                      <td className="px-3 py-2.5">{formatINR(f.truck_halting)}</td>
                      <td className="px-3 py-2.5 font-bold">
                        {formatINR(f.total_truck_pay)}
                      </td>
                      <td className="px-3 py-2.5 font-bold text-emerald-700">
                        {formatINR(f.gross_profit)}
                      </td>
                      <td className="px-3 py-2.5">{f.margin_pct.toFixed(2)}%</td>
                      <td className="px-3 py-2.5">{formatINR(f.client_adv_recd)}</td>
                      <td className="px-3 py-2.5">{formatINR(f.client_bal_recd)}</td>
                      <td className="px-3 py-2.5 text-[#e85d3f]">
                        {formatINR(f.client_pending)}
                      </td>
                      <td className="px-3 py-2.5">{formatINR(f.truck_adv_paid)}</td>
                      <td className="px-3 py-2.5">{formatINR(f.truck_bal_paid)}</td>
                      <td className="px-3 py-2.5 text-amber-700">
                        {formatINR(f.truck_pending)}
                      </td>
                      <td className="px-3 py-2.5 font-bold text-emerald-700">
                        {formatINR(f.trip_cash_flow)}
                      </td>
                      <td className="px-3 py-2.5">{b.trip.pod_status}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
            </div>
          </>
        )}
      </div>

      {/* Trip Quick-Inspect Slide-Over Drawer */}
      <SlideOverDrawer
        open={Boolean(drawerBundle)}
        title={drawerBundle ? `${drawerBundle.trip.lr_number} — Trip Inspector` : ''}
        subtitle={
          drawerBundle
            ? `${drawerBundle.client.company_name} • ${drawerBundle.trip.origin_hub} → ${drawerBundle.trip.destination_hub}`
            : ''
        }
        onClose={() => setDrawerTripId(null)}
      >
        {drawerBundle && (
          <div className="space-y-5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <PodStatusBadge status={drawerBundle.trip.pod_status} />
                <KycStatusBadge
                  complete={drawerBundle.trip.kyc_complete}
                  passedCount={countKycPassed(drawerBundle)}
                />
              </div>
              <MarginBadge marginPct={drawerBundle.financials.margin_pct} />
            </div>

            {(drawerBundle.trip.reported_at || drawerBundle.trip.pod_otp_code || drawerBundle.trip.pod_otp_verified_at) && (
              <div className="flex flex-wrap items-center gap-2">
                {drawerBundle.trip.pod_otp_verified_at ? (
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-mono text-[10px] font-bold text-emerald-800">
                    e-POD OTP Verified
                  </span>
                ) : drawerBundle.trip.pod_otp_code ? (
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-mono text-[10px] font-bold text-amber-900">
                    e-POD OTP Pending ({drawerBundle.trip.pod_otp_attempts || 0}/5)
                  </span>
                ) : null}
                {drawerBundle.trip.reported_at && (() => {
                  const det = computeDetentionStatus({
                    reportedAt: drawerBundle.trip.reported_at,
                    unloadedAt: drawerBundle.trip.unloaded_at,
                    freeHours: drawerBundle.trip.detention_free_hours ?? firm.detention_free_hours_default ?? 24,
                  });
                  return (
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                        det.state === 'DETENTION_ACTIVE'
                          ? 'bg-rose-100 text-rose-800'
                          : det.state === 'CLOSED'
                            ? 'bg-stone-200 text-stone-700'
                            : 'bg-sky-100 text-sky-800'
                      }`}
                    >
                      {det.state === 'DETENTION_ACTIVE'
                        ? `Detention: ${det.billableHours}h (${det.billableDays}d)`
                        : det.state === 'CLOSED'
                          ? `Gate wait: ${det.elapsedHours}h`
                          : `Free wait: ${det.remainingFreeHours}h left`}
                    </span>
                  );
                })()}
              </div>
            )}

            {/* Action Grid */}
            <div className="grid grid-cols-2 gap-2">
              <Link
                href={`/admin/kyc/${drawerBundle.trip.id}`}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-[#e85d3f] py-2.5 font-bold text-white hover:bg-[#d14c30]"
              >
                Open 10-Pt Gate KYC &amp; Pay <ExternalLink className="h-3.5 w-3.5" />
              </Link>
              <button
                type="button"
                onClick={() => {
                  setPaymentModalTrip(drawerBundle);
                  setPayAmount(
                    String(Math.round(drawerBundle.financials.total_client_bill * 0.8))
                  );
                }}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-[#24211f] py-2.5 font-bold text-white"
              >
                <IndianRupee className="h-3.5 w-3.5 text-[#f4d06f]" /> Record Bank UTR
              </button>
              <button
                type="button"
                onClick={() => downloadLorryReceiptPdf(drawerBundle, firm, true)}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-stone-300 py-2 font-bold hover:bg-stone-100"
              >
                <FileText className="h-3.5 w-3.5 text-[#e85d3f]" /> 4-Copy LR PDF
              </button>
              <button
                type="button"
                onClick={() => downloadRcmInvoicePdf(drawerBundle, firm)}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-stone-300 py-2 font-bold hover:bg-stone-100"
              >
                <FileText className="h-3.5 w-3.5 text-[#24211f]" /> 5% RCM Invoice PDF
              </button>
            </div>

            <div className="rounded-xl border border-stone-200 p-4">
              <div className="font-bold text-[#24211f]">Expected Delivery & Notification</div>
              <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                <input
                  type="datetime-local"
                  value={
                    etaDeliveries[drawerBundle.trip.id] ??
                    (drawerBundle.trip.expected_delivery_at
                      ? new Date(drawerBundle.trip.expected_delivery_at).toISOString().slice(0, 16)
                      : '')
                  }
                  onChange={(e) =>
                    setEtaDeliveries((prev) => ({
                      ...prev,
                      [drawerBundle.trip.id]: e.target.value,
                    }))
                  }
                  className="min-h-11 flex-1 rounded-lg border border-stone-300 px-3 py-2"
                  aria-label="Expected delivery time"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const value =
                      etaDeliveries[drawerBundle.trip.id] ??
                      (drawerBundle.trip.expected_delivery_at
                        ? new Date(drawerBundle.trip.expected_delivery_at).toISOString().slice(0, 16)
                        : '');
                    if (!value) {
                      pushToast('Set an expected delivery time first', 'error');
                      return;
                    }
                    const res = await fetch(`/api/trips/${drawerBundle.trip.id}`, {
                      method: 'PATCH',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        action: 'update_eta',
                        expectedDeliveryAt: new Date(value).toISOString(),
                      }),
                    });
                    if (!res.ok) {
                      pushToast('Could not update expected delivery time', 'error');
                      return;
                    }
                    await refreshBundles();
                    pushToast('Expected delivery time updated', 'success');
                  }}
                  className="min-h-11 rounded-lg bg-[#24211f] px-4 font-bold text-white"
                >
                  Save ETA
                </button>
                {(etaDeliveries[drawerBundle.trip.id] || drawerBundle.trip.expected_delivery_at) && (
                  <a
                    href={formatWhatsAppUrl(
                      drawerBundle.client.dispatch_whatsapp,
                      `LR ${drawerBundle.trip.lr_number}: expected delivery updated to ${new Date(
                        etaDeliveries[drawerBundle.trip.id] || drawerBundle.trip.expected_delivery_at!
                      ).toLocaleString('en-IN')}. Route: ${drawerBundle.trip.origin_hub} to ${drawerBundle.trip.destination_hub}.`
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="min-h-11 inline-flex items-center justify-center rounded-lg border border-emerald-300 bg-emerald-50 px-4 font-bold text-emerald-800"
                  >
                    Notify Client
                  </a>
                )}
              </div>
              {drawerBundle.trip.expected_delivery_at && (
                <p className="mt-2 font-mono text-[11px] text-stone-500">
                  Source: {drawerBundle.trip.eta_source === 'GPS_ESTIMATE' ? 'GPS Estimate' : 'Manual Dispatch ETA'}
                  {drawerBundle.trip.eta_updated_at
                    ? ` · Updated ${new Date(drawerBundle.trip.eta_updated_at).toLocaleString('en-IN')}`
                    : ''}
                </p>
              )}
            </div>

            {/* 80/20 Financials Summary */}
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 font-mono">
              <div className="mb-2 font-sans text-xs font-bold text-[#24211f]">
                80/20 Cashflow &amp; Spread
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div>Client Bill: {formatINR(drawerBundle.financials.total_client_bill)}</div>
                <div>Truck Pay: {formatINR(drawerBundle.financials.total_truck_pay)}</div>
                <div className="text-emerald-700 font-bold">
                  Client Recd:{' '}
                  {formatINR(
                    drawerBundle.financials.client_adv_recd +
                      drawerBundle.financials.client_bal_recd
                  )}
                </div>
                <div className="text-amber-700 font-bold">
                  Truck Paid:{' '}
                  {formatINR(
                    drawerBundle.financials.truck_adv_paid +
                      drawerBundle.financials.truck_bal_paid
                  )}
                </div>
                <div className="text-[#e85d3f]">
                  Client Pend: {formatINR(drawerBundle.financials.client_pending)}
                </div>
                <div className="text-emerald-700 font-bold">
                  Net Cashflow: {formatINR(drawerBundle.financials.trip_cash_flow)}
                </div>
              </div>
            </div>

            {/* Driver & Seal */}
            <div className="rounded-xl border border-stone-200 p-4">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#24211f]">Vehicle &amp; Security</span>
                <Link
                  href={`/driver/trip/${drawerBundle.trip.id}`}
                  className="inline-flex items-center gap-1 rounded bg-[#f4d06f] px-2 py-1 font-mono text-[10px] font-bold text-[#24211f]"
                >
                  <Camera className="h-3 w-3" /> Driver PWA Link
                </Link>
              </div>
              <div className="mt-2 space-y-1 text-stone-600">
                <div>
                  Vehicle: <strong>{drawerBundle.vehicle?.vehicle_number || 'Unassigned'}</strong> (
                  {drawerBundle.vehicle?.vehicle_type || '-'})
                </div>
                <div>
                  Driver: {drawerBundle.trip.driver_name} ({drawerBundle.trip.driver_phone})
                </div>
                <div>
                  Bolt Seal:{' '}
                  <span className="font-mono font-bold text-[#24211f]">
                    {drawerBundle.trip.bolt_seal_number || 'Pending'}
                  </span>{' '}
                  • EWB:{' '}
                  <span className="font-mono">
                    {drawerBundle.trip.eway_bill_no || 'Part-B Pending'}
                  </span>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2">
                {[
                  ['Empty', drawerBundle.trip.empty_photo_url],
                  ['Seal', drawerBundle.trip.seal_photo_url],
                  ['POD', drawerBundle.trip.pod_photo_url],
                ]
                  .filter(([, url]) => Boolean(url))
                  .map(([lbl, url]) => (
                    <button
                      key={lbl}
                      type="button"
                      onClick={() => setLightbox({ src: url!, label: lbl! })}
                      className="overflow-hidden rounded-lg border border-stone-200 text-left"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={url!} alt={lbl!} className="h-20 w-full object-cover" />
                      <div className="bg-stone-100 px-2 py-0.5 text-[10px] font-bold">{lbl}</div>
                    </button>
                  ))}
              </div>
            </div>

            {/* Multi-Stop Waypoints */}
            {(drawerBundle.waypoints?.length || 0) > 0 && (
              <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5">
                <div className="mb-2 font-bold text-[#24211f]">
                  Multi-Stop Route ({drawerBundle.waypoints!.length} stops)
                </div>
                <div className="space-y-1.5">
                  {drawerBundle.waypoints!.map((wp) => (
                    <div
                      key={wp.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-[11px]"
                    >
                      <div>
                        <span className="mr-1.5 rounded bg-stone-200 px-1.5 py-0.5 font-mono text-[10px] font-bold">
                          #{wp.seq_order} {wp.stop_type}
                        </span>
                        <span className="font-semibold text-[#24211f]">{wp.location_name}</span>
                        {wp.city ? <span className="text-stone-500"> ({wp.city})</span> : null}
                      </div>
                      <span className="font-mono text-[10px] text-stone-600">
                        {wp.departed_at
                          ? 'Departed ✓'
                          : wp.arrived_at
                            ? 'Arrived'
                            : 'Pending'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* UTR Timeline */}
            <div>
              <div className="mb-2 font-bold text-[#24211f]">UTR Audit Timeline</div>
              {drawerBundle.payment_events.length === 0 ? (
                <div className="rounded-xl border border-dashed border-stone-300 p-3 text-stone-500">
                  No bank UTRs recorded yet.
                </div>
              ) : (
                <div className="space-y-2">
                  {drawerBundle.payment_events.map((ev) => (
                    <div
                      key={ev.id}
                      className="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 font-mono text-[11px]"
                    >
                      <div>
                        <div className="font-bold text-[#24211f]">{ev.event_type}</div>
                        <div className="text-[10px] text-stone-500">
                          {ev.rail} • UTR: {ev.utr_number || '-'}
                        </div>
                      </div>
                      <span className="font-bold text-emerald-700">
                        {formatINR(ev.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </SlideOverDrawer>

      {/* New Trip Modal */}
      {showNewTrip && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-stone-200 bg-white p-6 shadow-md">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <h3 className="text-lg font-bold text-[#24211f]">
                Book New Spot Trip &amp; Lock 80/20 Margin
              </h3>
              <button
                type="button"
                onClick={() => setShowNewTrip(false)}
                className="text-xs font-bold text-stone-500 hover:text-black"
              >
                CLOSE
              </button>
            </div>

            <form onSubmit={handleCreateTrip} className="mt-4 space-y-3 text-xs">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold">Factory Client</label>
                  <select
                    value={clientId}
                    onChange={(e) => setClientId(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 p-2"
                  >
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.company_name} ({c.gstin})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Verified Container Truck</label>
                  <select
                    value={vehicleId}
                    onChange={(e) => setVehicleId(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 p-2"
                  >
                    <option value="">Unassigned (Post to Partner Load Board)</option>
                    {vehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.vehicle_number} — {v.vehicle_type} ({v.owner_name})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {tdsCheck?.requiresDeclaration && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-900">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{tdsCheck.warningMessage}</span>
                </div>
              )}

              {clientCreditGate && !clientCreditGate.allowed && (
                <div className="space-y-2 rounded-xl border border-rose-300 bg-rose-50 p-3 text-rose-900">
                  <div className="flex items-start gap-2 font-semibold">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
                    <span>{clientCreditGate.reasons.join(' ')}</span>
                  </div>
                  <label className="flex items-center gap-2 text-[11px] font-bold">
                    <input
                      type="checkbox"
                      checked={adminCreditOverride}
                      onChange={(e) => setAdminCreditOverride(e.target.checked)}
                      className="accent-[#e85d3f]"
                    />
                    Admin Credit Override (allow booking despite credit hold / overdue / limit)
                  </label>
                </div>
              )}

              {clientCreditGate && clientCreditGate.allowed && clientCreditGate.warnings.length > 0 && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-900">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{clientCreditGate.warnings.join(' ')}</span>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold">Driver Name</label>
                  <input
                    required
                    value={driverName}
                    onChange={(e) => setDriverName(e.target.value)}
                    placeholder="e.g. Ramesh Kumar"
                    className="w-full rounded-lg border border-stone-300 p-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Driver Mobile</label>
                  <input
                    required
                    value={driverPhone}
                    onChange={(e) => setDriverPhone(e.target.value)}
                    placeholder="+919958112233"
                    className="w-full rounded-lg border border-stone-300 p-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Origin Hub</label>
                  <input
                    required
                    value={originHub}
                    onChange={(e) => setOriginHub(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 p-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Destination Hub</label>
                  <input
                    required
                    value={destHub}
                    onChange={(e) => setDestHub(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 p-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Cargo Description</label>
                  <input
                    value={goodsDesc}
                    onChange={(e) => setGoodsDesc(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 p-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Charged Weight (Kg)</label>
                  <input
                    type="number"
                    value={chargedWt}
                    onChange={(e) => setChargedWt(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 p-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Party Invoice No.</label>
                  <input
                    value={partyInv}
                    onChange={(e) => setPartyInv(e.target.value)}
                    placeholder="INV-2026-..."
                    className="w-full rounded-lg border border-stone-300 p-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">E-Way Bill No. / Bolt Seal</label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={ewayBill}
                      onChange={(e) => setEwayBill(e.target.value)}
                      placeholder="EWB No."
                      className="rounded-lg border border-stone-300 p-2 font-mono"
                    />
                    <input
                      value={boltSeal}
                      onChange={(e) => setBoltSeal(e.target.value.toUpperCase())}
                      placeholder="SEAL-XXXX"
                      className="rounded-lg border border-stone-300 p-2 font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block font-semibold">
                    Client Freight Billing (INR, 5% RCM)
                  </label>
                  <input
                    type="number"
                    required
                    value={clientFreight}
                    onChange={(e) => setClientFreight(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 p-2 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Agreed Truck Hire (INR)</label>
                  <input
                    type="number"
                    required
                    value={truckHire}
                    onChange={(e) => setTruckHire(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 p-2 font-mono font-bold"
                  />
                </div>
              </div>

              <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#24211f]">
                    Multi-Stop Waypoints (Optional)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setWaypointsDraft((prev) =>
                        prev.length >= 10
                          ? prev
                          : [...prev, { stop_type: 'DROP', location_name: '', city: '' }]
                      )
                    }
                    className="rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-bold text-[#24211f] hover:bg-stone-100"
                  >
                    + Add Stop
                  </button>
                </div>
                {waypointsDraft.length > 0 && (
                  <div className="mt-2 space-y-2">
                    {waypointsDraft.map((wp, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-1.5">
                        <select
                          value={wp.stop_type}
                          onChange={(e) =>
                            setWaypointsDraft((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, stop_type: e.target.value as 'PICKUP' | 'DROP' }
                                  : item
                              )
                            )
                          }
                          className="col-span-3 rounded-lg border border-stone-300 bg-white p-1.5 text-[11px] font-bold"
                        >
                          <option value="PICKUP">PICKUP</option>
                          <option value="DROP">DROP</option>
                        </select>
                        <input
                          placeholder="Stop / Plant Name"
                          value={wp.location_name}
                          onChange={(e) =>
                            setWaypointsDraft((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, location_name: e.target.value } : item
                              )
                            )
                          }
                          className="col-span-5 rounded-lg border border-stone-300 bg-white p-1.5 text-[11px]"
                        />
                        <input
                          placeholder="City"
                          value={wp.city}
                          onChange={(e) =>
                            setWaypointsDraft((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, city: e.target.value } : item
                              )
                            )
                          }
                          className="col-span-3 rounded-lg border border-stone-300 bg-white p-1.5 text-[11px]"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setWaypointsDraft((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="col-span-1 rounded-lg border border-stone-300 bg-white text-[11px] font-bold text-rose-600"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between rounded-xl bg-stone-100 p-3 font-mono">
                <span>
                  Spread:{' '}
                  <strong>
                    {formatINR(Number(clientFreight || 0) - Number(truckHire || 0))}
                  </strong>
                </span>
                <span>
                  Margin:{' '}
                  <strong>
                    {Number(clientFreight) > 0
                      ? (
                          ((Number(clientFreight) - Number(truckHire)) /
                            Number(clientFreight)) *
                          100
                        ).toFixed(2)
                      : '0.00'}
                    %
                  </strong>
                </span>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewTrip(false)}
                  className="rounded-lg border border-stone-300 px-4 py-2 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    busy || Boolean(clientCreditGate && !clientCreditGate.allowed && !adminCreditOverride)
                  }
                  className="rounded-lg bg-[#e85d3f] px-5 py-2 font-bold text-white hover:bg-[#d14c30] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busy ? 'Booking...' : 'Create Trip & Generate LR'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manual UTR Payment Modal */}
      {paymentModalTrip && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-md">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <h3 className="flex items-center gap-2 text-base font-bold text-[#24211f]">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Log Bank UTR ({paymentModalTrip.trip.lr_number})
              </h3>
              <button
                type="button"
                onClick={() => setPaymentModalTrip(null)}
                className="text-xs font-bold text-stone-500"
              >
                CLOSE
              </button>
            </div>
            <form onSubmit={handleRecordPayment} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-semibold">Payment Event</label>
                <select
                  value={eventType}
                  onChange={(e) => setEventType(e.target.value as PaymentEventType)}
                  className="w-full rounded-lg border border-stone-300 p-2"
                >
                  <option value="CLIENT_ADV_IN">Client 80% Advance IN</option>
                  <option value="CLIENT_BAL_IN">Client 20% Balance IN (Post-POD)</option>
                  <option value="TRUCK_ADV_OUT">Truck Owner 80% Advance OUT</option>
                  <option value="TRUCK_BAL_OUT">Truck Owner 20% Balance OUT</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold">Bank Rail</label>
                <select
                  value={payRail}
                  onChange={(e) => setPayRail(e.target.value as PaymentRail)}
                  className="w-full rounded-lg border border-stone-300 p-2"
                >
                  <option value="MANUAL_NEFT_IMPS">Manual Current A/C NEFT/IMPS</option>
                  <option value="MANUAL_UPI">Manual Current A/C UPI</option>
                  <option value="CASHFREE_VA">Cashfree AutoCollect VA</option>
                  <option value="CASHFREE_IMPS">Cashfree Payouts IMPS</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold">Amount (INR)</label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 p-2 font-mono font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Bank UTR / Reference Number</label>
                <input
                  required
                  value={utrNo}
                  onChange={(e) => setUtrNo(e.target.value.toUpperCase())}
                  placeholder="e.g. HDFCR5202612130012"
                  className="w-full rounded-lg border border-stone-300 p-2 font-mono"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPaymentModalTrip(null)}
                  className="rounded-lg border border-stone-300 px-4 py-2 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-[#24211f] px-5 py-2 font-bold text-white"
                >
                  {busy ? 'Saving...' : 'Save UTR Event'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <PhotoLightbox
        src={lightbox?.src || null}
        label={lightbox?.label || ''}
        onClose={() => setLightbox(null)}
      />
    </div>
  );
}

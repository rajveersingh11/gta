'use client';

import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Lock, ShieldCheck } from 'lucide-react';
import { TEN_POINT_KYC_STEPS } from '@/lib/constants/rateCard';
import { KycChecklistState, KycStepKey } from '@/types/freight';

interface GateChecklistProps {
  checklist: Partial<KycChecklistState>;
  boltSealNumber: string;
  ewayBillNo: string;
  kycComplete: boolean;
  onSave: (payload: {
    kyc_checklist: Partial<KycChecklistState>;
    bolt_seal_number: string;
    eway_bill_no: string;
  }) => Promise<void>;
}

const STAGES = [
  { label: 'Stage 1: Statutory, RC, DL & Sec 393(4) TDS', range: [1, 4] },
  { label: 'Stage 2: Physical Container & Door Security', range: [5, 6] },
  { label: 'Stage 3: Dock Photos, Bolt Seal, EWB & Gate-Out', range: [7, 10] },
];

export function GateChecklist({
  checklist,
  boltSealNumber,
  ewayBillNo,
  kycComplete,
  onSave,
}: GateChecklistProps) {
  const [localState, setLocalState] = useState<Partial<KycChecklistState>>(checklist);
  const [seal, setSeal] = useState(boltSealNumber);
  const [eway, setEway] = useState(ewayBillNo);
  const [saving, setSaving] = useState(false);

  const passedCount = TEN_POINT_KYC_STEPS.filter(
    (s) => localState[s.key]?.passed === true
  ).length;
  const pct = Math.round((passedCount / 10) * 100);

  function toggleStep(key: KycStepKey) {
    setLocalState((prev) => {
      const current = prev[key]?.passed === true;
      return {
        ...prev,
        [key]: {
          ...prev[key],
          passed: !current,
          verifiedAt: !current ? new Date().toISOString() : undefined,
        },
      };
    });
  }

  async function handleMarkAllAndSave() {
    const allPassed: Partial<KycChecklistState> = {};
    const now = new Date().toISOString();
    TEN_POINT_KYC_STEPS.forEach((s) => {
      allPassed[s.key] = {
        passed: true,
        verifiedAt: localState[s.key]?.verifiedAt || now,
        notes: localState[s.key]?.notes || 'Verified at gate',
      };
    });
    setLocalState(allPassed);
    setSaving(true);
    try {
      await onSave({
        kyc_checklist: allPassed,
        bolt_seal_number: seal,
        eway_bill_no: eway,
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleSave() {
    setSaving(true);
    try {
      await onSave({
        kyc_checklist: localState,
        bolt_seal_number: seal,
        eway_bill_no: eway,
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 pb-4">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-extrabold text-[#24211f]">
            {kycComplete ? (
              <ShieldCheck className="h-5 w-5 text-emerald-600" />
            ) : (
              <Lock className="h-5 w-5 text-[#e85d3f]" />
            )}
            10-Point Gate KYC &amp; Loading Security Checklist
          </h2>
          <p className="text-xs text-stone-500">
            Zero exceptions before Gate-Out. All 10 checkpoints + Bolt Seal + E-Way Bill Part-B
            must clear before 80% IMPS unlocks.
          </p>
        </div>
        <span
          className={`rounded-full px-3 py-1 font-mono text-xs font-bold ${
            passedCount === 10
              ? 'bg-emerald-100 text-emerald-800'
              : 'bg-amber-100 text-amber-900'
          }`}
        >
          {passedCount} / 10 ({pct}%)
        </span>
      </div>

      {/* Progress Bar */}
      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-stone-100">
        <div
          className={`h-full transition-all ${
            passedCount === 10 ? 'bg-emerald-600' : 'bg-[#e85d3f]'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-semibold text-stone-600">
            High-Security Bolt Seal Serial No.
          </label>
          <input
            value={seal}
            onChange={(e) => setSeal(e.target.value.toUpperCase())}
            placeholder="e.g. SEAL-88421"
            className="w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm focus:border-[#e85d3f] focus:outline-none"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-stone-600">
            E-Way Bill No. (Part-B Updated w/ GTA GSTIN)
          </label>
          <input
            value={eway}
            onChange={(e) => setEway(e.target.value)}
            placeholder="12-digit EWB No."
            className="w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm focus:border-[#e85d3f] focus:outline-none"
          />
        </div>
      </div>

      <div className="mt-5 space-y-5">
        {STAGES.map((stage) => {
          const steps = TEN_POINT_KYC_STEPS.filter(
            (s) => s.step >= stage.range[0] && s.step <= stage.range[1]
          );
          return (
            <div key={stage.label} className="space-y-2">
              <div className="font-mono text-[11px] font-bold uppercase tracking-wide text-stone-500">
                {stage.label}
              </div>
              {steps.map((item) => {
                const checked = localState[item.key]?.passed === true;
                return (
                  <div
                    key={item.key}
                    onClick={() => toggleStep(item.key)}
                    className={`cursor-pointer rounded-xl border p-3.5 transition ${
                      checked
                        ? 'border-emerald-300 bg-emerald-50/70'
                        : 'border-stone-200 bg-stone-50 hover:border-[#e85d3f]/60'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {}}
                        className="mt-1 h-4 w-4 accent-[#e85d3f]"
                      />
                      <div className="flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-[#24211f]">
                            {item.step}. {item.title}
                          </span>
                          {checked ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                          ) : (
                            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-stone-700">{item.action}</p>
                        <p className="mt-1.5 rounded bg-rose-50/80 px-2 py-1 text-[11px] font-medium text-rose-800">
                          Red Flag: {item.redFlag}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-end gap-3 border-t border-stone-200 pt-4">
        <button
          type="button"
          onClick={handleMarkAllAndSave}
          disabled={saving}
          className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-bold text-stone-700 hover:bg-stone-100 disabled:opacity-50"
        >
          Verify All 10 &amp; Save
        </button>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="rounded-xl bg-[#24211f] px-5 py-2 text-xs font-bold text-white hover:bg-[#3a3532] disabled:opacity-50"
        >
          {saving ? 'Saving Gate KYC...' : 'Save KYC Progress'}
        </button>
      </div>
    </div>
  );
}

'use client';

import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Lock, ShieldCheck } from 'lucide-react';
import { TEN_POINT_KYC_STEPS } from '@/lib/constants/rateCard';
import {
  evaluateDelhiEntryCompliance,
  validateBoltSealFormat,
  validateEwayBillFormat,
  validateEwayInvoiceAge,
} from '@/lib/utils/compliance';
import { GrapStage, KycChecklistState, KycStepKey, Vehicle } from '@/types/freight';

interface GateChecklistProps {
  checklist: Partial<KycChecklistState>;
  boltSealNumber: string;
  ewayBillNo: string;
  kycComplete: boolean;
  partyInvoiceDate?: string | null;
  vehicle?: Pick<Vehicle, 'vehicle_number' | 'bs6_ncr_compliant' | 'emission_class' | 'puc_expiry'> | null;
  grapStage?: GrapStage;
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
  partyInvoiceDate,
  vehicle,
  grapStage = 'NONE',
  onSave,
}: GateChecklistProps) {
  const [localState, setLocalState] = useState<Partial<KycChecklistState>>(checklist);
  const [seal, setSeal] = useState(boltSealNumber);
  const [eway, setEway] = useState(ewayBillNo);
  const [validationError, setValidationError] = useState<string | null>(null);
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

  const sealValid = !seal.trim() || validateBoltSealFormat(seal);
  const ewayValid = !eway.trim() || validateEwayBillFormat(eway);
  const ewayAge = validateEwayInvoiceAge(partyInvoiceDate);
  const delhiCompliance = evaluateDelhiEntryCompliance(vehicle || null, grapStage);

  async function handleMarkAllAndSave() {
    if (!validateBoltSealFormat(seal)) {
      setValidationError(
        'Enter a valid Bolt Seal serial number (4–32 alphanumeric/hyphen chars) before marking all 10 verified.'
      );
      return;
    }
    if (!validateEwayBillFormat(eway)) {
      setValidationError(
        'Enter a valid 12-digit E-Way Bill number before marking all 10 verified.'
      );
      return;
    }
    setValidationError(null);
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
        bolt_seal_number: seal.trim().toUpperCase(),
        eway_bill_no: eway.trim(),
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleSave() {
    if (!sealValid) {
      setValidationError(
        'Bolt Seal must be 4–32 uppercase alphanumeric or hyphen characters.'
      );
      return;
    }
    if (!ewayValid) {
      setValidationError('E-Way Bill must be exactly 12 numeric digits.');
      return;
    }
    setValidationError(null);
    setSaving(true);
    try {
      await onSave({
        kyc_checklist: localState,
        bolt_seal_number: seal.trim().toUpperCase(),
        eway_bill_no: eway.trim(),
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
            onChange={(e) => {
              setSeal(e.target.value.toUpperCase());
              setValidationError(null);
            }}
            placeholder="e.g. SEAL-88421"
            className={`w-full rounded-lg border px-3 py-2 font-mono text-sm focus:outline-none ${
              sealValid
                ? 'border-stone-300 focus:border-[#e85d3f]'
                : 'border-rose-400 focus:border-rose-500'
            }`}
          />
          {!sealValid && (
            <p className="mt-1 text-[11px] font-medium text-rose-700">
              Use 4–32 uppercase letters, numbers, or hyphens (local format check only).
            </p>
          )}
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-stone-600">
            E-Way Bill No. (Local Format Check Only)
          </label>
          <input
            value={eway}
            onChange={(e) => {
              setEway(e.target.value.replace(/\D/g, '').slice(0, 12));
              setValidationError(null);
            }}
            placeholder="12-digit EWB No."
            className={`w-full rounded-lg border px-3 py-2 font-mono text-sm focus:outline-none ${
              ewayValid
                ? 'border-stone-300 focus:border-[#e85d3f]'
                : 'border-rose-400 focus:border-rose-500'
            }`}
          />
          <p className={`mt-1 text-[11px] ${ewayValid ? 'text-stone-500' : 'font-medium text-rose-700'}`}>
            {ewayValid
              ? 'Local 12-digit check only — verify Part-B directly on ewaybillgst.gov.in.'
              : 'E-Way Bill must be exactly 12 numeric digits.'}
          </p>
        </div>
      </div>

      {validationError && (
        <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
          {validationError}
        </p>
      )}
      {!ewayAge.eligible && ewayAge.warning && (
        <p className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-950">
          {ewayAge.warning}
        </p>
      )}
      {delhiCompliance.warnings.map((warning) => (
        <p
          key={warning}
          className={`mt-2 rounded-lg border px-3 py-2 text-xs font-semibold ${
            delhiCompliance.allowed
              ? 'border-amber-300 bg-amber-50 text-amber-950'
              : 'border-rose-300 bg-rose-50 text-rose-900'
          }`}
        >
          {warning}
        </p>
      ))}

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

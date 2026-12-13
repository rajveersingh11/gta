import React from 'react';
import { CheckCircle2, Lock, ShieldCheck, Truck } from 'lucide-react';
import { PodStatus } from '@/types/freight';

export function PodStatusBadge({ status }: { status: PodStatus }) {
  const map: Record<PodStatus, string> = {
    Booked: 'bg-stone-100 text-stone-700 border-stone-300',
    'Gate KYC': 'bg-amber-100 text-amber-900 border-amber-300',
    'In Transit': 'bg-sky-100 text-sky-900 border-sky-300',
    'Digital POD': 'bg-indigo-100 text-indigo-900 border-indigo-300',
    'Hard Copy POD': 'bg-teal-100 text-teal-900 border-teal-300',
    Settled: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold ${
        map[status] || map.Booked
      }`}
    >
      {status === 'In Transit' && <Truck className="h-3 w-3" />}
      {status === 'Settled' && <CheckCircle2 className="h-3 w-3" />}
      {status}
    </span>
  );
}

export function KycStatusBadge({
  complete,
  passedCount,
}: {
  complete: boolean;
  passedCount: number;
}) {
  if (complete) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 font-mono text-[10px] font-bold text-emerald-800">
        <ShieldCheck className="h-3 w-3" /> 10/10 PASSED
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 font-mono text-[10px] font-bold text-amber-900">
      <Lock className="h-3 w-3" /> {passedCount}/10 LOCKED
    </span>
  );
}

export function MarginBadge({ marginPct }: { marginPct: number }) {
  const healthy = marginPct >= 8;
  return (
    <span
      className={`inline-flex items-center rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold ${
        healthy
          ? 'bg-emerald-100 text-emerald-800'
          : 'bg-rose-100 text-rose-800'
      }`}
    >
      {marginPct.toFixed(1)}%
    </span>
  );
}

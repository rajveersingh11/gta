import { Client, TripBundle } from '@/types/freight';

export const MAX_POD_OTP_ATTEMPTS = 5;

export type DetentionState =
  | 'WAITING_ARRIVAL'
  | 'FREE_TIME'
  | 'DETENTION_ACTIVE'
  | 'CLOSED';

export interface DetentionStatus {
  state: DetentionState;
  elapsedHours: number;
  freeHours: number;
  remainingFreeHours: number;
  billableHours: number;
  billableDays: number;
  estimatedClientAmount: number;
  estimatedTruckAmount: number;
}

/**
 * Computes gate waiting time and estimated halting/detention from existing
 * `reported_at` and `unloaded_at` timestamps.
 */
export function computeDetentionStatus({
  reportedAt,
  unloadedAt,
  freeHours = 24,
  now = new Date(),
  clientDailyRate = 1200,
  truckDailyRate = 1000,
}: {
  reportedAt?: string | null;
  unloadedAt?: string | null;
  freeHours?: number | null;
  now?: Date;
  clientDailyRate?: number;
  truckDailyRate?: number;
}): DetentionStatus {
  const safeFree = Math.max(1, Math.min(168, Number(freeHours || 24)));
  if (!reportedAt) {
    return {
      state: 'WAITING_ARRIVAL',
      elapsedHours: 0,
      freeHours: safeFree,
      remainingFreeHours: safeFree,
      billableHours: 0,
      billableDays: 0,
      estimatedClientAmount: 0,
      estimatedTruckAmount: 0,
    };
  }

  const startMs = new Date(reportedAt).getTime();
  if (!Number.isFinite(startMs)) {
    return {
      state: 'WAITING_ARRIVAL',
      elapsedHours: 0,
      freeHours: safeFree,
      remainingFreeHours: safeFree,
      billableHours: 0,
      billableDays: 0,
      estimatedClientAmount: 0,
      estimatedTruckAmount: 0,
    };
  }

  const endMs = unloadedAt ? new Date(unloadedAt).getTime() : now.getTime();
  const safeEndMs = Number.isFinite(endMs) ? endMs : now.getTime();
  const elapsedHours = Math.max(0, Math.round(((safeEndMs - startMs) / 3600000) * 10) / 10);
  const remainingFreeHours = Math.max(0, Math.round((safeFree - elapsedHours) * 10) / 10);
  const billableHours = Math.max(0, Math.round((elapsedHours - safeFree) * 10) / 10);
  const billableDays = billableHours > 0 ? Math.ceil(billableHours / 24) : 0;

  let state: DetentionState = 'FREE_TIME';
  if (unloadedAt) {
    state = 'CLOSED';
  } else if (billableHours > 0) {
    state = 'DETENTION_ACTIVE';
  }

  return {
    state,
    elapsedHours,
    freeHours: safeFree,
    remainingFreeHours,
    billableHours,
    billableDays,
    estimatedClientAmount: billableDays * clientDailyRate,
    estimatedTruckAmount: billableDays * truckDailyRate,
  };
}

export interface ClientCreditGateResult {
  allowed: boolean;
  reasons: string[];
  warnings: string[];
  outstandingInr: number;
  projectedInr: number;
  creditLimitInr: number | null;
  overdueCount: number;
  creditHold: boolean;
}

/**
 * Evaluates whether a client can place a new booking based on `credit_hold`,
 * `credit_limit_inr`, and overdue unpaid invoices (`due_date < today`).
 */
export function evaluateClientCreditGate({
  client,
  bundles,
  newFreight = 0,
  now = new Date(),
}: {
  client: Pick<Client, 'id' | 'credit_limit_inr' | 'credit_hold' | 'credit_days'>;
  bundles: Pick<TripBundle, 'trip' | 'client' | 'financials'>[];
  newFreight?: number;
  now?: Date;
}): ClientCreditGateResult {
  const todayIso = now.toISOString().slice(0, 10);
  const clientTrips = bundles.filter(
    (b) =>
      b.client.id === client.id &&
      b.trip.cancellation_status !== 'CANCELLED'
  );

  let outstandingInr = 0;
  let overdueCount = 0;

  for (const b of clientTrips) {
    const pending = Math.max(0, Number(b.financials.client_pending || 0));
    if (pending <= 0) continue;
    outstandingInr += pending;
    const dueDate = b.financials.due_date;
    if (dueDate && dueDate < todayIso) {
      overdueCount += 1;
    }
  }

  const creditLimitInr =
    client.credit_limit_inr !== null && client.credit_limit_inr !== undefined
      ? Number(client.credit_limit_inr)
      : null;
  const projectedInr = Math.round(outstandingInr + Math.max(0, Number(newFreight || 0)));
  const creditHold = Boolean(client.credit_hold);

  const reasons: string[] = [];
  const warnings: string[] = [];

  if (creditHold) {
    reasons.push('Client account is currently on Credit Hold.');
  }
  if (overdueCount > 0) {
    reasons.push(
      `${overdueCount} unpaid invoice${overdueCount === 1 ? '' : 's'} past due date (${client.credit_days}d terms).`
    );
  }
  if (creditLimitInr !== null && Number.isFinite(creditLimitInr)) {
    if (projectedInr > creditLimitInr) {
      reasons.push(
        `Projected exposure ₹${projectedInr.toLocaleString('en-IN')} exceeds credit limit ₹${creditLimitInr.toLocaleString('en-IN')}.`
      );
    } else if (creditLimitInr > 0 && projectedInr >= creditLimitInr * 0.85) {
      warnings.push(
        `Approaching credit limit (${Math.round((projectedInr / creditLimitInr) * 100)}% utilized).`
      );
    }
  }

  return {
    allowed: reasons.length === 0,
    reasons,
    warnings,
    outstandingInr: Math.round(outstandingInr),
    projectedInr,
    creditLimitInr,
    overdueCount,
    creditHold,
  };
}

import { Vehicle, TripBundle } from '@/types/freight';

export function formatINR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
  }).format(safe);
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventh',
  'Eighty',
  'Ninety',
];

// Fix typo safety for Seventy
TENS[7] = 'Seventy';

function twoDigitsToWords(n: number): string {
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return `${TENS[t]}${o ? ` ${ONES[o]}` : ''}`;
}

function threeDigitsToWords(n: number): string {
  const h = Math.floor(n / 100);
  const rem = n % 100;
  if (!h) return twoDigitsToWords(rem);
  return `${ONES[h]} Hundred${rem ? ` ${twoDigitsToWords(rem)}` : ''}`;
}

export function amountInIndianWords(amount: number): string {
  const rounded = Math.round(Math.max(0, amount));
  if (rounded === 0) return 'Rupees Zero Only';

  const crore = Math.floor(rounded / 10000000);
  const lakh = Math.floor((rounded % 10000000) / 100000);
  const thousand = Math.floor((rounded % 100000) / 1000);
  const rest = rounded % 1000;

  const parts: string[] = [];
  if (crore) parts.push(`${twoDigitsToWords(crore)} Crore`);
  if (lakh) parts.push(`${twoDigitsToWords(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigitsToWords(thousand)} Thousand`);
  if (rest) parts.push(threeDigitsToWords(rest));

  return `Rupees ${parts.join(' ')} Only`;
}

export function validateGstin(gstin: string): boolean {
  return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(
    gstin.trim().toUpperCase()
  );
}

export function validatePan(pan: string): boolean {
  return /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(pan.trim().toUpperCase());
}

export function validateIfsc(ifsc: string): boolean {
  return /^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc.trim().toUpperCase());
}

/** Local format check only (12 numeric digits). Does NOT verify Part-B on ewaybillgst.gov.in. */
export function validateEwayBillFormat(ewayBillNo: string): boolean {
  return /^\d{12}$/.test(ewayBillNo.trim());
}

/** Local format check only (4-32 uppercase alphanumeric or hyphen chars). */
export function validateBoltSealFormat(sealNo: string): boolean {
  return /^[A-Z0-9-]{4,32}$/.test(sealNo.trim().toUpperCase());
}

/**
 * Checks Section 393(4) [erstwhile 194C(6)] sub-contractor compliance guardrail:
 * Collect PAN + signed declaration before crossing ₹30,000 single or ₹1,00,000 annual payments.
 */
export function checkOwnerTdsGuardrail(
  vehicle: Vehicle,
  proposedTruckHire: number,
  allBundles: TripBundle[]
): {
  requiresDeclaration: boolean;
  annualPaidOrBooked: number;
  warningMessage: string | null;
} {
  const annualPaidOrBooked = allBundles
    .filter((b) => b.vehicle?.owner_pan === vehicle.owner_pan)
    .reduce((sum, b) => sum + Number(b.financials.total_truck_pay || 0), 0);

  const projectedTotal = annualPaidOrBooked + proposedTruckHire;
  const crossesLimit = proposedTruckHire > 30000 || projectedTotal > 100000;
  const requiresDeclaration = crossesLimit && !vehicle.tds_declaration_signed;

  return {
    requiresDeclaration,
    annualPaidOrBooked,
    warningMessage: requiresDeclaration
      ? `Sec 393(4) Guardrail: Owner PAN ${vehicle.owner_pan} will reach ${formatINR(projectedTotal)} (> ₹30k single or ₹1L annual) without a signed 0% TDS Declaration!`
      : null,
  };
}

export function formatWhatsAppUrl(phone: string, message: string): string {
  const digits = phone.replace(/\D/g, '');
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

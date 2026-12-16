import { GrapStage, Vehicle, TripBundle } from '@/types/freight';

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

export const GST_STATE_NAMES: Record<string, string> = {
  '01': 'Jammu and Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '26': 'Dadra and Nagar Haveli and Daman and Diu',
  '27': 'Maharashtra',
  '28': 'Andhra Pradesh',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman and Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
};

const GST_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/** Formats Place Of Supply for GST Portal Offline Tool, e.g. "09-Uttar Pradesh". */
export function formatGstPlaceOfSupply(stateCodeOrGstin: string): string {
  const code = stateCodeOrGstin.trim().slice(0, 2).padStart(2, '0');
  const name = GST_STATE_NAMES[code];
  return name ? `${code}-${name}` : `${code}-Other Territory`;
}

/** Formats ISO YYYY-MM-DD as DD-MMM-YYYY required by GST Offline Tool B2B CSV. */
export function formatGstInvoiceDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec((isoDate || '').trim());
  if (!match) return isoDate;
  const monthIdx = Number(match[2]) - 1;
  const mon = GST_MONTHS[monthIdx];
  if (!mon) return isoDate;
  return `${match[3]}-${mon}-${match[1]}`;
}

/** Local format check only (12 numeric digits). Does NOT verify Part-B on ewaybillgst.gov.in. */
export function validateEwayBillFormat(ewayBillNo: string): boolean {
  return /^\d{12}$/.test(ewayBillNo.trim());
}

/** Notification No. 17/2024-CT (eff. Jan 1, 2025): invoices >180 days old cannot generate an E-Way Bill. */
export function validateEwayInvoiceAge(
  partyInvoiceDate: string | null | undefined,
  referenceDate = new Date()
): { eligible: boolean; ageDays: number | null; warning: string | null } {
  if (!partyInvoiceDate) return { eligible: true, ageDays: null, warning: null };
  const ms = Date.parse(`${partyInvoiceDate.slice(0, 10)}T00:00:00.000Z`);
  if (!Number.isFinite(ms)) return { eligible: true, ageDays: null, warning: null };
  const ageDays = Math.floor((referenceDate.getTime() - ms) / (24 * 60 * 60 * 1000));
  if (ageDays > 180) {
    return {
      eligible: false,
      ageDays,
      warning: `Invoice date is ${ageDays} days old (>180-day E-Way Bill limit under Notif. 17/2024-CT).`,
    };
  }
  return { eligible: true, ageDays, warning: null };
}

/** Standard EWB validity: 1 day per 200 km normal cargo (20 km ODC). Max 360 days with extensions. */
export function estimateEwayValidityDays(approxKm: number, isOdc = false): number {
  const safeKm = Math.max(1, Number.isFinite(approxKm) ? approxKm : 1);
  return Math.max(1, Math.ceil(safeKm / (isOdc ? 20 : 200)));
}

/** CAQM Direction No. 88 (eff. Nov 1, 2026): non-Delhi BS-IV commercial trucks barred from Delhi entry. */
export function evaluateDelhiEntryCompliance(
  vehicle: Pick<Vehicle, 'vehicle_number' | 'bs6_ncr_compliant' | 'emission_class' | 'puc_expiry'> | null,
  grapStage: GrapStage = 'NONE',
  todayIso = new Date().toISOString().slice(0, 10)
): { allowed: boolean; warnings: string[] } {
  if (!vehicle) return { allowed: true, warnings: [] };
  const warnings: string[] = [];
  const regUpper = vehicle.vehicle_number.toUpperCase();
  const isDelhiRegistered = regUpper.startsWith('DL');
  const emission =
    vehicle.emission_class ||
    (vehicle.bs6_ncr_compliant ? 'DIESEL_BS6' : 'DIESEL_BS4_OR_OLDER');

  let allowed = true;
  if (!isDelhiRegistered && emission === 'DIESEL_BS4_OR_OLDER') {
    allowed = false;
    warnings.push(
      `Blocked for Delhi entry: ${vehicle.vehicle_number} is non-Delhi BS-IV/older (CAQM ban effective Nov 1, 2026; only BS-VI/CNG/LNG/EV allowed).`
    );
  }
  if (grapStage === 'STAGE_3' || grapStage === 'STAGE_4') {
    if (emission === 'DIESEL_BS4_OR_OLDER') {
      allowed = false;
      warnings.push(
        `GRAP ${grapStage.replace('_', ' ')} active: BS-IV/older diesel goods vehicles are restricted across Delhi NCR.`
      );
    } else if (grapStage === 'STAGE_4') {
      warnings.push(
        'GRAP Stage IV active: Verify BS-VI/CNG/LNG/EV compliance papers and avoid Delhi transit cut-through (use EPE/WPE).'
      );
    }
  }
  if (vehicle.puc_expiry && vehicle.puc_expiry < todayIso) {
    warnings.push(
      `PUC certificate expired on ${vehicle.puc_expiry}. Border ANPR checks may detain or fine the vehicle.`
    );
  }
  return { allowed, warnings };
}

/** Local format check only (4-32 uppercase alphanumeric or hyphen chars). */
export function validateBoltSealFormat(sealNo: string): boolean {
  return /^[A-Z0-9-]{4,32}$/.test(sealNo.trim().toUpperCase());
}

/**
 * Checks Section 393(4) Table Sl. No. 8(a) [erstwhile 194C(6)] transporter TDS rules (IT Act, 2025):
 * - Exempt ONLY if <=10 goods carriages during tax year + valid PAN + signed declaration.
 * - Otherwise 1% (Ind/HUF, code 1023) / 2% (Firm/Co, code 1024) above ₹30k single or ₹1L FY aggregate; 20% if no valid PAN.
 */
export function checkOwnerTdsGuardrail(
  vehicle: Vehicle,
  proposedTruckHire: number,
  allBundles: TripBundle[],
  fleetVehicleCount?: number
): {
  requiresDeclaration: boolean;
  exceedsTenVehicles: boolean;
  invalidPan: boolean;
  annualPaidOrBooked: number;
  suggestedTdsRatePct: 0 | 1 | 2 | 20;
  warningMessage: string | null;
} {
  const annualPaidOrBooked = allBundles
    .filter((b) =>
      vehicle.fleet_id && b.vehicle?.fleet_id
        ? b.vehicle.fleet_id === vehicle.fleet_id
        : b.vehicle?.owner_pan === vehicle.owner_pan
    )
    .reduce((sum, b) => sum + Number(b.financials.total_truck_pay || 0), 0);

  const projectedTotal = annualPaidOrBooked + proposedTruckHire;
  const crossesLimit = proposedTruckHire > 30000 || projectedTotal > 100000;
  const invalidPan = !validatePan(vehicle.owner_pan || '');
  const exceedsTenVehicles = Boolean(fleetVehicleCount && fleetVehicleCount > 10);
  const requiresDeclaration = crossesLimit && !vehicle.tds_declaration_signed;

  let suggestedTdsRatePct: 0 | 1 | 2 | 20 = 0;
  let warningMessage: string | null = null;

  if (invalidPan) {
    suggestedTdsRatePct = 20;
    warningMessage = `TDS Alert: Owner PAN "${vehicle.owner_pan || 'missing'}" is invalid — 20% penal TDS applies if not corrected before payout.`;
  } else if (exceedsTenVehicles && crossesLimit) {
    suggestedTdsRatePct = vehicle.owner_pan[3]?.toUpperCase() === 'P' ? 1 : 2;
    warningMessage = `Sec 393(4) Alert: Fleet has ${fleetVehicleCount} trucks (>10 limit). Exemption does NOT apply — deduct ${suggestedTdsRatePct}% TDS (code ${suggestedTdsRatePct === 1 ? '1023' : '1024'}) above ₹30k single / ₹1L FY.`;
  } else if (requiresDeclaration) {
    suggestedTdsRatePct = vehicle.owner_pan[3]?.toUpperCase() === 'P' ? 1 : 2;
    warningMessage = `Sec 393(4) Guardrail: Owner PAN ${vehicle.owner_pan} will reach ${formatINR(projectedTotal)} (> ₹30k single or ₹1L annual) without a signed 0% TDS Declaration (otherwise ${suggestedTdsRatePct}% TDS applies).`;
  }

  return {
    requiresDeclaration,
    exceedsTenVehicles,
    invalidPan,
    annualPaidOrBooked,
    suggestedTdsRatePct,
    warningMessage,
  };
}

export function formatWhatsAppUrl(phone: string, message: string): string {
  const digits = phone.replace(/\D/g, '');
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

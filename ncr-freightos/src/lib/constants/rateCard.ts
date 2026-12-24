import { FirmSettings, KycStepKey, VehicleType } from '@/types/freight';

export const DEFAULT_FIRM_SETTINGS: FirmSettings = {
  trade_name: 'M/s NCR Rapid Containers',
  proprietor_name: '[Proprietor Full Name]',
  registered_address: 'Sector 63, Noida, Gautam Buddha Nagar, UP - 201301',
  gstin: '09ABCDE1234F1Z5',
  pan: 'ABCDE1234F',
  udyam_no: 'UDYAM-UP-XX-XXXXXXX',
  sac_code: '996511',
  ops_phone: '+91-9876543210',
  accounts_email: 'accounts@ncrfreightos.in',
  ops_email: 'ops@ncrfreightos.in',
  bank_account_name: 'NCR Rapid Containers',
  bank_name_branch: 'HDFC Bank, Sector 63 Noida Branch',
  bank_account_no: 'XXXXXXXXXXXX',
  bank_ifsc: 'HDFC0000001',
  grap_stage: 'NONE',
  detention_free_hours_default: 24,
};

export interface FleetSpec {
  type: VehicleType;
  examples: string;
  dimensions: string;
  payload: string;
  haltingPerDay: number;
  targetMarginMin: number;
  targetMarginMax: number;
  useCases: string;
}

export const FLEET_MATRIX: FleetSpec[] = [
  {
    type: '14ft Closed',
    examples: 'Eicher 1059 / Tata 909',
    dimensions: "14' × 6.5' × 6.5'",
    payload: '3.5 – 4.0 MT',
    haltingPerDay: 1200,
    targetMarginMin: 1200,
    targetMarginMax: 2000,
    useCases: 'Garments, corrugated cartons, electronics, pharma, NCR-to-tier-2 urgent loads',
  },
  {
    type: '17ft Closed',
    examples: 'Eicher 1095 / Tata 1109',
    dimensions: "17' × 7' × 7'",
    payload: '4.5 – 5.5 MT',
    haltingPerDay: 1200,
    targetMarginMin: 1500,
    targetMarginMax: 2500,
    useCases: 'Auto ancillaries, electrical switchgear, plastic moulded parts, FMCG',
  },
  {
    type: '20ft Closed',
    examples: 'Eicher Pro 2110 / Tata LPT 1412',
    dimensions: "20' × 7.5' × 7.5'",
    payload: '6.5 – 7.5 MT',
    haltingPerDay: 1200,
    targetMarginMin: 2000,
    targetMarginMax: 3000,
    useCases: 'Appliance sub-assemblies, lubricants, footwear, mid-volume interstate FTL',
  },
  {
    type: '32ft SXL',
    examples: 'Single Axle Closed Container',
    dimensions: "32' × 8' × 8'",
    payload: '7.0 – 9.0 MT',
    haltingPerDay: 1500,
    targetMarginMin: 2500,
    targetMarginMax: 4000,
    useCases: 'High-volume/low-weight cargo: white goods, e-commerce line-haul, cartons, textiles',
  },
  {
    type: '32ft MXL',
    examples: 'Multi Axle Closed Container',
    dimensions: "32' × 8' × 8'",
    payload: '14.0 – 15.0 MT',
    haltingPerDay: 1500,
    targetMarginMin: 3000,
    targetMarginMax: 5000,
    useCases: 'Heavy auto components, industrial machinery parts, full-load FMCG & tyres',
  },
];

export interface BenchmarkLane {
  id: string;
  destination: string;
  approxKm: number;
  rates: Record<Exclude<VehicleType, '32ft MXL'>, { hire: number; quote: number }> & {
    '32ft MXL': { hire: number; quote: number };
  };
}

export const NCR_BENCHMARK_LANES: BenchmarkLane[] = [
  {
    id: 'jaipur',
    destination: 'Jaipur (VKI / Sitapura)',
    approxKm: 280,
    rates: {
      '14ft Closed': { hire: 10500, quote: 12000 },
      '17ft Closed': { hire: 12500, quote: 14200 },
      '20ft Closed': { hire: 15000, quote: 17200 },
      '32ft SXL': { hire: 18500, quote: 21500 },
      '32ft MXL': { hire: 22500, quote: 26000 },
    },
  },
  {
    id: 'rudrapur',
    destination: 'Rudrapur (SIDCUL)',
    approxKm: 260,
    rates: {
      '14ft Closed': { hire: 10000, quote: 11500 },
      '17ft Closed': { hire: 12000, quote: 13800 },
      '20ft Closed': { hire: 14500, quote: 16800 },
      '32ft SXL': { hire: 18000, quote: 20800 },
      '32ft MXL': { hire: 22000, quote: 25200 },
    },
  },
  {
    id: 'ludhiana',
    destination: 'Ludhiana (Focal Point)',
    approxKm: 330,
    rates: {
      '14ft Closed': { hire: 12000, quote: 13800 },
      '17ft Closed': { hire: 14500, quote: 16500 },
      '20ft Closed': { hire: 17500, quote: 19800 },
      '32ft SXL': { hire: 21500, quote: 24800 },
      '32ft MXL': { hire: 26000, quote: 29800 },
    },
  },
  {
    id: 'kanpur',
    destination: 'Kanpur (Panki / Dada Nagar)',
    approxKm: 470,
    rates: {
      '14ft Closed': { hire: 15500, quote: 17500 },
      '17ft Closed': { hire: 18500, quote: 21000 },
      '20ft Closed': { hire: 22000, quote: 25000 },
      '32ft SXL': { hire: 27500, quote: 31200 },
      '32ft MXL': { hire: 32500, quote: 36800 },
    },
  },
  {
    id: 'ahmedabad',
    destination: 'Ahmedabad (Sanand / Changodar)',
    approxKm: 950,
    rates: {
      '14ft Closed': { hire: 24000, quote: 27000 },
      '17ft Closed': { hire: 28500, quote: 32000 },
      '20ft Closed': { hire: 33000, quote: 37000 },
      '32ft SXL': { hire: 40000, quote: 45000 },
      '32ft MXL': { hire: 47500, quote: 53500 },
    },
  },
];

export interface NcrHub {
  zone: string;
  clusters: string;
  cargo: string;
  idealVehicles: string;
  bestWindow: string;
}

export const NCR_INDUSTRIAL_HUBS: NcrHub[] = [
  {
    zone: 'Noida & Greater Noida',
    clusters: 'Sector 58–65, 80, 81, 83, 88; Phase-2 (NSEZ/Hosiery); Ecotech I–III; Surajpur Site B/C',
    cargo: 'Electronics, garments, corrugated packaging, plastic moulding, appliances',
    idealVehicles: '14ft, 17ft, 20ft, 32ft SXL',
    bestWindow: 'Mon–Wed, 10:30 AM – 1:30 PM',
  },
  {
    zone: 'Ghaziabad',
    clusters: 'Sahibabad Site-IV, Mohan Nagar, Loni Road, Bulandshahr Rd Industrial Area, Kavi Nagar, Tronica City',
    cargo: 'Steel/engineering fabricated parts, FMCG, packaging, electrical cables, pharma',
    idealVehicles: '14ft, 17ft, 20ft, 32ft MXL',
    bestWindow: 'Tue–Thu, 11:00 AM – 3:00 PM',
  },
  {
    zone: 'Gurugram & Manesar',
    clusters: 'Udyog Vihar Phase I–V, IMT Manesar (Sec 1–8), Hero Honda Chowk/Pace City I–II, Binola/Bilaspur',
    cargo: 'Auto OEM Tier-1/2 components, export garments, medical devices, e-commerce',
    idealVehicles: '17ft, 20ft, 32ft SXL & MXL',
    bestWindow: 'Wed–Fri, 10:00 AM – 2:00 PM',
  },
  {
    zone: 'Faridabad',
    clusters: 'Sector 24, 25, 27A/B/C, Ballabgarh, IMT Faridabad, DLF Industrial Area, Mathura Road Belt',
    cargo: 'Heavy auto ancillaries, sheet-metal stampings, industrial machinery, footwear',
    idealVehicles: '14ft, 17ft, 20ft, 32ft MXL',
    bestWindow: 'Thu–Sat, 10:30 AM – 2:30 PM',
  },
];

export interface KycCheckpointDef {
  key: KycStepKey;
  step: number;
  title: string;
  action: string;
  redFlag: string;
}

export const TEN_POINT_KYC_STEPS: KycCheckpointDef[] = [
  {
    key: 'step1_rc_mparivahan',
    step: 1,
    title: 'mParivahan / Vahan RC Verification',
    action: 'Verify RC Status = ACTIVE, valid Fitness Certificate, National Permit (NP), and BS-VI / <10-Year Diesel NCR compliance.',
    redFlag: 'Expired fitness/permit, blacklisted RC, heavy pending challans, or >10-yr-old diesel truck entering NCR.',
  },
  {
    key: 'step2_insurance_puc',
    step: 2,
    title: 'Insurance & PUC Validity',
    action: 'Verify active third-party/comprehensive insurance and valid PUC directly on mParivahan (never trust edited WhatsApp PDFs).',
    redFlag: 'Expired insurance or PUC (roadside seizure risk by RTO/Traffic Police).',
  },
  {
    key: 'step3_sarathi_dl_kyc',
    step: 3,
    title: 'Sarathi DL & Driver KYC',
    action: 'Verify Driver License on Sarathi Parivahan for active HMV / TRANS endorsement, collect Aadhaar, and call live mobile at gate.',
    redFlag: 'LMV-only license driving 14ft–32ft truck, expired DL, or driver refusing direct phone call.',
  },
  {
    key: 'step4_pan_bank_tds',
    step: 4,
    title: 'Owner PAN & Bank-to-RC Match + Sec 393(4) TDS',
    action: 'Cross-check RC Owner Name against PAN & Cancelled Cheque. Collect signed Section 393(4) 0% TDS Declaration.',
    redFlag: 'Unknown broker insisting on advance into a third-party personal UPI/bank account unrelated to RC owner or GST firm.',
  },
  {
    key: 'step5_container_leak_test',
    step: 5,
    title: 'Container Leak & Floor Inspection',
    action: 'Step inside empty container and shut doors for 30 seconds (Pin-Hole Daylight Test). Inspect roof, wooden planks, odor.',
    redFlag: 'Pinpoint sunlight through roof/joints, wet floor, protruding nails, or bald spare tires.',
  },
  {
    key: 'step6_lock_hinge_integrity',
    step: 6,
    title: 'Lock & Door Hinge Integrity',
    action: 'Inspect door rubber gaskets, top/bottom locking rods, welded hinges, and bolt-seal eyelets.',
    redFlag: 'Loose hinge pins (theft vulnerability where thieves unbolt hinges while leaving seal intact).',
  },
  {
    key: 'step7_loading_photos_3stage',
    step: 7,
    title: '3-Stage Geotagged Loading Photos',
    action: 'Require timestamped/geotagged photos: (a) Empty + front plate, (b) 50% loaded, (c) 100% loaded before doors shut.',
    redFlag: 'Blurry photos, missing number plate, or refusal to share live dock photos.',
  },
  {
    key: 'step8_bolt_seal_match',
    step: 8,
    title: 'High-Security Bolt Seal & Match',
    action: 'Lock with numbered steel Bolt Seal. Photograph locked seal + serial number + rear plate; match exact serial on LR.',
    redFlag: 'Flimsy wire/plastic ties instead of numbered bolt seal, or seal number mismatch with LR.',
  },
  {
    key: 'step9_eway_part_b_weight',
    step: 9,
    title: 'E-Way Bill Part-B & Weight Slip',
    action: 'Verify invoice qty matches LR. Update Part-B on ewaybillgst.gov.in using GTA Transporter ID and collect weighbridge slip.',
    redFlag: 'Truck leaving gate with blank Part-B E-Way Bill (200% GST penalty) or overloaded beyond RC GVW.',
  },
  {
    key: 'step10_gate_out_advance_rule',
    step: 10,
    title: 'Gate-Out Advance Release Rule',
    action: "Confirm Stamped Gate Pass cleared, Sealed photo + LR sent to factory, and Factory's 80% advance hit Current Account.",
    redFlag: 'Paying advance while truck is still loading (driver abandonment/extortion risk).',
  },
];

export const VENDOR_ONBOARDING_DOCS = [
  {
    number: 1,
    name: 'GST Registration Certificate (Form GST REG-06)',
    requirement: 'All 3 pages (Certificate + Annexure A/B), showing Legal Name, Trade Name, Principal Place of Business, and active status.',
    purpose: 'Mandatory for ERP vendor master creation, E-Way Bill Transporter ID mapping, and RCM GSTR-2B auto-population.',
  },
  {
    number: 2,
    name: 'Self-Attested PAN Card',
    requirement: "Clear scan of Proprietor's PAN signed with date and firm rubber stamp.",
    purpose: 'Mandatory to avoid 20% non-PAN TDS and validate Section 393(4) exemption.',
  },
  {
    number: 3,
    name: 'Cancelled Current Account Cheque',
    requirement: 'Must display printed firm name, Account Number, and IFSC (or Bank Verification Letter).',
    purpose: 'Prevents NEFT/RTGS rejections and satisfies internal audit payee verification.',
  },
  {
    number: 4,
    name: 'Udyam MSME Registration Certificate',
    requirement: 'Latest PDF from udyamregistration.gov.in (Micro Enterprise — NIC Code 49231/52291).',
    purpose: 'Supports faster invoice settlement priority under MSMED Act norms (Section 15 / Section 43B(h)).',
  },
  {
    number: 5,
    name: 'Signed 0% TDS Declaration + Sample LR & Invoice',
    requirement: 'Freshly dated Section 393(4) [erstwhile 194C(6)] declaration on letterhead + CGST Rule 54(3) LR & RCM Invoice.',
    purpose: "Locks in 0% TDS from Trip #1 and reassures the factory's CA/auditor on GST audit scrutiny.",
  },
];

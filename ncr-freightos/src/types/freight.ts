export type UserRole = 'admin' | 'client' | 'partner' | 'driver';

export type VehicleType =
  | '14ft Closed'
  | '17ft Closed'
  | '20ft Closed'
  | '32ft SXL'
  | '32ft MXL';

export type PodStatus =
  | 'Booked'
  | 'Gate KYC'
  | 'In Transit'
  | 'Digital POD'
  | 'Hard Copy POD'
  | 'Settled';

export type FreightBasis = 'TBB' | 'Paid' | 'To Pay';

export type PaymentEventType =
  | 'CLIENT_ADV_IN'
  | 'CLIENT_BAL_IN'
  | 'TRUCK_ADV_OUT'
  | 'TRUCK_BAL_OUT';

export type PaymentRail =
  | 'CASHFREE_VA'
  | 'CASHFREE_IMPS'
  | 'MANUAL_NEFT_IMPS'
  | 'MANUAL_UPI';

export type EmissionClass =
  | 'DIESEL_BS6'
  | 'CNG'
  | 'LNG'
  | 'ELECTRIC'
  | 'DIESEL_BS4_OR_OLDER';

export type GrapStage = 'NONE' | 'STAGE_1' | 'STAGE_2' | 'STAGE_3' | 'STAGE_4';

export interface FirmSettings {
  trade_name: string;
  proprietor_name: string;
  registered_address: string;
  gstin: string;
  pan: string;
  udyam_no: string;
  sac_code: string;
  ops_phone: string;
  accounts_email: string;
  ops_email: string;
  bank_account_name: string;
  bank_name_branch: string;
  bank_account_no: string;
  bank_ifsc: string;
  doc_gst_reg06_url?: string | null;
  doc_pan_card_url?: string | null;
  doc_cancelled_cheque_url?: string | null;
  doc_udyam_cert_url?: string | null;
  grap_stage?: GrapStage;
  detention_free_hours_default?: number;
  updated_at?: string;
}

export interface Client {
  id: string;
  auth_uid?: string | null;
  company_name: string;
  gstin: string;
  state_code: string;
  industrial_hub?: string | null;
  billing_address: string;
  dispatch_contact?: string | null;
  dispatch_whatsapp: string;
  accounts_email?: string | null;
  virtual_account_no?: string | null;
  payment_terms: string;
  credit_days: number;
  credit_limit_inr?: number | null;
  credit_hold?: boolean;
  is_rcm_applicable: boolean;
  created_at: string;
}

export type ClientAccountChangeFields = Pick<
  Client,
  | 'company_name'
  | 'billing_address'
  | 'dispatch_contact'
  | 'dispatch_whatsapp'
  | 'accounts_email'
>;

export type ClientInvoiceChangeFields = Pick<
  TripFinancials,
  'invoice_no' | 'invoice_date' | 'due_date'
>;

export interface ClientAccountChangeRequest {
  id: string;
  client_id: string;
  trip_id: string | null;
  request_type: 'ACCOUNT_UPDATE' | 'INVOICE_UPDATE';
  created_by: string;
  requested_changes: Partial<ClientAccountChangeFields & ClientInvoiceChangeFields>;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  review_note: string | null;
  reviewed_by: string | null;
  created_at: string;
  reviewed_at: string | null;
}

export interface ClientLocation {
  id: string;
  client_id: string;
  name: string;
  address: string;
  city: string;
  contact_name?: string | null;
  contact_phone?: string | null;
  is_default?: boolean;
  is_archived?: boolean;
  created_at: string;
}

export type RecurringBookingFrequency = 'DAILY' | 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY';

export type RecurringBookingStatus = 'ACTIVE' | 'PAUSED' | 'CANCELLED';

export interface RecurringBookingTemplate {
  id: string;
  client_id: string;
  shipper_location_id?: string | null;
  title: string;
  vehicle_type: VehicleType;
  origin_hub: string;
  destination_hub: string;
  consignee_name?: string | null;
  goods_description?: string | null;
  charged_weight_kg?: number | null;
  client_freight: number;
  truck_hire: number;
  frequency: RecurringBookingFrequency;
  day_of_week?: number | null;
  day_of_month?: number | null;
  next_run_date: string;
  last_run_date?: string | null;
  status: RecurringBookingStatus;
  created_at: string;
  updated_at: string;
}

export type InvoiceDisputeStatus = 'OPEN' | 'RESOLVED' | 'DISMISSED';

export interface InvoiceDispute {
  id: string;
  trip_id: string;
  client_id: string;
  reason: string;
  status: InvoiceDisputeStatus;
  resolution_note?: string | null;
  created_by: string;
  resolved_by?: string | null;
  created_at: string;
  resolved_at?: string | null;
}

export type FleetMemberRole = 'OWNER' | 'DISPATCHER' | 'VIEWER';

export interface Fleet {
  id: string;
  name: string;
  owner_pan: string;
  owner_phone?: string | null;
  created_at: string;
  updated_at: string;
}

export interface FleetMember {
  id: string;
  fleet_id: string;
  user_id: string;
  member_role: FleetMemberRole;
  is_active: boolean;
  created_at: string;
}

export interface Vehicle {
  id: string;
  fleet_id?: string | null;
  owner_auth_uid?: string | null;
  vehicle_number: string;
  vehicle_type: VehicleType;
  owner_name: string;
  owner_pan: string;
  owner_phone: string;
  bank_account_no: string;
  bank_ifsc: string;
  cashfree_bene_id?: string | null;
  tds_declaration_signed: boolean;
  rc_verified_mparivahan: boolean;
  bs6_ncr_compliant: boolean;
  emission_class?: EmissionClass | null;
  puc_expiry?: string | null;
  insurance_expiry?: string | null;
  fitness_expiry?: string | null;
  is_blacklisted: boolean;
  created_at: string;
}

export type KycStepKey =
  | 'step1_rc_mparivahan'
  | 'step2_insurance_puc'
  | 'step3_sarathi_dl_kyc'
  | 'step4_pan_bank_tds'
  | 'step5_container_leak_test'
  | 'step6_lock_hinge_integrity'
  | 'step7_loading_photos_3stage'
  | 'step8_bolt_seal_match'
  | 'step9_eway_part_b_weight'
  | 'step10_gate_out_advance_rule';

export type KycChecklistState = Record<
  KycStepKey,
  {
    passed: boolean;
    notes?: string;
    verifiedAt?: string;
  }
>;

export interface Trip {
  id: string;
  lr_number: string;
  trip_date: string;
  client_id: string;
  shipper_location_id?: string | null;
  recurring_template_id?: string | null;
  vehicle_id?: string | null;
  driver_name: string;
  driver_phone: string;
  driver_dl_no?: string | null;
  driver_token: string;
  origin_hub: string;
  destination_hub: string;
  consignee_name?: string | null;
  consignee_address?: string | null;
  consignee_gstin?: string | null;
  no_of_pkgs: number;
  goods_description?: string | null;
  actual_weight_kg?: number | null;
  charged_weight_kg?: number | null;
  party_invoice_no?: string | null;
  party_invoice_date?: string | null;
  party_invoice_value?: number | null;
  eway_bill_no?: string | null;
  eway_bill_valid_until?: string | null;
  bolt_seal_number?: string | null;
  freight_basis: FreightBasis;
  gst_payable_by: 'Consignor' | 'Consignee';
  kyc_checklist: Partial<KycChecklistState>;
  kyc_complete: boolean;
  empty_photo_url?: string | null;
  loading_50_photo_url?: string | null;
  loading_100_photo_url?: string | null;
  seal_photo_url?: string | null;
  pod_photo_url?: string | null;
  pod_otp_code?: string | null;
  pod_otp_verified_at?: string | null;
  pod_otp_attempts?: number;
  detention_free_hours?: number;
  reported_at?: string | null;
  expected_delivery_at?: string | null;
  eta_source?: 'MANUAL' | 'GPS_ESTIMATE' | null;
  eta_updated_at?: string | null;
  unloaded_at?: string | null;
  departed_at?: string | null;
  pod_status: PodStatus;
  cancellation_status?: 'ACTIVE' | 'PENDING' | 'CANCELLED';
  cancelled_at?: string | null;
  cancelled_by?: string | null;
  cancellation_reason?: string | null;
  created_at: string;
}

export interface TripFinancials {
  id: string;
  trip_id: string;
  invoice_no?: string | null;
  invoice_date?: string | null;
  due_date?: string | null;
  client_freight: number;
  client_halting: number;
  extra_charges: number;
  total_client_bill: number;
  truck_hire: number;
  truck_halting: number;
  total_truck_pay: number;
  gross_profit: number;
  margin_pct: number;
  client_adv_recd: number;
  client_bal_recd: number;
  client_pending: number;
  truck_adv_paid: number;
  truck_bal_paid: number;
  truck_pending: number;
  trip_cash_flow: number;
  admin_credit_override: boolean;
  updated_at: string;
}

export interface PaymentEvent {
  id: string;
  trip_id: string;
  event_type: PaymentEventType;
  rail: PaymentRail;
  amount: number;
  utr_number?: string | null;
  transfer_id?: string | null;
  status: 'PENDING' | 'SUCCESS' | 'FAILED';
  raw_payload?: Record<string, unknown>;
  created_at: string;
}

export interface TripWaypoint {
  id: string;
  trip_id: string;
  seq_order: number;
  stop_type: 'PICKUP' | 'DROP';
  location_name: string;
  address?: string | null;
  city?: string | null;
  contact_name?: string | null;
  contact_phone?: string | null;
  arrived_at?: string | null;
  departed_at?: string | null;
  notes?: string | null;
  created_at: string;
}

export interface TripBundle {
  trip: Trip;
  client: Client;
  vehicle: Vehicle | null;
  financials: TripFinancials;
  payment_events: PaymentEvent[];
  waypoints?: TripWaypoint[];
}

/**
 * Strictly rate-isolated projection for Driver Mobile PWA.
 * Never includes client_freight, truck_hire, gross_profit, or Khata balances.
 */
export interface DriverTripView {
  id: string;
  lr_number: string;
  trip_date: string;
  origin_hub: string;
  destination_hub: string;
  consignor_name: string;
  consignee_name?: string | null;
  consignee_address?: string | null;
  goods_description?: string | null;
  no_of_pkgs?: number | null;
  charged_weight_kg?: number | null;
  party_invoice_no?: string | null;
  eway_bill_no?: string | null;
  vehicle_number: string;
  vehicle_type: string;
  driver_name: string;
  driver_phone: string;
  driver_dl_no?: string | null;
  owner_name?: string | null;
  owner_phone?: string | null;
  bolt_seal_number?: string | null;
  pod_status: PodStatus;
  kyc_complete: boolean;
  kyc_passed_count: number;
  reported_at?: string | null;
  expected_delivery_at?: string | null;
  eta_source?: 'MANUAL' | 'GPS_ESTIMATE' | null;
  eta_updated_at?: string | null;
  unloaded_at?: string | null;
  firm_trade_name?: string;
  firm_gstin?: string;
  dispatch_phone?: string;
  empty_photo_url?: string | null;
  loading_50_photo_url?: string | null;
  loading_100_photo_url?: string | null;
  seal_photo_url?: string | null;
  pod_photo_url?: string | null;
  pod_otp_required?: boolean;
  pod_otp_verified_at?: string | null;
  pod_otp_attempts?: number;
  pod_otp_locked?: boolean;
  detention_free_hours?: number;
  waypoints?: TripWaypoint[];
}

export interface SessionContext {
  role: UserRole;
  uid: string;
  displayName?: string;
  email?: string;
  phone?: string;
  clientId?: string;
  fleetId?: string;
  ownerPan?: string;
  ownerPhone?: string;
  driverTripId?: string;
  isDemo: boolean;
}

export interface PartnerDriver {
  id: string;
  fleet_id?: string | null;
  owner_pan: string;
  owner_phone?: string | null;
  driver_name: string;
  driver_phone: string;
  driver_dl_no: string;
  dl_verified_sarathi: boolean;
  aadhaar_last4?: string | null;
  assigned_vehicle_id?: string | null;
  created_at: string;
}

export interface HaltingClaim {
  id: string;
  fleet_id?: string | null;
  trip_id: string;
  lr_number: string;
  owner_pan: string;
  days: number;
  rate_per_day: number;
  amount: number;
  reason?: string | null;
  evidence_ref?: string | null;
  client_amount?: number | null;
  truck_amount?: number | null;
  review_note?: string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  created_at: string;
}

export interface QuoteLead {
  id: string;
  contact_name: string;
  company_name: string;
  phone_whatsapp: string;
  origin_hub: string;
  destination_hub: string;
  vehicle_type: string;
  request_type: 'SPOT_QUOTE' | 'VENDOR_PACKET';
  notes?: string | null;
  status: 'NEW' | 'QUOTED' | 'CONVERTED';
  created_at: string;
}

export interface PublicTrackStatus {
  lr_number: string;
  trip_date: string;
  origin_hub: string;
  destination_hub: string;
  vehicle_type: string;
  kyc_complete: boolean;
  bolt_seal_number?: string | null;
  pod_status: PodStatus;
  reported_at?: string | null;
  expected_delivery_at?: string | null;
  eta_source?: 'MANUAL' | 'GPS_ESTIMATE' | null;
  eta_updated_at?: string | null;
  unloaded_at?: string | null;
}

export interface PortalUser {
  id: string;
  email: string;
  phone?: string | null;
  password_hash?: string | null;
  firebase_uid?: string | null;
  role: Exclude<UserRole, 'driver'>;
  display_name: string;
  client_id?: string | null;
  fleet_id?: string | null;
  owner_pan?: string | null;
  owner_phone?: string | null;
  is_active?: boolean;
  disabled_at?: string | null;
  disabled_reason?: string | null;
  updated_at?: string | null;
  created_at: string;
}

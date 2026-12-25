import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { cache } from 'react';
import {
  Client,
  ClientAccountChangeFields,
  ClientInvoiceChangeFields,
  ClientAccountChangeRequest,
  ClientLocation,
  DriverTripView,
  FirmSettings,
  Fleet,
  FleetMember,
  FleetMemberRole,
  HaltingClaim,
  InvoiceDispute,
  InvoiceDisputeStatus,
  KycChecklistState,
  PartnerDriver,
  PaymentEvent,
  PaymentEventType,
  PaymentRail,
  PodStatus,
  PortalUser,
  PublicTrackStatus,
  QuoteLead,
  RecurringBookingFrequency,
  RecurringBookingStatus,
  RecurringBookingTemplate,
  Trip,
  TripBundle,
  TripFinancials,
  TripWaypoint,
  Vehicle,
} from '@/types/freight';
import {
  createSupabaseAdminClient,
  isSupabaseAdminConfigured,
} from '@/lib/supabase/server';
import { resolveSignedUrl } from '@/lib/supabase/storage';
import {
  buildKycState,
  createInitialSandboxDb,
  recomputeFinancials,
  SandboxDatabase,
} from '@/lib/data/sandboxSeed';
import { TEN_POINT_KYC_STEPS } from '@/lib/constants/rateCard';
import { MAX_POD_OTP_ATTEMPTS } from '@/lib/utils/operations';

function generatePodOtpCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

const SANDBOX_FILE = path.join(process.cwd(), '.data', 'sandbox-db.json');

let memoryFallbackDb: SandboxDatabase | null = null;

function readSandboxDb(): SandboxDatabase {
  try {
    if (fs.existsSync(SANDBOX_FILE)) {
      const raw = fs.readFileSync(SANDBOX_FILE, 'utf8');
      const parsed = JSON.parse(raw) as SandboxDatabase;
      if (!parsed.portal_users || parsed.portal_users.length === 0) {
        parsed.portal_users = createInitialSandboxDb().portal_users;
        writeSandboxDb(parsed);
      }
      if (!parsed.drivers) {
        parsed.drivers = createInitialSandboxDb().drivers;
        writeSandboxDb(parsed);
      }
      if (!parsed.halting_claims) {
        parsed.halting_claims = [];
        writeSandboxDb(parsed);
      }
      if (!parsed.quote_leads) {
        parsed.quote_leads = createInitialSandboxDb().quote_leads;
        writeSandboxDb(parsed);
      }
      if (!parsed.client_locations) {
        parsed.client_locations = [];
        writeSandboxDb(parsed);
      }
      if (!parsed.client_account_change_requests) {
        parsed.client_account_change_requests = [];
        writeSandboxDb(parsed);
      }
      if (!parsed.recurring_booking_templates) {
        parsed.recurring_booking_templates = [];
        writeSandboxDb(parsed);
      }
      if (!parsed.trip_waypoints) {
        parsed.trip_waypoints = [];
        writeSandboxDb(parsed);
      }
      if (!parsed.invoice_disputes) {
        parsed.invoice_disputes = [];
        writeSandboxDb(parsed);
      }
      if (!parsed.fleets || !parsed.fleet_members) {
        backfillSandboxFleets(parsed);
        writeSandboxDb(parsed);
      }
      if (!parsed.firm_settings.detention_free_hours_default) {
        parsed.firm_settings.detention_free_hours_default = 24;
      }
      return parsed;
    }
    const seed = createInitialSandboxDb();
    writeSandboxDb(seed);
    return seed;
  } catch {
    if (!memoryFallbackDb) memoryFallbackDb = createInitialSandboxDb();
    return memoryFallbackDb;
  }
}

function writeSandboxDb(db: SandboxDatabase): void {
  memoryFallbackDb = db;
  try {
    fs.mkdirSync(path.dirname(SANDBOX_FILE), { recursive: true });
    fs.writeFileSync(SANDBOX_FILE, JSON.stringify(db, null, 2), 'utf8');
  } catch {
    // Read-only filesystem fallback uses memoryFallbackDb
  }
}

export function getStorageMode(): 'SUPABASE' | 'SANDBOX' {
  return isSupabaseAdminConfigured() ? 'SUPABASE' : 'SANDBOX';
}

async function signFirmDocs(firm: FirmSettings): Promise<FirmSettings> {
  const [doc_gst_reg06_url, doc_pan_card_url, doc_cancelled_cheque_url, doc_udyam_cert_url] =
    await Promise.all([
      resolveSignedUrl(firm.doc_gst_reg06_url),
      resolveSignedUrl(firm.doc_pan_card_url),
      resolveSignedUrl(firm.doc_cancelled_cheque_url),
      resolveSignedUrl(firm.doc_udyam_cert_url),
    ]);
  return {
    ...firm,
    doc_gst_reg06_url,
    doc_pan_card_url,
    doc_cancelled_cheque_url,
    doc_udyam_cert_url,
  };
}

export const getFirmSettings = cache(async (): Promise<FirmSettings> => {
  if (!isSupabaseAdminConfigured()) {
    return signFirmDocs(readSandboxDb().firm_settings);
  }
  const sb = createSupabaseAdminClient();
  const { data } = await sb.from('firm_settings').select('*').eq('id', 1).single();
  return signFirmDocs((data as FirmSettings) || createInitialSandboxDb().firm_settings);
});

export async function updateFirmSettings(patch: Partial<FirmSettings>): Promise<FirmSettings> {
  const sanitizedPatch: Partial<FirmSettings> = { ...patch };
  for (const field of [
    'doc_gst_reg06_url',
    'doc_pan_card_url',
    'doc_cancelled_cheque_url',
    'doc_udyam_cert_url',
  ] as const) {
    const val = sanitizedPatch[field];
    if (
      typeof val === 'string' &&
      !val.startsWith('sandbox:') &&
      !val.startsWith('kyc-docs:')
    ) {
      delete sanitizedPatch[field];
    }
  }

  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    db.firm_settings = {
      ...db.firm_settings,
      ...sanitizedPatch,
      updated_at: new Date().toISOString(),
    };
    writeSandboxDb(db);
    return signFirmDocs(db.firm_settings);
  }
  const sb = createSupabaseAdminClient();
  const { data, error } = await sb
    .from('firm_settings')
    .update({ ...sanitizedPatch, updated_at: new Date().toISOString() })
    .eq('id', 1)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return signFirmDocs(data as FirmSettings);
}

export async function listClients(): Promise<Client[]> {
  if (!isSupabaseAdminConfigured()) {
    return readSandboxDb().clients;
  }
  const sb = createSupabaseAdminClient();
  const { data, error } = await sb
    .from('clients')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data || []) as Client[];
}

export async function getClientById(clientId: string): Promise<Client | null> {
  if (!isSupabaseAdminConfigured()) {
    return readSandboxDb().clients.find((client) => client.id === clientId) || null;
  }
  const { data, error } = await createSupabaseAdminClient()
    .from('clients')
    .select('*')
    .eq('id', clientId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as Client | null) || null;
}

export async function listClientAccountChangeRequests(
  clientId?: string
): Promise<
  Array<
    ClientAccountChangeRequest & {
      client?: Pick<Client, 'company_name' | 'gstin'>;
      trip?: { lr_number: string };
    }
  >
> {
  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    return db.client_account_change_requests
      .filter((request) => !clientId || request.client_id === clientId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((request) => {
        const client = db.clients.find((item) => item.id === request.client_id);
        const trip = request.trip_id
          ? db.trips.find((item) => item.id === request.trip_id)
          : undefined;
        return {
          ...request,
          ...(client ? { client: { company_name: client.company_name, gstin: client.gstin } } : {}),
          ...(trip ? { trip: { lr_number: trip.lr_number } } : {}),
        };
      });
  }
  let query = createSupabaseAdminClient()
    .from('client_account_change_requests')
    .select('*, clients(company_name, gstin), trips(lr_number)')
    .order('created_at', { ascending: false })
    .limit(200);
  if (clientId) query = query.eq('client_id', clientId);
  const { data, error } = await query;
  if (error) throw new Error(`Unable to load account change requests: ${error.message}`);
  return (data || []) as Array<
    ClientAccountChangeRequest & {
      client?: Pick<Client, 'company_name' | 'gstin'>;
      trip?: { lr_number: string };
    }
  >;
}

export async function createClientAccountChangeRequest(input: {
  client_id: string;
  trip_id: string | null;
  request_type: ClientAccountChangeRequest['request_type'];
  created_by: string;
  requested_changes: Partial<ClientAccountChangeFields & ClientInvoiceChangeFields>;
  reason: string;
}): Promise<ClientAccountChangeRequest> {
  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    if (
      db.client_account_change_requests.some(
        (request) => request.client_id === input.client_id && request.status === 'PENDING'
      )
    ) {
      throw new Error('An account change request is already pending.');
    }
    const request: ClientAccountChangeRequest = {
      ...input,
      id: crypto.randomUUID(),
      status: 'PENDING',
      review_note: null,
      reviewed_by: null,
      created_at: new Date().toISOString(),
      reviewed_at: null,
    };
    db.client_account_change_requests.unshift(request);
    writeSandboxDb(db);
    return request;
  }
  const { data, error } = await createSupabaseAdminClient()
    .from('client_account_change_requests')
    .insert(input)
    .select('*')
    .single();
  if (error) throw new Error(`Unable to create account change request: ${error.message}`);
  return data as ClientAccountChangeRequest;
}

export async function resolveClientAccountChangeRequest(input: {
  request_id: string;
  reviewer_id: string;
  approved: boolean;
  review_note: string;
  correlation_id?: string;
  tenant_id_hash?: string;
}): Promise<ClientAccountChangeRequest> {
  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    const request = db.client_account_change_requests.find(
      (item) => item.id === input.request_id && item.status === 'PENDING'
    );
    if (!request) throw new Error('Pending account change request not found.');
    if (input.approved) {
      if (request.request_type === 'ACCOUNT_UPDATE') {
        const client = db.clients.find((item) => item.id === request.client_id);
        if (!client) throw new Error('Client account for request was not found.');
        Object.assign(client, request.requested_changes);
      } else {
        const trip = db.trips.find(
          (item) => item.id === request.trip_id && item.client_id === request.client_id
        );
        const financials = db.financials.find((item) => item.trip_id === request.trip_id);
        if (!trip || !financials) throw new Error('Client invoice for request was not found.');
        if (
          request.requested_changes.invoice_no &&
          db.financials.some(
            (item) =>
              item.trip_id !== request.trip_id &&
              item.invoice_no === request.requested_changes.invoice_no
          )
        ) {
          throw new Error('Invoice number is already assigned to another invoice.');
        }
        Object.assign(financials, request.requested_changes);
      }
    }
    request.status = input.approved ? 'APPROVED' : 'REJECTED';
    request.review_note = input.review_note || null;
    request.reviewed_by = input.reviewer_id;
    request.reviewed_at = new Date().toISOString();
    writeSandboxDb(db);
    return request;
  }
  const { data, error } = await createSupabaseAdminClient().rpc(
    'resolve_client_account_change',
    {
      p_request_id: input.request_id,
      p_reviewer_id: input.reviewer_id,
      p_approved: input.approved,
      p_review_note: input.review_note,
      p_correlation_id: input.correlation_id || null,
      p_tenant_id_hash: input.tenant_id_hash || null,
    }
  );
  if (error) throw new Error(error.message);
  if (!data) throw new Error('Account change decision was not returned by the database.');
  return data as ClientAccountChangeRequest;
}

function createConflictError(message: string): Error & { status: number } {
  const err = new Error(message) as Error & { status: number };
  err.status = 409;
  return err;
}

function backfillSandboxFleets(db: SandboxDatabase): void {
  const now = new Date().toISOString();
  const fleets: Fleet[] = Array.isArray(db.fleets) ? [...db.fleets] : [];
  const members: FleetMember[] = Array.isArray(db.fleet_members)
    ? [...db.fleet_members]
    : [];

  const getOrCreateFleet = (
    panRaw: string | null | undefined,
    nameRaw: string | null | undefined,
    phoneRaw: string | null | undefined
  ): Fleet | null => {
    const pan = (panRaw || '').trim().toUpperCase();
    if (pan.length !== 10) return null;
    let found = fleets.find((f) => f.owner_pan === pan);
    if (!found) {
      const id =
        pan === 'ABFPS4512K'
          ? 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01'
          : pan === 'AAKFB2210R'
            ? 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa02'
            : crypto.randomUUID();
      found = {
        id,
        name: (nameRaw || `Fleet ${pan}`).trim(),
        owner_pan: pan,
        owner_phone: phoneRaw || null,
        created_at: now,
        updated_at: now,
      };
      fleets.push(found);
    }
    return found;
  };

  for (const user of db.portal_users) {
    if (user.role === 'partner' && !user.fleet_id && user.owner_pan) {
      const fleet = getOrCreateFleet(user.owner_pan, user.display_name, user.owner_phone || user.phone);
      if (fleet) user.fleet_id = fleet.id;
    }
  }

  for (const vehicle of db.vehicles) {
    if (!vehicle.fleet_id) {
      // Preserve seeded Sharma Fleet attachment where demo-partner-01 owns two vehicles under same phone.
      const matchedOwner =
        vehicle.owner_auth_uid === 'demo-partner-01'
          ? fleets.find((f) => f.id === 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01')
          : null;
      const fleet =
        matchedOwner ||
        getOrCreateFleet(vehicle.owner_pan, vehicle.owner_name, vehicle.owner_phone);
      if (fleet) vehicle.fleet_id = fleet.id;
    }
  }

  for (const driver of db.drivers) {
    if (!driver.fleet_id) {
      const fleet = getOrCreateFleet(driver.owner_pan, null, driver.owner_phone);
      if (fleet) driver.fleet_id = fleet.id;
    }
  }

  for (const claim of db.halting_claims) {
    if (!claim.fleet_id) {
      const fleet = getOrCreateFleet(claim.owner_pan, null, null);
      if (fleet) claim.fleet_id = fleet.id;
    }
  }

  for (const user of db.portal_users) {
    if (user.role === 'partner' && user.fleet_id) {
      const exists = members.some(
        (m) => m.fleet_id === user.fleet_id && m.user_id === user.id
      );
      if (!exists) {
        members.push({
          id: crypto.randomUUID(),
          fleet_id: user.fleet_id,
          user_id: user.id,
          member_role: 'OWNER',
          is_active: user.is_active ?? true,
          created_at: now,
        });
      }
    }
  }

  db.fleets = fleets;
  db.fleet_members = members;
}

export async function findFleetById(fleetId: string): Promise<Fleet | null> {
  if (!isSupabaseAdminConfigured()) {
    return readSandboxDb().fleets.find((f) => f.id === fleetId) || null;
  }
  const { data, error } = await createSupabaseAdminClient()
    .from('fleets')
    .select('*')
    .eq('id', fleetId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data as Fleet | null;
}

export async function findFleetByOwnerPan(ownerPan: string): Promise<Fleet | null> {
  const pan = ownerPan.trim().toUpperCase();
  if (!pan) return null;
  if (!isSupabaseAdminConfigured()) {
    return readSandboxDb().fleets.find((f) => f.owner_pan.toUpperCase() === pan) || null;
  }
  const { data, error } = await createSupabaseAdminClient()
    .from('fleets')
    .select('*')
    .eq('owner_pan', pan)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data as Fleet | null;
}

export async function findClientByGstin(gstin: string): Promise<Client | null> {
  const normalized = gstin.trim().toUpperCase();
  if (!normalized) return null;
  if (!isSupabaseAdminConfigured()) {
    return readSandboxDb().clients.find((c) => c.gstin.toUpperCase() === normalized) || null;
  }
  const { data, error } = await createSupabaseAdminClient()
    .from('clients')
    .select('*')
    .eq('gstin', normalized)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data as Client | null;
}

export async function findVehicleByNumber(vehicleNumber: string): Promise<Vehicle | null> {
  const normalized = vehicleNumber.trim().toUpperCase().replace(/\s+/g, '');
  if (!normalized) return null;
  if (!isSupabaseAdminConfigured()) {
    return (
      readSandboxDb().vehicles.find(
        (v) => v.vehicle_number.toUpperCase().replace(/\s+/g, '') === normalized
      ) || null
    );
  }
  const { data, error } = await createSupabaseAdminClient()
    .from('vehicles')
    .select('*')
    .eq('vehicle_number', normalized)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data as Vehicle | null;
}

export async function rollbackSignupEntities(ids: {
  clientId?: string;
  fleetId?: string;
  vehicleId?: string;
  userId?: string;
}): Promise<void> {
  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    if (ids.userId) {
      db.fleet_members = db.fleet_members.filter((m) => m.user_id !== ids.userId);
      db.portal_users = db.portal_users.filter((u) => u.id !== ids.userId);
    }
    if (ids.vehicleId) {
      db.vehicles = db.vehicles.filter((v) => v.id !== ids.vehicleId);
    }
    if (ids.fleetId) {
      db.fleets = db.fleets.filter((f) => f.id !== ids.fleetId);
    }
    if (ids.clientId) {
      db.clients = db.clients.filter((c) => c.id !== ids.clientId);
    }
    writeSandboxDb(db);
    return;
  }

  const sb = createSupabaseAdminClient();
  if (ids.userId) {
    await sb.from('fleet_members').delete().eq('user_id', ids.userId);
    await sb.from('portal_users').delete().eq('id', ids.userId);
  }
  if (ids.vehicleId) {
    await sb.from('vehicles').delete().eq('id', ids.vehicleId);
  }
  if (ids.fleetId) {
    await sb.from('fleets').delete().eq('id', ids.fleetId);
  }
  if (ids.clientId) {
    await sb.from('clients').delete().eq('id', ids.clientId);
  }
}

export async function createFleetRecord(input: {
  name: string;
  owner_pan: string;
  owner_phone?: string | null;
}): Promise<Fleet> {
  const pan = input.owner_pan.trim().toUpperCase();
  const now = new Date().toISOString();
  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    if (db.fleets.some((f) => f.owner_pan.toUpperCase() === pan)) {
      throw createConflictError('A fleet is already registered for this owner PAN.');
    }
    const fleet: Fleet = {
      id: crypto.randomUUID(),
      name: input.name.trim(),
      owner_pan: pan,
      owner_phone: input.owner_phone || null,
      created_at: now,
      updated_at: now,
    };
    db.fleets.push(fleet);
    writeSandboxDb(db);
    return fleet;
  }
  const { data, error } = await createSupabaseAdminClient()
    .from('fleets')
    .insert({
      name: input.name.trim(),
      owner_pan: pan,
      owner_phone: input.owner_phone || null,
    })
    .select('*')
    .single();
  if (error) {
    if (error.code === '23505') {
      throw createConflictError('A fleet is already registered for this owner PAN.');
    }
    throw new Error(error.message);
  }
  return data as Fleet;
}

export async function addFleetMember(input: {
  fleet_id: string;
  user_id: string;
  member_role?: FleetMemberRole;
}): Promise<FleetMember> {
  const now = new Date().toISOString();
  const role: FleetMemberRole = input.member_role || 'OWNER';
  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    const existing = db.fleet_members.find(
      (m) => m.fleet_id === input.fleet_id && m.user_id === input.user_id
    );
    if (existing) return existing;
    const record: FleetMember = {
      id: crypto.randomUUID(),
      fleet_id: input.fleet_id,
      user_id: input.user_id,
      member_role: role,
      is_active: true,
      created_at: now,
    };
    db.fleet_members.push(record);
    writeSandboxDb(db);
    return record;
  }
  const { data, error } = await createSupabaseAdminClient()
    .from('fleet_members')
    .upsert(
      {
        fleet_id: input.fleet_id,
        user_id: input.user_id,
        member_role: role,
        is_active: true,
      },
      { onConflict: 'fleet_id,user_id' }
    )
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as FleetMember;
}

export async function isUserActiveFleetMember(
  userId: string,
  fleetId: string
): Promise<boolean> {
  if (!isSupabaseAdminConfigured()) {
    return readSandboxDb().fleet_members.some(
      (m) => m.user_id === userId && m.fleet_id === fleetId && m.is_active
    );
  }
  const { data, error } = await createSupabaseAdminClient()
    .from('fleet_members')
    .select('is_active')
    .eq('user_id', userId)
    .eq('fleet_id', fleetId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return Boolean(data?.is_active);
}

export function advanceRecurringRunDate(
  dateStr: string,
  frequency: RecurringBookingFrequency,
  dayOfMonth?: number | null
): string {
  const base = /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
    ? new Date(`${dateStr}T00:00:00.000Z`)
    : new Date();
  if (frequency === 'DAILY') {
    base.setUTCDate(base.getUTCDate() + 1);
  } else if (frequency === 'WEEKLY') {
    base.setUTCDate(base.getUTCDate() + 7);
  } else if (frequency === 'BIWEEKLY') {
    base.setUTCDate(base.getUTCDate() + 14);
  } else if (frequency === 'MONTHLY') {
    const year = base.getUTCFullYear();
    const month = base.getUTCMonth() + 1;
    const targetDay = Math.min(Math.max(dayOfMonth || base.getUTCDate(), 1), 28);
    const next = new Date(Date.UTC(year, month, targetDay));
    return next.toISOString().slice(0, 10);
  }
  return base.toISOString().slice(0, 10);
}

export async function listClientLocations(
  clientId: string,
  options?: { includeArchived?: boolean }
): Promise<ClientLocation[]> {
  const includeArchived = Boolean(options?.includeArchived);
  if (!isSupabaseAdminConfigured()) {
    return readSandboxDb()
      .client_locations.filter(
        (location) =>
          location.client_id === clientId && (includeArchived || !location.is_archived)
      )
      .sort((a, b) => {
        if (Boolean(b.is_default) !== Boolean(a.is_default)) {
          return b.is_default ? 1 : -1;
        }
        return a.created_at.localeCompare(b.created_at);
      });
  }
  let query = createSupabaseAdminClient()
    .from('client_locations')
    .select('*')
    .eq('client_id', clientId);
  if (!includeArchived) {
    query = query.eq('is_archived', false);
  }
  const { data, error } = await query
    .order('is_default', { ascending: false })
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  return (data || []) as ClientLocation[];
}

export async function createClientLocation(
  input: Omit<ClientLocation, 'id' | 'created_at'>
): Promise<ClientLocation> {
  const normalizedName = input.name.trim().toLowerCase();
  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    const dup = db.client_locations.find(
      (loc) =>
        loc.client_id === input.client_id &&
        !loc.is_archived &&
        loc.name.trim().toLowerCase() === normalizedName
    );
    if (dup) {
      throw createConflictError(`A pickup location named "${input.name.trim()}" already exists.`);
    }
    const isDefault = Boolean(input.is_default) && !input.is_archived;
    if (isDefault) {
      db.client_locations = db.client_locations.map((loc) =>
        loc.client_id === input.client_id ? { ...loc, is_default: false } : loc
      );
    }
    const record: ClientLocation = {
      ...input,
      is_default: isDefault,
      is_archived: Boolean(input.is_archived),
      id: crypto.randomUUID(),
      created_at: new Date().toISOString(),
    };
    db.client_locations.push(record);
    writeSandboxDb(db);
    return record;
  }
  const sb = createSupabaseAdminClient();
  const { data: existing } = await sb
    .from('client_locations')
    .select('id, name')
    .eq('client_id', input.client_id)
    .eq('is_archived', false);
  if (
    (existing || []).some((row) => String(row.name || '').trim().toLowerCase() === normalizedName)
  ) {
    throw createConflictError(`A pickup location named "${input.name.trim()}" already exists.`);
  }
  const isDefault = Boolean(input.is_default) && !input.is_archived;
  if (isDefault) {
    await sb
      .from('client_locations')
      .update({ is_default: false })
      .eq('client_id', input.client_id)
      .eq('is_default', true);
  }
  const { data, error } = await sb
    .from('client_locations')
    .insert({
      ...input,
      is_default: isDefault,
      is_archived: Boolean(input.is_archived),
    })
    .select('*')
    .single();
  if (error) {
    if (error.code === '23505') {
      throw createConflictError('A default or duplicate location already exists.');
    }
    throw new Error(error.message);
  }
  return data as ClientLocation;
}

export async function updateClientLocation(
  locationId: string,
  clientId: string,
  patch: Partial<
    Pick<
      ClientLocation,
      'name' | 'address' | 'city' | 'contact_name' | 'contact_phone' | 'is_default' | 'is_archived'
    >
  >
): Promise<ClientLocation | null> {
  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    const idx = db.client_locations.findIndex(
      (loc) => loc.id === locationId && loc.client_id === clientId
    );
    if (idx === -1) return null;
    const current = db.client_locations[idx];
    const nextArchived = patch.is_archived !== undefined ? patch.is_archived : Boolean(current.is_archived);
    const nextDefault = nextArchived
      ? false
      : patch.is_default !== undefined
        ? patch.is_default
        : Boolean(current.is_default);
    const nextName = patch.name !== undefined ? patch.name.trim() : current.name;
    if (!nextArchived) {
      const dup = db.client_locations.find(
        (loc) =>
          loc.id !== locationId &&
          loc.client_id === clientId &&
          !loc.is_archived &&
          loc.name.trim().toLowerCase() === nextName.toLowerCase()
      );
      if (dup) {
        throw createConflictError(`A pickup location named "${nextName}" already exists.`);
      }
    }
    if (nextDefault) {
      db.client_locations = db.client_locations.map((loc) =>
        loc.client_id === clientId && loc.id !== locationId ? { ...loc, is_default: false } : loc
      );
    }
    const updated: ClientLocation = {
      ...current,
      ...patch,
      name: nextName,
      is_archived: nextArchived,
      is_default: nextDefault,
    };
    db.client_locations[idx] = updated;
    writeSandboxDb(db);
    return updated;
  }

  const sb = createSupabaseAdminClient();
  const existing = await getClientLocation(locationId, clientId);
  if (!existing) return null;
  const nextArchived = patch.is_archived !== undefined ? patch.is_archived : Boolean(existing.is_archived);
  const nextDefault = nextArchived
    ? false
    : patch.is_default !== undefined
      ? patch.is_default
      : Boolean(existing.is_default);
  const nextName = patch.name !== undefined ? patch.name.trim() : existing.name;

  if (!nextArchived && patch.name !== undefined) {
    const { data: peers } = await sb
      .from('client_locations')
      .select('id, name')
      .eq('client_id', clientId)
      .eq('is_archived', false)
      .neq('id', locationId);
    if (
      (peers || []).some(
        (row) => String(row.name || '').trim().toLowerCase() === nextName.toLowerCase()
      )
    ) {
      throw createConflictError(`A pickup location named "${nextName}" already exists.`);
    }
  }
  if (nextDefault) {
    await sb
      .from('client_locations')
      .update({ is_default: false })
      .eq('client_id', clientId)
      .eq('is_default', true)
      .neq('id', locationId);
  }
  const { data, error } = await sb
    .from('client_locations')
    .update({
      ...patch,
      name: nextName,
      is_archived: nextArchived,
      is_default: nextDefault,
    })
    .eq('id', locationId)
    .eq('client_id', clientId)
    .select('*')
    .single();
  if (error) {
    if (error.code === '23505') {
      throw createConflictError('A default or duplicate location already exists.');
    }
    throw new Error(error.message);
  }
  return data as ClientLocation;
}

export async function deleteOrArchiveClientLocation(
  locationId: string,
  clientId: string
): Promise<{ action: 'deleted' | 'archived'; location: ClientLocation } | null> {
  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    const idx = db.client_locations.findIndex(
      (loc) => loc.id === locationId && loc.client_id === clientId
    );
    if (idx === -1) return null;
    const isReferenced = db.trips.some((t) => t.shipper_location_id === locationId);
    if (isReferenced) {
      const updated: ClientLocation = {
        ...db.client_locations[idx],
        is_archived: true,
        is_default: false,
      };
      db.client_locations[idx] = updated;
      writeSandboxDb(db);
      return { action: 'archived', location: updated };
    }
    const [removed] = db.client_locations.splice(idx, 1);
    writeSandboxDb(db);
    return { action: 'deleted', location: removed };
  }
  const sb = createSupabaseAdminClient();
  const existing = await getClientLocation(locationId, clientId);
  if (!existing) return null;
  const { count } = await sb
    .from('trips')
    .select('id', { count: 'exact', head: true })
    .eq('shipper_location_id', locationId);
  if ((count || 0) > 0) {
    const { data, error } = await sb
      .from('client_locations')
      .update({ is_archived: true, is_default: false })
      .eq('id', locationId)
      .eq('client_id', clientId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { action: 'archived', location: data as ClientLocation };
  }
  const { error } = await sb
    .from('client_locations')
    .delete()
    .eq('id', locationId)
    .eq('client_id', clientId);
  if (error) throw new Error(error.message);
  return { action: 'deleted', location: existing };
}

export async function getClientLocation(
  locationId: string,
  clientId: string
): Promise<ClientLocation | null> {
  if (!isSupabaseAdminConfigured()) {
    return readSandboxDb().client_locations.find(
      (location) => location.id === locationId && location.client_id === clientId
    ) || null;
  }
  const { data, error } = await createSupabaseAdminClient()
    .from('client_locations')
    .select('*')
    .eq('id', locationId)
    .eq('client_id', clientId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data as ClientLocation | null;
}

export async function createClientRecord(
  input: Omit<Client, 'id' | 'created_at'>
): Promise<Client> {
  const normalized: Omit<Client, 'id' | 'created_at'> = {
    ...input,
    credit_limit_inr:
      input.credit_limit_inr === undefined ? null : input.credit_limit_inr,
    credit_hold: Boolean(input.credit_hold),
  };
  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    const record: Client = {
      ...normalized,
      id: crypto.randomUUID(),
      created_at: new Date().toISOString(),
    };
    db.clients.unshift(record);
    writeSandboxDb(db);
    return record;
  }
  const sb = createSupabaseAdminClient();
  const { data, error } = await sb.from('clients').insert(normalized).select('*').single();
  if (error) throw new Error(error.message);
  return data as Client;
}

export async function updateClientCreditControls(
  clientId: string,
  patch: {
    credit_limit_inr?: number | null;
    credit_hold?: boolean;
  }
): Promise<Client> {
  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    const idx = db.clients.findIndex((c) => c.id === clientId);
    if (idx === -1) throw new Error('Client not found');
    const updated: Client = {
      ...db.clients[idx],
      ...(patch.credit_limit_inr !== undefined
        ? { credit_limit_inr: patch.credit_limit_inr }
        : {}),
      ...(patch.credit_hold !== undefined
        ? { credit_hold: Boolean(patch.credit_hold) }
        : {}),
    };
    db.clients[idx] = updated;
    writeSandboxDb(db);
    return updated;
  }
  const sb = createSupabaseAdminClient();
  const updates: Record<string, unknown> = {};
  if (patch.credit_limit_inr !== undefined) {
    updates.credit_limit_inr = patch.credit_limit_inr;
  }
  if (patch.credit_hold !== undefined) {
    updates.credit_hold = Boolean(patch.credit_hold);
  }
  const { data, error } = await sb
    .from('clients')
    .update(updates)
    .eq('id', clientId)
    .select('*')
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error('Client not found');
  return data as Client;
}

export async function listVehicles(filters?: {
  fleetId?: string;
  ownerPan?: string;
  ownerPhone?: string;
}): Promise<Vehicle[]> {
  if (!isSupabaseAdminConfigured()) {
    return readSandboxDb().vehicles.filter((vehicle) => {
      if (!filters?.fleetId && !filters?.ownerPan && !filters?.ownerPhone) return true;
      if (filters.fleetId && vehicle.fleet_id) {
        return vehicle.fleet_id === filters.fleetId;
      }
      return Boolean(
        (filters.ownerPan && vehicle.owner_pan === filters.ownerPan) ||
          (filters.ownerPhone && vehicle.owner_phone === filters.ownerPhone)
      );
    });
  }
  const sb = createSupabaseAdminClient();
  const queries = [];
  if (filters?.fleetId) {
    queries.push(sb.from('vehicles').select('*').eq('fleet_id', filters.fleetId));
    if (filters.ownerPan) {
      queries.push(
        sb.from('vehicles').select('*').is('fleet_id', null).eq('owner_pan', filters.ownerPan)
      );
    }
    if (filters.ownerPhone) {
      queries.push(
        sb.from('vehicles').select('*').is('fleet_id', null).eq('owner_phone', filters.ownerPhone)
      );
    }
  } else {
    if (filters?.ownerPan) {
      queries.push(
        sb.from('vehicles').select('*').eq('owner_pan', filters.ownerPan)
      );
    }
    if (filters?.ownerPhone) {
      queries.push(
        sb.from('vehicles').select('*').eq('owner_phone', filters.ownerPhone)
      );
    }
  }
  if (queries.length === 0) {
    const { data, error } = await sb
      .from('vehicles')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data || []) as Vehicle[];
  }

  const results = await Promise.all(queries);
  const byId = new Map<string, Vehicle>();
  for (const result of results) {
    if (result.error) throw new Error(result.error.message);
    for (const row of result.data || []) byId.set(row.id, row as Vehicle);
  }
  return [...byId.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function createVehicleRecord(
  input: Omit<Vehicle, 'id' | 'created_at'>
): Promise<Vehicle> {
  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    const record: Vehicle = {
      ...input,
      id: crypto.randomUUID(),
      created_at: new Date().toISOString(),
    };
    db.vehicles.unshift(record);
    writeSandboxDb(db);
    return record;
  }
  const sb = createSupabaseAdminClient();
  const { data, error } = await sb.from('vehicles').insert(input).select('*').single();
  if (error) throw new Error(error.message);
  return data as Vehicle;
}

export async function updateVehicleCompliance(
  vehicleId: string,
  patch: Partial<
    Pick<
      Vehicle,
      | 'tds_declaration_signed'
      | 'rc_verified_mparivahan'
      | 'bs6_ncr_compliant'
      | 'emission_class'
      | 'puc_expiry'
      | 'is_blacklisted'
    >
  >
): Promise<Vehicle> {
  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    const idx = db.vehicles.findIndex((v) => v.id === vehicleId);
    if (idx === -1) throw new Error('Vehicle not found');
    db.vehicles[idx] = { ...db.vehicles[idx], ...patch };
    writeSandboxDb(db);
    return db.vehicles[idx];
  }
  const sb = createSupabaseAdminClient();
  const { data, error } = await sb
    .from('vehicles')
    .update(patch)
    .eq('id', vehicleId)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as Vehicle;
}

async function signTripPhotos(trip: Trip, driverToken?: string): Promise<Trip> {
  const [empty_photo_url, loading_50_photo_url, loading_100_photo_url, seal_photo_url, pod_photo_url] =
    await Promise.all([
      resolveSignedUrl(trip.empty_photo_url, 900, driverToken),
      resolveSignedUrl(trip.loading_50_photo_url, 900, driverToken),
      resolveSignedUrl(trip.loading_100_photo_url, 900, driverToken),
      resolveSignedUrl(trip.seal_photo_url, 900, driverToken),
      resolveSignedUrl(trip.pod_photo_url, 900, driverToken),
    ]);
  return {
    ...trip,
    empty_photo_url,
    loading_50_photo_url,
    loading_100_photo_url,
    seal_photo_url,
    pod_photo_url,
  };
}

export async function listTripBundles(filters?: {
  clientId?: string;
  fleetId?: string;
  ownerPhone?: string;
  ownerPan?: string;
  includeUnassigned?: boolean;
}): Promise<TripBundle[]> {
  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    const rawBundles = db.trips
      .map((trip): TripBundle | null => {
        const client = db.clients.find((c) => c.id === trip.client_id);
        const vehicle = db.vehicles.find((v) => v.id === trip.vehicle_id) || null;
        const financials = db.financials.find((f) => f.trip_id === trip.id);
        if (!client || !financials) return null;
        const payment_events = db.payment_events.filter((e) => e.trip_id === trip.id);
        const waypoints = (db.trip_waypoints || [])
          .filter((w) => w.trip_id === trip.id)
          .sort((a, b) => a.seq_order - b.seq_order);
        return { trip, client, vehicle, financials, payment_events, waypoints };
      })
      .filter((b): b is TripBundle => {
        if (!b) return false;
        if (filters?.clientId && b.client.id !== filters.clientId) return false;
        if (filters?.fleetId || filters?.ownerPan || filters?.ownerPhone) {
          if (!b.vehicle) return filters.includeUnassigned === true;
          if (filters.fleetId && b.vehicle.fleet_id) {
            return b.vehicle.fleet_id === filters.fleetId;
          }
          if (
            !(
              (filters.ownerPan && b.vehicle.owner_pan === filters.ownerPan) ||
              (filters.ownerPhone && b.vehicle.owner_phone === filters.ownerPhone)
            )
          ) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => b.trip.created_at.localeCompare(a.trip.created_at));

    return Promise.all(
      rawBundles.map(async (b) => ({
        ...b,
        trip: await signTripPhotos(b.trip, b.trip.driver_token),
      }))
    );
  }

  const sb = createSupabaseAdminClient();
  let query = sb
    .from('trips')
    .select('*, clients(*), vehicles(*), financials(*), payment_events(*), trip_waypoints(*)')
    .order('created_at', { ascending: false });

  if (filters?.clientId) {
    query = query.eq('client_id', filters.clientId);
  }

  if (filters?.fleetId || filters?.ownerPan || filters?.ownerPhone) {
    const vehicleIdSet = new Set<string>();
    if (filters.fleetId) {
      const { data, error } = await sb
        .from('vehicles')
        .select('id')
        .eq('fleet_id', filters.fleetId);
      if (error) throw new Error(error.message);
      for (const row of data || []) vehicleIdSet.add(row.id);
    }
    if (filters.ownerPan) {
      const q = filters.fleetId
        ? sb.from('vehicles').select('id').is('fleet_id', null).eq('owner_pan', filters.ownerPan)
        : sb.from('vehicles').select('id').eq('owner_pan', filters.ownerPan);
      const { data, error } = await q;
      if (error) throw new Error(error.message);
      for (const row of data || []) vehicleIdSet.add(row.id);
    }
    if (filters.ownerPhone) {
      const q = filters.fleetId
        ? sb.from('vehicles').select('id').is('fleet_id', null).eq('owner_phone', filters.ownerPhone)
        : sb.from('vehicles').select('id').eq('owner_phone', filters.ownerPhone);
      const { data, error } = await q;
      if (error) throw new Error(error.message);
      for (const row of data || []) vehicleIdSet.add(row.id);
    }

    const vehicleIds = [...vehicleIdSet];
    if (vehicleIds.length === 0) {
      if (!filters.includeUnassigned) return [];
      query = query.is('vehicle_id', null);
    } else if (filters.includeUnassigned) {
      query = query.or(`vehicle_id.is.null,vehicle_id.in.(${vehicleIds.join(',')})`);
    } else {
      query = query.in('vehicle_id', vehicleIds);
    }
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);

  const filtered = (data || [])
    .map((row: Record<string, unknown>): TripBundle | null => {
      const client = row.clients as Client | undefined;
      const vehicle = (row.vehicles as Vehicle | null) || null;
      const finRaw = Array.isArray(row.financials) ? row.financials[0] : row.financials;
      const financials = finRaw as TripFinancials | undefined;
      const payment_events = (row.payment_events as PaymentEvent[]) || [];
      const waypoints = ((row.trip_waypoints as TripWaypoint[]) || [])
        .slice()
        .sort((a, b) => a.seq_order - b.seq_order);
      if (!client || !financials) return null;

      const trip: Trip = { ...(row as unknown as Trip) };
      return { trip, client, vehicle, financials, payment_events, waypoints };
    })
    .filter((b): b is TripBundle => {
      if (!b) return false;
      if (filters?.ownerPan || filters?.ownerPhone) {
        if (!b.vehicle) return filters.includeUnassigned === true;
        if (
          !(
            (filters.ownerPan && b.vehicle.owner_pan === filters.ownerPan) ||
            (filters.ownerPhone && b.vehicle.owner_phone === filters.ownerPhone)
          )
        ) {
          return false;
        }
      }
      return true;
    });

  return Promise.all(
    filtered.map(async (b) => ({
      ...b,
      trip: await signTripPhotos(b.trip, b.trip.driver_token),
    }))
  );
}

export async function getTripBundle(
  tripId: string,
  filters?: {
    clientId?: string;
    fleetId?: string;
    ownerPan?: string;
    ownerPhone?: string;
    includeUnassigned?: boolean;
  }
): Promise<TripBundle | null> {
  const all = await listTripBundles(filters);
  return all.find((b) => b.trip.id === tripId) || null;
}

/**
 * Strictly rate-isolated Driver Mobile PWA view.
 * Strips all financial fields, client billing, and owner Khata data.
 */
export async function getDriverTripView(
  tripId: string,
  token?: string
): Promise<DriverTripView | null> {
  const [bundle, firm] = await Promise.all([getTripBundle(tripId), getFirmSettings()]);
  if (!bundle) return null;
  if (bundle.trip.cancellation_status && bundle.trip.cancellation_status !== 'ACTIVE') {
    return null;
  }
  if (process.env.NODE_ENV === 'production' && !token) return null;
  if (token && bundle.trip.driver_token) {
    const supplied = Buffer.from(token);
    const expected = Buffer.from(bundle.trip.driver_token);
    if (
      supplied.length !== expected.length ||
      !crypto.timingSafeEqual(supplied, expected)
    ) {
      if (isSupabaseAdminConfigured()) return null;
    }
  }

  const { trip, client, vehicle } = bundle;
  const kyc_passed_count = TEN_POINT_KYC_STEPS.filter(
    (s) => trip.kyc_checklist?.[s.key]?.passed === true
  ).length;

  const otpAttempts = Number(trip.pod_otp_attempts || 0);
  const otpRequired = Boolean(trip.pod_otp_code && !trip.pod_otp_verified_at);

  return {
    id: trip.id,
    lr_number: trip.lr_number,
    trip_date: trip.trip_date,
    origin_hub: trip.origin_hub,
    destination_hub: trip.destination_hub,
    consignor_name: client.company_name,
    consignee_name: trip.consignee_name,
    consignee_address: trip.consignee_address,
    goods_description: trip.goods_description,
    no_of_pkgs: trip.no_of_pkgs,
    charged_weight_kg: trip.charged_weight_kg,
    party_invoice_no: trip.party_invoice_no,
    eway_bill_no: trip.eway_bill_no,
    vehicle_number: vehicle?.vehicle_number || 'Pending Assignment',
    vehicle_type: vehicle?.vehicle_type || 'Closed Container',
    driver_name: trip.driver_name,
    driver_phone: trip.driver_phone,
    driver_dl_no: trip.driver_dl_no,
    owner_name: vehicle?.owner_name || null,
    owner_phone: vehicle?.owner_phone || null,
    bolt_seal_number: trip.bolt_seal_number,
    pod_status: trip.pod_status,
    kyc_complete: trip.kyc_complete,
    kyc_passed_count,
    reported_at: trip.reported_at,
    expected_delivery_at: trip.expected_delivery_at,
    eta_source: trip.eta_source || null,
    eta_updated_at: trip.eta_updated_at || null,
    unloaded_at: trip.unloaded_at,
    firm_trade_name: firm.trade_name,
    firm_gstin: firm.gstin,
    dispatch_phone: firm.ops_phone,
    empty_photo_url: trip.empty_photo_url,
    loading_50_photo_url: trip.loading_50_photo_url,
    loading_100_photo_url: trip.loading_100_photo_url,
    seal_photo_url: trip.seal_photo_url,
    pod_photo_url: trip.pod_photo_url,
    pod_otp_required: otpRequired,
    pod_otp_verified_at: trip.pod_otp_verified_at || null,
    pod_otp_attempts: otpAttempts,
    pod_otp_locked: otpRequired && otpAttempts >= MAX_POD_OTP_ATTEMPTS,
    detention_free_hours: Number(trip.detention_free_hours || firm.detention_free_hours_default || 24),
    waypoints: bundle.waypoints || [],
  };
}

export interface CreateTripWaypointInput {
  stop_type: 'PICKUP' | 'DROP';
  location_name: string;
  address?: string | null;
  city?: string | null;
  contact_name?: string | null;
  contact_phone?: string | null;
  notes?: string | null;
}

export interface CreateTripInput {
  client_id: string;
  shipper_location_id?: string | null;
  recurring_template_id?: string | null;
  trip_date?: string;
  vehicle_id?: string | null;
  driver_name: string;
  driver_phone: string;
  driver_dl_no?: string;
  origin_hub: string;
  destination_hub: string;
  consignee_name?: string;
  consignee_address?: string;
  consignee_gstin?: string;
  no_of_pkgs?: number;
  goods_description?: string;
  actual_weight_kg?: number;
  charged_weight_kg?: number;
  party_invoice_no?: string;
  party_invoice_date?: string;
  party_invoice_value?: number;
  eway_bill_no?: string;
  bolt_seal_number?: string;
  detention_free_hours?: number;
  waypoints?: CreateTripWaypointInput[];
  client_freight: number;
  truck_hire: number;
}

export async function createTripWithFinancials(input: CreateTripInput): Promise<TripBundle> {
  const tripId = crypto.randomUUID();
  const finId = crypto.randomUUID();
  const now = new Date().toISOString();
  const today = input.trip_date && /^\d{4}-\d{2}-\d{2}$/.test(input.trip_date)
    ? input.trip_date
    : now.slice(0, 10);
  const firm = await getFirmSettings();
  const podOtpCode = generatePodOtpCode();
  const detentionFreeHours = Math.max(
    1,
    Math.min(
      168,
      Math.round(Number(input.detention_free_hours ?? firm.detention_free_hours_default ?? 24))
    )
  );

  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    if (input.recurring_template_id) {
      const dupTrip = db.trips.find(
        (t) =>
          t.recurring_template_id === input.recurring_template_id &&
          t.trip_date === today
      );
      if (dupTrip) {
        throw createConflictError(
          `A trip for this recurring template already exists on ${today}.`
        );
      }
    }
    const seq = String(db.trips.length + 1).padStart(4, '0');
    const lr_number = `GTA/26-27/${seq}`;
    const invoice_no = `INV/26-27/${seq}`;

    const trip: Trip = {
      id: tripId,
      lr_number,
      trip_date: today,
      client_id: input.client_id,
      shipper_location_id: input.shipper_location_id || null,
      recurring_template_id: input.recurring_template_id || null,
      vehicle_id: input.vehicle_id || null,
      driver_name: input.driver_name,
      driver_phone: input.driver_phone,
      driver_dl_no: input.driver_dl_no || null,
      driver_token: crypto.randomBytes(8).toString('hex'),
      origin_hub: input.origin_hub,
      destination_hub: input.destination_hub,
      consignee_name: input.consignee_name || null,
      consignee_address: input.consignee_address || null,
      consignee_gstin: input.consignee_gstin || null,
      no_of_pkgs: input.no_of_pkgs || 0,
      goods_description: input.goods_description || null,
      actual_weight_kg: input.actual_weight_kg || null,
      charged_weight_kg: input.charged_weight_kg || null,
      party_invoice_no: input.party_invoice_no || null,
      party_invoice_date: input.party_invoice_date || null,
      party_invoice_value: input.party_invoice_value || null,
      eway_bill_no: input.eway_bill_no || null,
      bolt_seal_number: input.bolt_seal_number || null,
      freight_basis: 'TBB',
      gst_payable_by: 'Consignor',
      kyc_checklist: buildKycState(0),
      kyc_complete: false,
      pod_status: 'Booked',
      pod_otp_code: podOtpCode,
      pod_otp_verified_at: null,
      pod_otp_attempts: 0,
      detention_free_hours: detentionFreeHours,
      created_at: now,
    };

    const financials = recomputeFinancials({
      id: finId,
      trip_id: tripId,
      invoice_no,
      invoice_date: today,
      due_date: today,
      client_freight: Number(input.client_freight),
      client_halting: 0,
      extra_charges: 0,
      total_client_bill: 0,
      truck_hire: Number(input.truck_hire),
      truck_halting: 0,
      total_truck_pay: 0,
      gross_profit: 0,
      margin_pct: 0,
      client_adv_recd: 0,
      client_bal_recd: 0,
      client_pending: 0,
      truck_adv_paid: 0,
      truck_bal_paid: 0,
      truck_pending: 0,
      trip_cash_flow: 0,
      admin_credit_override: false,
      updated_at: now,
    });

    db.trips.unshift(trip);
    db.financials.unshift(financials);
    const createdWaypoints: TripWaypoint[] = (input.waypoints || []).map((w, idx) => ({
      id: crypto.randomUUID(),
      trip_id: tripId,
      seq_order: idx + 1,
      stop_type: w.stop_type,
      location_name: w.location_name,
      address: w.address || null,
      city: w.city || null,
      contact_name: w.contact_name || null,
      contact_phone: w.contact_phone || null,
      arrived_at: null,
      departed_at: null,
      notes: w.notes || null,
      created_at: now,
    }));
    if (createdWaypoints.length > 0) {
      db.trip_waypoints = [...(db.trip_waypoints || []), ...createdWaypoints];
    }
    writeSandboxDb(db);

    const client = db.clients.find((c) => c.id === input.client_id)!;
    const vehicle = db.vehicles.find((v) => v.id === input.vehicle_id) || null;
    return { trip, client, vehicle, financials, payment_events: [], waypoints: createdWaypoints };
  }

  const sb = createSupabaseAdminClient();
  const { count } = await sb.from('trips').select('*', { count: 'exact', head: true });
  const seq = String((count || 0) + 1).padStart(4, '0');
  const lr_number = `GTA/26-27/${seq}`;

  const { data: tripData, error: tripErr } = await sb
    .from('trips')
    .insert({
      id: tripId,
      lr_number,
      trip_date: today,
      client_id: input.client_id,
      shipper_location_id: input.shipper_location_id || null,
      recurring_template_id: input.recurring_template_id || null,
      vehicle_id: input.vehicle_id || null,
      driver_name: input.driver_name,
      driver_phone: input.driver_phone,
      driver_dl_no: input.driver_dl_no || null,
      origin_hub: input.origin_hub,
      destination_hub: input.destination_hub,
      consignee_name: input.consignee_name || null,
      consignee_address: input.consignee_address || null,
      consignee_gstin: input.consignee_gstin || null,
      no_of_pkgs: input.no_of_pkgs || 0,
      goods_description: input.goods_description || null,
      actual_weight_kg: input.actual_weight_kg || null,
      charged_weight_kg: input.charged_weight_kg || null,
      party_invoice_no: input.party_invoice_no || null,
      party_invoice_date: input.party_invoice_date || null,
      party_invoice_value: input.party_invoice_value || null,
      eway_bill_no: input.eway_bill_no || null,
      bolt_seal_number: input.bolt_seal_number || null,
      kyc_checklist: buildKycState(0),
      kyc_complete: false,
      pod_status: 'Booked',
      pod_otp_code: podOtpCode,
      pod_otp_verified_at: null,
      pod_otp_attempts: 0,
      detention_free_hours: detentionFreeHours,
    })
    .select('*')
    .single();
  if (tripErr) {
    if (tripErr.code === '23505') {
      throw createConflictError(
        `A trip for this recurring template already exists on ${today}.`
      );
    }
    throw new Error(tripErr.message);
  }

  const { error: finErr } = await sb.from('financials').insert({
    id: finId,
    trip_id: tripId,
    invoice_no: `INV/26-27/${seq}`,
    invoice_date: today,
    due_date: today,
    client_freight: Number(input.client_freight),
    truck_hire: Number(input.truck_hire),
  });
  if (finErr) throw new Error(finErr.message);

  if (input.waypoints && input.waypoints.length > 0) {
    const waypointRows = input.waypoints.map((w, idx) => ({
      trip_id: tripId,
      seq_order: idx + 1,
      stop_type: w.stop_type,
      location_name: w.location_name,
      address: w.address || null,
      city: w.city || null,
      contact_name: w.contact_name || null,
      contact_phone: w.contact_phone || null,
      notes: w.notes || null,
    }));
    const { error: wpErr } = await sb.from('trip_waypoints').insert(waypointRows);
    if (wpErr) throw new Error(`Unable to save trip waypoints: ${wpErr.message}`);
  }

  const bundle = await getTripBundle((tripData as Trip).id);
  if (!bundle) throw new Error('Failed to load created trip');
  return bundle;
}

export async function updateWaypointTimestamp(
  tripId: string,
  waypointId: string,
  event: 'arrive' | 'depart'
): Promise<TripBundle> {
  const now = new Date().toISOString();
  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    const wp = (db.trip_waypoints || []).find(
      (w) => w.id === waypointId && w.trip_id === tripId
    );
    if (!wp) throw new Error('Waypoint not found.');
    if (event === 'arrive' && !wp.arrived_at) wp.arrived_at = now;
    if (event === 'depart') {
      if (!wp.arrived_at) wp.arrived_at = now;
      if (!wp.departed_at) wp.departed_at = now;
    }
    writeSandboxDb(db);
    const updated = await getTripBundle(tripId);
    if (!updated) throw new Error('Trip not found.');
    return updated;
  }

  const sb = createSupabaseAdminClient();
  const { data: existing, error: fetchErr } = await sb
    .from('trip_waypoints')
    .select('id, arrived_at, departed_at')
    .eq('id', waypointId)
    .eq('trip_id', tripId)
    .maybeSingle();
  if (fetchErr) throw new Error(fetchErr.message);
  if (!existing) throw new Error('Waypoint not found.');

  const patch: Record<string, string> = {};
  if (event === 'arrive' && !existing.arrived_at) patch.arrived_at = now;
  if (event === 'depart') {
    if (!existing.arrived_at) patch.arrived_at = now;
    if (!existing.departed_at) patch.departed_at = now;
  }
  if (Object.keys(patch).length > 0) {
    const { error: updateErr } = await sb
      .from('trip_waypoints')
      .update(patch)
      .eq('id', waypointId)
      .eq('trip_id', tripId);
    if (updateErr) throw new Error(updateErr.message);
  }
  const updated = await getTripBundle(tripId);
  if (!updated) throw new Error('Trip not found.');
  return updated;
}

export async function updateTripKycAndMeta(
  tripId: string,
  patch: {
    kyc_checklist?: Partial<KycChecklistState>;
    bolt_seal_number?: string;
    eway_bill_no?: string;
    pod_status?: PodStatus;
    vehicle_id?: string;
    driver_name?: string;
    driver_phone?: string;
    driver_dl_no?: string;
    reported_at?: string;
    expected_delivery_at?: string;
    eta_source?: 'MANUAL' | 'GPS_ESTIMATE';
    eta_updated_at?: string;
    departed_at?: string;
    unloaded_at?: string;
    detention_free_hours?: number;
  }
): Promise<TripBundle> {
  const existing = await getTripBundle(tripId);
  if (!existing) throw new Error('Trip not found');

  const mergedChecklist: Partial<KycChecklistState> = {
    ...existing.trip.kyc_checklist,
    ...patch.kyc_checklist,
  };
  const kyc_complete = TEN_POINT_KYC_STEPS.every(
    (step) => mergedChecklist[step.key]?.passed === true
  );

  const nextStatus: PodStatus =
    patch.pod_status ||
    (kyc_complete && existing.trip.pod_status === 'Booked'
      ? 'Gate KYC'
      : existing.trip.pod_status);

  const nowIso = new Date().toISOString();
  const nextDepartedAt =
    patch.departed_at ??
    (nextStatus === 'In Transit' && !existing.trip.departed_at
      ? nowIso
      : existing.trip.departed_at);
  const etaChanged =
    patch.expected_delivery_at !== undefined &&
    patch.expected_delivery_at !== existing.trip.expected_delivery_at;
  const nextEtaSource = etaChanged
    ? patch.eta_source || 'MANUAL'
    : patch.eta_source ?? existing.trip.eta_source;
  const nextEtaUpdatedAt = etaChanged
    ? patch.eta_updated_at || nowIso
    : patch.eta_updated_at ?? existing.trip.eta_updated_at;

  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    const idx = db.trips.findIndex((t) => t.id === tripId);
    db.trips[idx] = {
      ...db.trips[idx],
      kyc_checklist: mergedChecklist,
      kyc_complete,
      bolt_seal_number: patch.bolt_seal_number ?? db.trips[idx].bolt_seal_number,
      eway_bill_no: patch.eway_bill_no ?? db.trips[idx].eway_bill_no,
      vehicle_id: patch.vehicle_id ?? db.trips[idx].vehicle_id,
      driver_name: patch.driver_name ?? db.trips[idx].driver_name,
      driver_phone: patch.driver_phone ?? db.trips[idx].driver_phone,
      driver_dl_no: patch.driver_dl_no ?? db.trips[idx].driver_dl_no,
      reported_at: patch.reported_at ?? db.trips[idx].reported_at,
      expected_delivery_at:
        patch.expected_delivery_at ?? db.trips[idx].expected_delivery_at,
      eta_source: nextEtaSource,
      eta_updated_at: nextEtaUpdatedAt,
      departed_at: nextDepartedAt,
      unloaded_at: patch.unloaded_at ?? db.trips[idx].unloaded_at,
      detention_free_hours:
        patch.detention_free_hours !== undefined
          ? Math.max(1, Math.min(168, Math.round(Number(patch.detention_free_hours))))
          : db.trips[idx].detention_free_hours ?? 24,
      pod_status: nextStatus,
    };
    writeSandboxDb(db);
    return (await getTripBundle(tripId))!;
  }

  const sb = createSupabaseAdminClient();
  const { error } = await sb
    .from('trips')
    .update({
      kyc_checklist: mergedChecklist,
      kyc_complete,
      bolt_seal_number: patch.bolt_seal_number ?? existing.trip.bolt_seal_number,
      eway_bill_no: patch.eway_bill_no ?? existing.trip.eway_bill_no,
      vehicle_id: patch.vehicle_id ?? existing.trip.vehicle_id,
      driver_name: patch.driver_name ?? existing.trip.driver_name,
      driver_phone: patch.driver_phone ?? existing.trip.driver_phone,
      driver_dl_no: patch.driver_dl_no ?? existing.trip.driver_dl_no,
      reported_at: patch.reported_at ?? existing.trip.reported_at,
      expected_delivery_at:
        patch.expected_delivery_at ?? existing.trip.expected_delivery_at,
      eta_source: nextEtaSource,
      eta_updated_at: nextEtaUpdatedAt,
      departed_at: nextDepartedAt,
      unloaded_at: patch.unloaded_at ?? existing.trip.unloaded_at,
      detention_free_hours:
        patch.detention_free_hours !== undefined
          ? Math.max(1, Math.min(168, Math.round(Number(patch.detention_free_hours))))
          : existing.trip.detention_free_hours ?? 24,
      pod_status: nextStatus,
    })
    .eq('id', tripId);
  if (error) throw new Error(error.message);
  return (await getTripBundle(tripId))!;
}

export async function saveTripPhoto(
  tripId: string,
  slot: 'empty' | 'loading_50' | 'loading_100' | 'seal' | 'pod',
  photoUrl: string,
  options?: { podOtpVerifiedAt?: string }
): Promise<TripBundle> {
  const columnMap = {
    empty: 'empty_photo_url',
    loading_50: 'loading_50_photo_url',
    loading_100: 'loading_100_photo_url',
    seal: 'seal_photo_url',
    pod: 'pod_photo_url',
  } as const;

  const col = columnMap[slot];
  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    const idx = db.trips.findIndex((t) => t.id === tripId);
    if (idx === -1) throw new Error('Trip not found');
    db.trips[idx] = {
      ...db.trips[idx],
      [col]: photoUrl,
      pod_status: slot === 'pod' ? 'Digital POD' : db.trips[idx].pod_status,
      unloaded_at: slot === 'pod' ? new Date().toISOString() : db.trips[idx].unloaded_at,
      ...(slot === 'pod' && options?.podOtpVerifiedAt
        ? { pod_otp_verified_at: options.podOtpVerifiedAt }
        : {}),
    };
    writeSandboxDb(db);
    return (await getTripBundle(tripId))!;
  }

  const sb = createSupabaseAdminClient();
  const updatePayload: Record<string, unknown> = { [col]: photoUrl };
  if (slot === 'pod') {
    updatePayload.pod_status = 'Digital POD';
    updatePayload.unloaded_at = new Date().toISOString();
    if (options?.podOtpVerifiedAt) {
      updatePayload.pod_otp_verified_at = options.podOtpVerifiedAt;
    }
  }
  const { error } = await sb.from('trips').update(updatePayload).eq('id', tripId);
  if (error) throw new Error(error.message);
  return (await getTripBundle(tripId))!;
}

export async function recordPodOtpFailure(tripId: string): Promise<number> {
  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    const idx = db.trips.findIndex((t) => t.id === tripId);
    if (idx === -1) throw new Error('Trip not found');
    const nextAttempts = Number(db.trips[idx].pod_otp_attempts || 0) + 1;
    db.trips[idx] = { ...db.trips[idx], pod_otp_attempts: nextAttempts };
    writeSandboxDb(db);
    return nextAttempts;
  }
  const sb = createSupabaseAdminClient();
  const { data: current, error: fetchErr } = await sb
    .from('trips')
    .select('pod_otp_attempts')
    .eq('id', tripId)
    .single();
  if (fetchErr || !current) throw new Error(fetchErr?.message || 'Trip not found');
  const nextAttempts = Number((current as { pod_otp_attempts?: number }).pod_otp_attempts || 0) + 1;
  const { error } = await sb
    .from('trips')
    .update({ pod_otp_attempts: nextAttempts })
    .eq('id', tripId);
  if (error) throw new Error(error.message);
  return nextAttempts;
}

export async function markPodOtpVerified(tripId: string): Promise<TripBundle> {
  const verifiedAt = new Date().toISOString();
  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    const idx = db.trips.findIndex((t) => t.id === tripId);
    if (idx === -1) throw new Error('Trip not found');
    db.trips[idx] = { ...db.trips[idx], pod_otp_verified_at: verifiedAt };
    writeSandboxDb(db);
    return (await getTripBundle(tripId))!;
  }
  const { error } = await createSupabaseAdminClient()
    .from('trips')
    .update({ pod_otp_verified_at: verifiedAt })
    .eq('id', tripId);
  if (error) throw new Error(error.message);
  return (await getTripBundle(tripId))!;
}

export async function resetTripPodOtp(tripId: string): Promise<TripBundle> {
  const nextOtp = generatePodOtpCode();
  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    const idx = db.trips.findIndex((t) => t.id === tripId);
    if (idx === -1) throw new Error('Trip not found');
    db.trips[idx] = {
      ...db.trips[idx],
      pod_otp_code: nextOtp,
      pod_otp_verified_at: null,
      pod_otp_attempts: 0,
    };
    writeSandboxDb(db);
    return (await getTripBundle(tripId))!;
  }
  const { error } = await createSupabaseAdminClient()
    .from('trips')
    .update({
      pod_otp_code: nextOtp,
      pod_otp_verified_at: null,
      pod_otp_attempts: 0,
    })
    .eq('id', tripId);
  if (error) throw new Error(error.message);
  return (await getTripBundle(tripId))!;
}

export async function recordPaymentEvent(params: {
  tripId: string;
  eventType: PaymentEventType;
  rail: PaymentRail;
  amount: number;
  utrNumber: string;
  transferId?: string;
  rawPayload?: Record<string, unknown>;
  adminCreditOverride?: boolean;
}): Promise<TripBundle> {
  const bundle = await getTripBundle(params.tripId);
  if (!bundle) throw new Error('Trip not found');

  const event: PaymentEvent = {
    id: crypto.randomUUID(),
    trip_id: params.tripId,
    event_type: params.eventType,
    rail: params.rail,
    amount: Number(params.amount),
    utr_number: params.utrNumber,
    transfer_id: params.transferId || `EVT_${Date.now()}`,
    status: 'SUCCESS',
    raw_payload: params.rawPayload,
    created_at: new Date().toISOString(),
  };

  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    db.payment_events.unshift(event);
    const fIdx = db.financials.findIndex((f) => f.trip_id === params.tripId);
    const current = { ...db.financials[fIdx] };
    if (params.eventType === 'CLIENT_ADV_IN') current.client_adv_recd += Number(params.amount);
    if (params.eventType === 'CLIENT_BAL_IN') current.client_bal_recd += Number(params.amount);
    if (params.eventType === 'TRUCK_ADV_OUT') current.truck_adv_paid += Number(params.amount);
    if (params.eventType === 'TRUCK_BAL_OUT') current.truck_bal_paid += Number(params.amount);
    if (params.adminCreditOverride) current.admin_credit_override = true;

    const recomputed = recomputeFinancials({
      ...current,
      updated_at: new Date().toISOString(),
    });
    db.financials[fIdx] = recomputed;

    const tIdx = db.trips.findIndex((t) => t.id === params.tripId);
    if (recomputed.client_pending <= 0 && recomputed.truck_pending <= 0) {
      db.trips[tIdx].pod_status = 'Settled';
    } else if (params.eventType === 'TRUCK_ADV_OUT' && db.trips[tIdx].pod_status === 'Gate KYC') {
      db.trips[tIdx].pod_status = 'In Transit';
      db.trips[tIdx].departed_at = new Date().toISOString();
    }

    writeSandboxDb(db);
    return (await getTripBundle(params.tripId))!;
  }

  const sb = createSupabaseAdminClient();
  const { error: evtErr } = await sb.from('payment_events').insert({
    id: event.id,
    trip_id: event.trip_id,
    event_type: event.event_type,
    rail: event.rail,
    amount: event.amount,
    utr_number: event.utr_number,
    transfer_id: event.transfer_id,
    status: event.status,
    raw_payload: event.raw_payload || {},
  });
  if (evtErr) throw new Error(evtErr.message);

  const fin = bundle.financials;
  const finPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (params.eventType === 'CLIENT_ADV_IN')
    finPatch.client_adv_recd = Number(fin.client_adv_recd) + Number(params.amount);
  if (params.eventType === 'CLIENT_BAL_IN')
    finPatch.client_bal_recd = Number(fin.client_bal_recd) + Number(params.amount);
  if (params.eventType === 'TRUCK_ADV_OUT')
    finPatch.truck_adv_paid = Number(fin.truck_adv_paid) + Number(params.amount);
  if (params.eventType === 'TRUCK_BAL_OUT')
    finPatch.truck_bal_paid = Number(fin.truck_bal_paid) + Number(params.amount);
  if (params.adminCreditOverride) finPatch.admin_credit_override = true;

  const { error: finErr } = await sb
    .from('financials')
    .update(finPatch)
    .eq('trip_id', params.tripId);
  if (finErr) throw new Error(finErr.message);

  if (params.eventType === 'TRUCK_ADV_OUT' && bundle.trip.pod_status === 'Gate KYC') {
    const { error: tripErr } = await sb
      .from('trips')
      .update({ pod_status: 'In Transit', departed_at: new Date().toISOString() })
      .eq('id', params.tripId);
    if (tripErr) throw new Error(tripErr.message);
  }
  return (await getTripBundle(params.tripId))!;
}

export async function addHaltingCharges(
  tripId: string,
  clientHaltingDelta: number,
  truckHaltingDelta: number
): Promise<TripBundle> {
  const bundle = await getTripBundle(tripId);
  if (!bundle) throw new Error('Trip not found');

  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    const fIdx = db.financials.findIndex((f) => f.trip_id === tripId);
    const cur = db.financials[fIdx];
    db.financials[fIdx] = recomputeFinancials({
      ...cur,
      client_halting: Number(cur.client_halting) + Number(clientHaltingDelta),
      truck_halting: Number(cur.truck_halting) + Number(truckHaltingDelta),
      updated_at: new Date().toISOString(),
    });
    writeSandboxDb(db);
    return (await getTripBundle(tripId))!;
  }

  const sb = createSupabaseAdminClient();
  const { error } = await sb
    .from('financials')
    .update({
      client_halting: Number(bundle.financials.client_halting) + Number(clientHaltingDelta),
      truck_halting: Number(bundle.financials.truck_halting) + Number(truckHaltingDelta),
      updated_at: new Date().toISOString(),
    })
    .eq('trip_id', tripId);
  if (error) throw new Error(error.message);
  return (await getTripBundle(tripId))!;
}

export async function findPortalUserByEmail(
  email: string
): Promise<PortalUser | null> {
  const normalized = email.trim().toLowerCase();
  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    return (
      db.portal_users.find((u) => u.email.toLowerCase() === normalized) || null
    );
  }
  const sb = createSupabaseAdminClient();
  const { data } = await sb
    .from('portal_users')
    .select('*')
    .ilike('email', normalized)
    .single();
  return (data as PortalUser) || null;
}

export async function findPortalUserByFirebase(
  firebaseUid: string,
  email?: string,
  phone?: string
): Promise<PortalUser | null> {
  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    return (
      db.portal_users.find(
        (u) =>
          u.firebase_uid === firebaseUid ||
          (email && u.email.toLowerCase() === email.toLowerCase()) ||
          (phone && u.phone === phone)
      ) || null
    );
  }
  const sb = createSupabaseAdminClient();
  const { data } = await sb
    .from('portal_users')
    .select('*')
    .eq('firebase_uid', firebaseUid)
    .single();
  if (data) return data as PortalUser;
  if (email) return await findPortalUserByEmail(email);
  return null;
}

export async function createPortalUser(
  input: Omit<PortalUser, 'id' | 'created_at'>
): Promise<PortalUser> {
  const normalizedEmail = input.email.trim().toLowerCase();
  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    const exists = db.portal_users.some(
      (u) => u.email.toLowerCase() === normalizedEmail
    );
    if (exists) throw new Error('An account with this email already exists.');
    const record: PortalUser = {
      ...input,
      email: normalizedEmail,
      is_active: input.is_active ?? true,
      id: crypto.randomUUID(),
      created_at: new Date().toISOString(),
    };
    db.portal_users.unshift(record);
    writeSandboxDb(db);
    return record;
  }

  const sb = createSupabaseAdminClient();
  const { data, error } = await sb
    .from('portal_users')
    .insert({ ...input, email: normalizedEmail, is_active: input.is_active ?? true })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as PortalUser;
}

export async function listPortalUsers(): Promise<Omit<PortalUser, 'password_hash'>[]> {
  const stripHash = (user: PortalUser): Omit<PortalUser, 'password_hash'> => {
    const { password_hash: _ignored, ...rest } = user;
    void _ignored;
    return { ...rest, is_active: rest.is_active ?? true };
  };
  if (!isSupabaseAdminConfigured()) {
    return readSandboxDb().portal_users.map(stripHash);
  }
  const { data, error } = await createSupabaseAdminClient()
    .from('portal_users')
    .select(
      'id, email, phone, firebase_uid, role, display_name, client_id, fleet_id, owner_pan, owner_phone, is_active, disabled_at, disabled_reason, updated_at, created_at'
    )
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data || []) as Omit<PortalUser, 'password_hash'>[];
}

export async function findPortalUserById(userId: string): Promise<PortalUser | null> {
  if (!isSupabaseAdminConfigured()) {
    const found = readSandboxDb().portal_users.find(
      (u) => u.id === userId || u.firebase_uid === userId
    );
    return found ? { ...found, is_active: found.is_active ?? true } : null;
  }
  const isUuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      userId
    );
  const { data, error } = await createSupabaseAdminClient()
    .from('portal_users')
    .select('*')
    .eq(isUuid ? 'id' : 'firebase_uid', userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as PortalUser) || null;
}

export async function updatePortalUserAccess(
  userId: string,
  patch: {
    isActive?: boolean;
    role?: Exclude<'admin' | 'client' | 'partner', never>;
    reason?: string;
  }
): Promise<Omit<PortalUser, 'password_hash'>> {
  const nowIso = new Date().toISOString();
  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    const idx = db.portal_users.findIndex((u) => u.id === userId);
    if (idx === -1) throw new Error('User not found.');
    const current = db.portal_users[idx];
    const nextActive = patch.isActive ?? (current.is_active ?? true);
    const updated: PortalUser = {
      ...current,
      role: patch.role ?? current.role,
      is_active: nextActive,
      disabled_at: nextActive ? null : current.disabled_at || nowIso,
      disabled_reason: nextActive ? null : patch.reason?.trim() || current.disabled_reason || 'Deactivated by admin',
      updated_at: nowIso,
    };
    db.portal_users[idx] = updated;
    writeSandboxDb(db);
    const { password_hash: _ignored, ...rest } = updated;
    void _ignored;
    return rest;
  }
  const updates: Record<string, unknown> = { updated_at: nowIso };
  if (patch.role !== undefined) updates.role = patch.role;
  if (patch.isActive !== undefined) {
    updates.is_active = patch.isActive;
    updates.disabled_at = patch.isActive ? null : nowIso;
    updates.disabled_reason = patch.isActive ? null : patch.reason?.trim() || 'Deactivated by admin';
  }
  const { data, error } = await createSupabaseAdminClient()
    .from('portal_users')
    .update(updates)
    .eq('id', userId)
    .select(
      'id, email, phone, firebase_uid, role, display_name, client_id, fleet_id, owner_pan, owner_phone, is_active, disabled_at, disabled_reason, updated_at, created_at'
    )
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error('User not found.');
  return data as Omit<PortalUser, 'password_hash'>;
}

export async function listDrivers(filter?: string | { fleetId?: string; ownerPan?: string }): Promise<PartnerDriver[]> {
  const fleetId = typeof filter === 'object' ? filter?.fleetId : undefined;
  const ownerPan = typeof filter === 'string' ? filter : filter?.ownerPan;
  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    return db.drivers.filter((d) => {
      if (!fleetId && !ownerPan) return true;
      if (fleetId && d.fleet_id) return d.fleet_id === fleetId;
      return Boolean(ownerPan && d.owner_pan === ownerPan);
    });
  }
  const sb = createSupabaseAdminClient();
  if (fleetId) {
    const { data, error } = await sb
      .from('drivers')
      .select('*')
      .eq('fleet_id', fleetId)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    if (!ownerPan) return (data || []) as PartnerDriver[];
    const { data: legacy, error: legacyErr } = await sb
      .from('drivers')
      .select('*')
      .is('fleet_id', null)
      .eq('owner_pan', ownerPan)
      .order('created_at', { ascending: false });
    if (legacyErr) throw new Error(legacyErr.message);
    const byId = new Map<string, PartnerDriver>();
    for (const row of [...(data || []), ...(legacy || [])]) {
      byId.set(row.id, row as PartnerDriver);
    }
    return [...byId.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  let query = sb.from('drivers').select('*').order('created_at', { ascending: false });
  if (ownerPan) {
    query = query.eq('owner_pan', ownerPan);
  }
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data || []) as PartnerDriver[];
}

export async function createDriverRecord(
  input: Omit<PartnerDriver, 'id' | 'created_at'>
): Promise<PartnerDriver> {
  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    const record: PartnerDriver = {
      ...input,
      id: crypto.randomUUID(),
      created_at: new Date().toISOString(),
    };
    db.drivers.unshift(record);
    writeSandboxDb(db);
    return record;
  }
  const sb = createSupabaseAdminClient();
  const { data, error } = await sb
    .from('drivers')
    .insert(input)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as PartnerDriver;
}

export async function lookupDriverTripByLrAndPhone(
  lrNumber: string,
  driverPhone: string
): Promise<{ tripId: string; token: string } | null> {
  const normLr = lrNumber.trim().toUpperCase();
  const normDigits = driverPhone.replace(/\D/g, '').slice(-10);
  if (!normLr || normDigits.length < 10) return null;

  const bundles = await listTripBundles();
  const match = bundles.find(
    (b) =>
      b.trip.lr_number.toUpperCase() === normLr &&
      b.trip.driver_phone.replace(/\D/g, '').slice(-10) === normDigits
  );
  if (!match) return null;
  return { tripId: match.trip.id, token: match.trip.driver_token };
}

export async function findPortalUserByPhone(
  phone: string,
  role?: 'admin' | 'client' | 'partner'
): Promise<PortalUser | null> {
  const digits = phone.replace(/\D/g, '').slice(-10);
  if (digits.length < 10) return null;

  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    return (
      db.portal_users.find(
        (u) =>
          (!role || u.role === role) &&
          (u.phone || u.owner_phone || '').replace(/\D/g, '').slice(-10) === digits
      ) || null
    );
  }
  const sb = createSupabaseAdminClient();
  const { data } = await sb.from('portal_users').select('*');
  const list = (data || []) as PortalUser[];
  return (
    list.find(
      (u) =>
        (!role || u.role === role) &&
        (u.phone || u.owner_phone || '').replace(/\D/g, '').slice(-10) === digits
    ) || null
  );
}

export async function listHaltingClaims(filters?: {
  fleetId?: string;
  ownerPan?: string;
  tripId?: string;
}): Promise<HaltingClaim[]> {
  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    return db.halting_claims
      .filter((c) => {
        if (filters?.tripId && c.trip_id !== filters.tripId) return false;
        if (!filters?.fleetId && !filters?.ownerPan) return true;
        if (filters.fleetId && c.fleet_id) return c.fleet_id === filters.fleetId;
        return Boolean(filters.ownerPan && c.owner_pan === filters.ownerPan);
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  const sb = createSupabaseAdminClient();
  if (filters?.fleetId) {
    let q = sb
      .from('halting_claims')
      .select('*')
      .eq('fleet_id', filters.fleetId)
      .order('created_at', { ascending: false });
    if (filters.tripId) q = q.eq('trip_id', filters.tripId);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    if (!filters.ownerPan) return (data || []) as HaltingClaim[];
    let legacyQ = sb
      .from('halting_claims')
      .select('*')
      .is('fleet_id', null)
      .eq('owner_pan', filters.ownerPan)
      .order('created_at', { ascending: false });
    if (filters.tripId) legacyQ = legacyQ.eq('trip_id', filters.tripId);
    const { data: legacy, error: legacyErr } = await legacyQ;
    if (legacyErr) throw new Error(legacyErr.message);
    const byId = new Map<string, HaltingClaim>();
    for (const row of [...(data || []), ...(legacy || [])]) {
      byId.set(row.id, row as HaltingClaim);
    }
    return [...byId.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  let query = sb
    .from('halting_claims')
    .select('*')
    .order('created_at', { ascending: false });
  if (filters?.ownerPan) query = query.eq('owner_pan', filters.ownerPan);
  if (filters?.tripId) query = query.eq('trip_id', filters.tripId);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data || []) as HaltingClaim[];
}

export async function createHaltingClaim(input: {
  fleet_id?: string | null;
  trip_id: string;
  lr_number: string;
  owner_pan: string;
  days: number;
  rate_per_day: number;
  reason?: string;
  evidence_ref?: string | null;
}): Promise<HaltingClaim> {
  const amount = Math.round(Number(input.days) * Number(input.rate_per_day));
  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    const record: HaltingClaim = {
      id: crypto.randomUUID(),
      fleet_id: input.fleet_id || null,
      trip_id: input.trip_id,
      lr_number: input.lr_number,
      owner_pan: input.owner_pan,
      days: Number(input.days),
      rate_per_day: Number(input.rate_per_day),
      amount,
      reason: input.reason || null,
      evidence_ref: input.evidence_ref || null,
      status: 'PENDING',
      created_at: new Date().toISOString(),
    };
    db.halting_claims.unshift(record);
    writeSandboxDb(db);
    return record;
  }
  const sb = createSupabaseAdminClient();
  const { data, error } = await sb
    .from('halting_claims')
    .insert({
      fleet_id: input.fleet_id || null,
      trip_id: input.trip_id,
      lr_number: input.lr_number,
      owner_pan: input.owner_pan,
      days: Number(input.days),
      rate_per_day: Number(input.rate_per_day),
      amount,
      reason: input.reason || null,
      evidence_ref: input.evidence_ref || null,
      status: 'PENDING',
    })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as HaltingClaim;
}

export async function reviewHaltingClaim(
  claimId: string,
  decision: 'APPROVED' | 'REJECTED',
  options?: {
    clientAmount?: number;
    truckAmount?: number;
    reviewNote?: string;
    reviewedBy?: string;
  }
): Promise<HaltingClaim> {
  const nowIso = new Date().toISOString();
  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    const idx = db.halting_claims.findIndex((c) => c.id === claimId);
    if (idx === -1) throw new Error('Halting claim not found');
    const claim = db.halting_claims[idx];
    if (claim.status !== 'PENDING') {
      throw new Error(`Claim already ${claim.status}`);
    }
    const clientAmount =
      decision === 'APPROVED' ? Math.max(0, Number(options?.clientAmount ?? claim.amount)) : 0;
    const truckAmount =
      decision === 'APPROVED' ? Math.max(0, Number(options?.truckAmount ?? claim.amount)) : 0;
    db.halting_claims[idx] = {
      ...claim,
      status: decision,
      client_amount: decision === 'APPROVED' ? clientAmount : null,
      truck_amount: decision === 'APPROVED' ? truckAmount : null,
      review_note: options?.reviewNote?.trim() || null,
      reviewed_by: options?.reviewedBy || null,
      reviewed_at: nowIso,
    };
    writeSandboxDb(db);
    if (decision === 'APPROVED' && (clientAmount > 0 || truckAmount > 0)) {
      await addHaltingCharges(claim.trip_id, clientAmount, truckAmount);
    }
    return db.halting_claims[idx];
  }

  const sb = createSupabaseAdminClient();
  const { data: existing, error: fetchErr } = await sb
    .from('halting_claims')
    .select('*')
    .eq('id', claimId)
    .single();
  if (fetchErr || !existing) throw new Error('Halting claim not found');
  const claim = existing as HaltingClaim;
  if (claim.status !== 'PENDING') throw new Error(`Claim already ${claim.status}`);

  const clientAmount =
    decision === 'APPROVED' ? Math.max(0, Number(options?.clientAmount ?? claim.amount)) : 0;
  const truckAmount =
    decision === 'APPROVED' ? Math.max(0, Number(options?.truckAmount ?? claim.amount)) : 0;

  const { data, error } = await sb
    .from('halting_claims')
    .update({
      status: decision,
      client_amount: decision === 'APPROVED' ? clientAmount : null,
      truck_amount: decision === 'APPROVED' ? truckAmount : null,
      review_note: options?.reviewNote?.trim() || null,
      reviewed_by: options?.reviewedBy || null,
      reviewed_at: nowIso,
    })
    .eq('id', claimId)
    .eq('status', 'PENDING')
    .select('*')
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error('Claim was already reviewed by another administrator.');
  if (decision === 'APPROVED' && (clientAmount > 0 || truckAmount > 0)) {
    await addHaltingCharges(claim.trip_id, clientAmount, truckAmount);
  }
  return data as HaltingClaim;
}

export async function listQuoteLeads(): Promise<QuoteLead[]> {
  if (!isSupabaseAdminConfigured()) {
    return readSandboxDb().quote_leads.sort((a, b) =>
      b.created_at.localeCompare(a.created_at)
    );
  }
  const sb = createSupabaseAdminClient();
  const { data, error } = await sb
    .from('quote_leads')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data || []) as QuoteLead[];
}

export async function createQuoteLead(
  input: Omit<QuoteLead, 'id' | 'status' | 'created_at'>
): Promise<QuoteLead> {
  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    const lead: QuoteLead = {
      ...input,
      id: crypto.randomUUID(),
      status: 'NEW',
      created_at: new Date().toISOString(),
    };
    db.quote_leads.unshift(lead);
    writeSandboxDb(db);
    return lead;
  }
  const sb = createSupabaseAdminClient();
  const { data, error } = await sb
    .from('quote_leads')
    .insert({ ...input, status: 'NEW' })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as QuoteLead;
}

export async function updateQuoteLeadStatus(
  id: string,
  status: QuoteLead['status']
): Promise<QuoteLead> {
  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    const idx = db.quote_leads.findIndex((l) => l.id === id);
    if (idx === -1) throw new Error('Lead not found');
    db.quote_leads[idx] = { ...db.quote_leads[idx], status };
    writeSandboxDb(db);
    return db.quote_leads[idx];
  }
  const sb = createSupabaseAdminClient();
  const { data, error } = await sb
    .from('quote_leads')
    .update({ status })
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as QuoteLead;
}

export async function lookupPublicTripStatus(
  lrNumber: string
): Promise<PublicTrackStatus | null> {
  const norm = lrNumber.trim().toUpperCase();
  if (!norm) return null;
  const bundles = await listTripBundles();
  const b = bundles.find((x) => x.trip.lr_number.toUpperCase() === norm);
  if (!b) return null;
  return {
    lr_number: b.trip.lr_number,
    trip_date: b.trip.trip_date,
    origin_hub: b.trip.origin_hub,
    destination_hub: b.trip.destination_hub,
    vehicle_type: b.vehicle?.vehicle_type || 'Closed Container',
    kyc_complete: b.trip.kyc_complete,
    bolt_seal_number: b.trip.bolt_seal_number,
    pod_status: b.trip.pod_status,
    reported_at: b.trip.reported_at,
    expected_delivery_at: b.trip.expected_delivery_at,
    eta_source: b.trip.eta_source || null,
    eta_updated_at: b.trip.eta_updated_at || null,
    unloaded_at: b.trip.unloaded_at,
  };
}

export async function listRecurringBookingTemplates(
  clientId?: string
): Promise<RecurringBookingTemplate[]> {
  if (!isSupabaseAdminConfigured()) {
    const all = readSandboxDb().recurring_booking_templates;
    return all
      .filter((t) => (!clientId ? true : t.client_id === clientId))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  let query = createSupabaseAdminClient()
    .from('recurring_booking_templates')
    .select('*')
    .order('created_at', { ascending: false });
  if (clientId) query = query.eq('client_id', clientId);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data || []) as RecurringBookingTemplate[];
}

export async function getRecurringBookingTemplate(
  templateId: string,
  clientId?: string
): Promise<RecurringBookingTemplate | null> {
  if (!isSupabaseAdminConfigured()) {
    return (
      readSandboxDb().recurring_booking_templates.find(
        (t) => t.id === templateId && (!clientId || t.client_id === clientId)
      ) || null
    );
  }
  let query = createSupabaseAdminClient()
    .from('recurring_booking_templates')
    .select('*')
    .eq('id', templateId);
  if (clientId) query = query.eq('client_id', clientId);
  const { data, error } = await query.maybeSingle();
  if (error) throw new Error(error.message);
  return data as RecurringBookingTemplate | null;
}

export async function createRecurringBookingTemplate(
  input: Omit<RecurringBookingTemplate, 'id' | 'last_run_date' | 'status' | 'created_at' | 'updated_at'>
): Promise<RecurringBookingTemplate> {
  const now = new Date().toISOString();
  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    const record: RecurringBookingTemplate = {
      ...input,
      id: crypto.randomUUID(),
      last_run_date: null,
      status: 'ACTIVE',
      created_at: now,
      updated_at: now,
    };
    db.recurring_booking_templates.unshift(record);
    writeSandboxDb(db);
    return record;
  }
  const { data, error } = await createSupabaseAdminClient()
    .from('recurring_booking_templates')
    .insert({
      ...input,
      last_run_date: null,
      status: 'ACTIVE',
    })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as RecurringBookingTemplate;
}

export async function updateRecurringBookingTemplate(
  templateId: string,
  clientId: string,
  patch: Partial<
    Omit<RecurringBookingTemplate, 'id' | 'client_id' | 'created_at' | 'updated_at'>
  >
): Promise<RecurringBookingTemplate | null> {
  const now = new Date().toISOString();
  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    const idx = db.recurring_booking_templates.findIndex(
      (t) => t.id === templateId && t.client_id === clientId
    );
    if (idx === -1) return null;
    const updated: RecurringBookingTemplate = {
      ...db.recurring_booking_templates[idx],
      ...patch,
      updated_at: now,
    };
    db.recurring_booking_templates[idx] = updated;
    writeSandboxDb(db);
    return updated;
  }
  const { data, error } = await createSupabaseAdminClient()
    .from('recurring_booking_templates')
    .update({ ...patch, updated_at: now })
    .eq('id', templateId)
    .eq('client_id', clientId)
    .select('*')
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data as RecurringBookingTemplate | null;
}

export async function runRecurringBookingTemplate(
  templateId: string,
  clientId: string,
  runDate?: string
): Promise<{ template: RecurringBookingTemplate; bundle: TripBundle }> {
  const template = await getRecurringBookingTemplate(templateId, clientId);
  if (!template) {
    const err = new Error('Recurring booking template not found.') as Error & { status: number };
    err.status = 404;
    throw err;
  }
  if (template.status !== 'ACTIVE') {
    throw createConflictError(`Only ACTIVE templates can create trips (current: ${template.status}).`);
  }
  const targetDate =
    runDate && /^\d{4}-\d{2}-\d{2}$/.test(runDate)
      ? runDate
      : new Date().toISOString().slice(0, 10);

  const bundle = await createTripWithFinancials({
    client_id: template.client_id,
    shipper_location_id: template.shipper_location_id || null,
    recurring_template_id: template.id,
    trip_date: targetDate,
    driver_name: 'TBD Dispatch',
    driver_phone: 'TBD',
    origin_hub: template.origin_hub,
    destination_hub: template.destination_hub,
    consignee_name: template.consignee_name || undefined,
    goods_description: template.goods_description || undefined,
    charged_weight_kg: template.charged_weight_kg || undefined,
    client_freight: Number(template.client_freight),
    truck_hire: Number(template.truck_hire),
  });

  const nextRunDate = advanceRecurringRunDate(
    targetDate,
    template.frequency,
    template.day_of_month
  );
  const updatedTemplate =
    (await updateRecurringBookingTemplate(template.id, clientId, {
      last_run_date: targetDate,
      next_run_date: nextRunDate,
    })) || { ...template, last_run_date: targetDate, next_run_date: nextRunDate };

  return { template: updatedTemplate, bundle };
}

export async function listInvoiceDisputes(filters?: {
  clientId?: string;
  tripId?: string;
  status?: InvoiceDisputeStatus;
}): Promise<InvoiceDispute[]> {
  if (!isSupabaseAdminConfigured()) {
    return readSandboxDb()
      .invoice_disputes.filter((d) => {
        if (filters?.clientId && d.client_id !== filters.clientId) return false;
        if (filters?.tripId && d.trip_id !== filters.tripId) return false;
        if (filters?.status && d.status !== filters.status) return false;
        return true;
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  let query = createSupabaseAdminClient()
    .from('invoice_disputes')
    .select('*')
    .order('created_at', { ascending: false });
  if (filters?.clientId) query = query.eq('client_id', filters.clientId);
  if (filters?.tripId) query = query.eq('trip_id', filters.tripId);
  if (filters?.status) query = query.eq('status', filters.status);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data || []) as InvoiceDispute[];
}

export async function createInvoiceDispute(input: {
  trip_id: string;
  client_id: string;
  reason: string;
  created_by: string;
}): Promise<InvoiceDispute> {
  const now = new Date().toISOString();
  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    const open = db.invoice_disputes.find(
      (d) => d.trip_id === input.trip_id && d.status === 'OPEN'
    );
    if (open) {
      throw createConflictError('An open invoice dispute already exists for this LR.');
    }
    const record: InvoiceDispute = {
      id: crypto.randomUUID(),
      trip_id: input.trip_id,
      client_id: input.client_id,
      reason: input.reason.trim(),
      status: 'OPEN',
      resolution_note: null,
      created_by: input.created_by,
      resolved_by: null,
      created_at: now,
      resolved_at: null,
    };
    db.invoice_disputes.unshift(record);
    writeSandboxDb(db);
    return record;
  }
  const { data, error } = await createSupabaseAdminClient()
    .from('invoice_disputes')
    .insert({
      trip_id: input.trip_id,
      client_id: input.client_id,
      reason: input.reason.trim(),
      status: 'OPEN',
      created_by: input.created_by,
    })
    .select('*')
    .single();
  if (error) {
    if (error.code === '23505') {
      throw createConflictError('An open invoice dispute already exists for this LR.');
    }
    throw new Error(error.message);
  }
  return data as InvoiceDispute;
}

export async function resolveInvoiceDispute(
  disputeId: string,
  decision: Extract<InvoiceDisputeStatus, 'RESOLVED' | 'DISMISSED'>,
  resolutionNote: string,
  resolvedBy: string
): Promise<InvoiceDispute | null> {
  const now = new Date().toISOString();
  if (!isSupabaseAdminConfigured()) {
    const db = readSandboxDb();
    const idx = db.invoice_disputes.findIndex((d) => d.id === disputeId);
    if (idx === -1) return null;
    if (db.invoice_disputes[idx].status !== 'OPEN') {
      throw createConflictError('This invoice dispute has already been closed.');
    }
    const updated: InvoiceDispute = {
      ...db.invoice_disputes[idx],
      status: decision,
      resolution_note: resolutionNote.trim() || null,
      resolved_by: resolvedBy,
      resolved_at: now,
    };
    db.invoice_disputes[idx] = updated;
    writeSandboxDb(db);
    return updated;
  }
  const sb = createSupabaseAdminClient();
  const { data, error } = await sb
    .from('invoice_disputes')
    .update({
      status: decision,
      resolution_note: resolutionNote.trim() || null,
      resolved_by: resolvedBy,
      resolved_at: now,
    })
    .eq('id', disputeId)
    .eq('status', 'OPEN')
    .select('*')
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) {
    const { data: exists } = await sb
      .from('invoice_disputes')
      .select('id')
      .eq('id', disputeId)
      .maybeSingle();
    if (!exists) return null;
    throw createConflictError('This invoice dispute has already been closed.');
  }
  return data as InvoiceDispute;
}

export type { RecurringBookingStatus };

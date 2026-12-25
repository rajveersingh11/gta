import crypto from 'crypto';
import { createSupabaseAdminClient, isSupabaseAdminConfigured } from '@/lib/supabase/server';
import { queueComplianceExpiryAlerts } from '@/lib/compliance/expiryScanner';

export type NotificationChannel = 'EMAIL' | 'WHATSAPP';
export type NotificationEventType =
  | 'ETA_UPDATE'
  | 'POD_REMINDER'
  | 'TRIP_EXCEPTION'
  | 'DRIVER_ASSIGNED'
  | 'TRIP_CANCELLATION'
  | 'CLIENT_CHANGE'
  | 'HALTING_CLAIM';

export interface QueuedNotification {
  id: string;
  trip_id: string;
  channel: NotificationChannel;
  recipient: string;
  event_type: NotificationEventType;
  message: string;
  idempotency_key: string;
  attempts: number;
}

export async function enqueueTripLifecycleNotice(input: {
  tripId: string;
  clientId: string;
  eventType: NotificationEventType;
  message: string;
  idempotencyKey: string;
}): Promise<void> {
  if (!isSupabaseAdminConfigured()) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('Persistent notification storage must be configured in production.');
    }
    return;
  }

  const client = createSupabaseAdminClient();
  const { data: preferences, error: preferenceError } = await client
    .from('notification_preferences')
    .select('channel')
    .eq('client_id', input.clientId)
    .eq('event_type', input.eventType)
    .eq('enabled', true);
  if (preferenceError) {
    throw new Error(`Unable to load notification preferences: ${preferenceError.message}`);
  }
  if (!preferences?.length) return;

  const { data: contact, error: contactError } = await client
    .from('clients')
    .select('accounts_email, dispatch_whatsapp')
    .eq('id', input.clientId)
    .maybeSingle();
  if (contactError) {
    throw new Error(`Unable to load notification recipient: ${contactError.message}`);
  }
  if (!contact) return;

  const rows = preferences.flatMap(({ channel }) => {
    const recipient =
      channel === 'EMAIL' ? contact.accounts_email : contact.dispatch_whatsapp;
    if (!recipient?.trim()) return [];
    return [
      {
        trip_id: input.tripId,
        channel,
        recipient: recipient.trim(),
        event_type: input.eventType,
        message: input.message.slice(0, 1000),
        idempotency_key: `${input.idempotencyKey}:${channel}`,
      },
    ];
  });
  if (!rows.length) return;

  const { error } = await client
    .from('trip_notifications')
    .upsert(rows, { onConflict: 'idempotency_key', ignoreDuplicates: true });
  if (error) {
    throw new Error(`Unable to queue ${input.eventType} notification: ${error.message}`);
  }
}

export async function enqueueEtaUpdate(input: {
  tripId: string;
  clientId: string;
  lrNumber: string;
  destination: string;
  expectedDeliveryAt: string;
}): Promise<void> {
  if (!isSupabaseAdminConfigured()) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('Persistent notification storage must be configured in production.');
    }
    return;
  }

  const client = createSupabaseAdminClient();
  const { data: preferences, error: preferenceError } = await client
    .from('notification_preferences')
    .select('channel')
    .eq('client_id', input.clientId)
    .eq('event_type', 'ETA_UPDATE')
    .eq('enabled', true);
  if (preferenceError) throw new Error(`Unable to load notification preferences: ${preferenceError.message}`);
  if (!preferences?.length) return;

  const { data: contact, error: contactError } = await client
    .from('clients')
    .select('accounts_email, dispatch_whatsapp')
    .eq('id', input.clientId)
    .maybeSingle();
  if (contactError) throw new Error(`Unable to load notification recipient: ${contactError.message}`);
  if (!contact) throw new Error('Client notification recipient was not found.');

  const message = `Shipment ${input.lrNumber} to ${input.destination} is now expected on ${new Date(input.expectedDeliveryAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}.`;
  const rows = preferences.flatMap(({ channel }) => {
    const recipient =
      channel === 'EMAIL' ? contact.accounts_email : contact.dispatch_whatsapp;
    if (!recipient?.trim()) return [];
    return [{
      trip_id: input.tripId,
      channel,
      recipient: recipient.trim(),
      event_type: 'ETA_UPDATE',
      message,
      idempotency_key: `eta:${input.tripId}:${input.expectedDeliveryAt}:${channel}`,
    }];
  });
  if (!rows.length) return;

  const { error } = await client
    .from('trip_notifications')
    .upsert(rows, { onConflict: 'idempotency_key', ignoreDuplicates: true });
  if (error) throw new Error(`Unable to queue ETA notification: ${error.message}`);
}

interface ClientTripAlert {
  id: string;
  client_id: string;
  lr_number: string;
  destination_hub: string;
}

async function enqueueClientTripAlerts(
  trips: ClientTripAlert[],
  eventType: 'POD_REMINDER' | 'TRIP_EXCEPTION',
  messageForTrip: (trip: ClientTripAlert) => string
): Promise<number> {
  if (!trips.length) return 0;
  const client = createSupabaseAdminClient();
  const clientIds = [...new Set(trips.map((trip) => trip.client_id))];
  const [{ data: preferences, error: preferenceError }, { data: contacts, error: contactError }] =
    await Promise.all([
      client
        .from('notification_preferences')
        .select('client_id, channel')
        .in('client_id', clientIds)
        .eq('event_type', eventType)
        .eq('enabled', true),
      client
        .from('clients')
        .select('id, accounts_email, dispatch_whatsapp')
        .in('id', clientIds),
    ]);
  if (preferenceError) throw new Error(`Unable to load ${eventType} preferences: ${preferenceError.message}`);
  if (contactError) throw new Error(`Unable to load ${eventType} recipients: ${contactError.message}`);

  const contactsByClient = new Map((contacts || []).map((contact) => [contact.id, contact]));
  const channelsByClient = new Map<string, Set<string>>();
  for (const preference of preferences || []) {
    const channels = channelsByClient.get(preference.client_id) || new Set<string>();
    channels.add(preference.channel);
    channelsByClient.set(preference.client_id, channels);
  }
  const dayKey = new Date().toISOString().slice(0, 10);
  const rows = trips.flatMap((trip) => {
    const contact = contactsByClient.get(trip.client_id);
    const channels = channelsByClient.get(trip.client_id);
    if (!contact || !channels) return [];
    return [...channels].flatMap((channel) => {
      const recipient = channel === 'EMAIL' ? contact.accounts_email : contact.dispatch_whatsapp;
      if (!recipient?.trim()) return [];
      return [{
        trip_id: trip.id,
        channel,
        recipient: recipient.trim(),
        event_type: eventType,
        message: messageForTrip(trip),
        idempotency_key: `${eventType.toLowerCase()}:${trip.id}:${dayKey}:${channel}`,
      }];
    });
  });
  if (!rows.length) return 0;
  const { error } = await client
    .from('trip_notifications')
    .upsert(rows, { onConflict: 'idempotency_key', ignoreDuplicates: true });
  if (error) throw new Error(`Unable to queue ${eventType} notifications: ${error.message}`);
  return rows.length;
}

export async function enqueuePendingPodReminders(): Promise<number> {
  if (!isSupabaseAdminConfigured()) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('Persistent notification storage must be configured in production.');
    }
    return 0;
  }
  const client = createSupabaseAdminClient();
  const reminderBefore = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
  const { data: trips, error } = await client
    .from('trips')
    .select('id, client_id, lr_number, destination_hub')
    .eq('cancellation_status', 'ACTIVE')
    .not('unloaded_at', 'is', null)
    .is('pod_photo_url', null)
    .lt('unloaded_at', reminderBefore)
    .limit(200);
  if (error) throw new Error(`Unable to load trips needing POD reminders: ${error.message}`);
  return enqueueClientTripAlerts(
    trips || [],
    'POD_REMINDER',
    (trip) => `POD is still pending for shipment ${trip.lr_number} to ${trip.destination_hub}. Please contact dispatch if the signed proof has already been submitted.`
  );
}

export async function enqueueOverdueTripAlerts(): Promise<number> {
  if (!isSupabaseAdminConfigured()) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('Persistent notification storage must be configured in production.');
    }
    return 0;
  }
  const client = createSupabaseAdminClient();
  const now = new Date().toISOString();
  const { data: trips, error } = await client
    .from('trips')
    .select('id, client_id, lr_number, destination_hub')
    .eq('cancellation_status', 'ACTIVE')
    .eq('pod_status', 'In Transit')
    .is('unloaded_at', null)
    .not('expected_delivery_at', 'is', null)
    .lt('expected_delivery_at', now)
    .limit(200);
  if (error) throw new Error(`Unable to load overdue trips: ${error.message}`);
  return enqueueClientTripAlerts(
    trips || [],
    'TRIP_EXCEPTION',
    (trip) => `Shipment ${trip.lr_number} to ${trip.destination_hub} is past its expected delivery time. Please contact dispatch for an update.`
  );
}

function isValidCronToken(req: Request): boolean {
  const secret = process.env.NOTIFICATION_CRON_SECRET;
  if (!secret) return process.env.NODE_ENV !== 'production';
  const supplied = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || '';
  const a = Buffer.from(supplied);
  const b = Buffer.from(secret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function getNotificationProviderStatus(): {
  webhookConfigured: boolean;
  cronSecretConfigured: boolean;
} {
  const rawUrl = process.env.NOTIFICATION_PROVIDER_URL?.trim();
  const token = process.env.NOTIFICATION_PROVIDER_TOKEN?.trim();
  let webhookValid = false;
  if (rawUrl && token) {
    try {
      const url = new URL(rawUrl);
      webhookValid =
        (process.env.NODE_ENV !== 'production' || url.protocol === 'https:') &&
        !url.username &&
        !url.password;
    } catch {
      webhookValid = false;
    }
  }
  return {
    webhookConfigured: webhookValid,
    cronSecretConfigured: Boolean(process.env.NOTIFICATION_CRON_SECRET?.trim()),
  };
}

function getProviderConfig(): { url: URL; token: string } {
  const rawUrl = process.env.NOTIFICATION_PROVIDER_URL?.trim();
  const token = process.env.NOTIFICATION_PROVIDER_TOKEN?.trim();
  if (!rawUrl || !token) throw new Error('Notification provider configuration is incomplete.');
  const url = new URL(rawUrl);
  if (
    (process.env.NODE_ENV === 'production' && url.protocol !== 'https:') ||
    url.username ||
    url.password
  ) {
    throw new Error('Notification provider URL must use HTTPS and must not contain credentials.');
  }
  return { url, token };
}

function retryDelaySeconds(attempts: number): number {
  return [60, 300, 900, 3600][Math.min(Math.max(attempts - 1, 0), 3)];
}

export async function runReminderAndComplianceScans(): Promise<{
  expiringPucCount: number;
  expiringEwayBillCount: number;
  queuedEwayAlerts: number;
}> {
  if (!isSupabaseAdminConfigured()) {
    throw new Error('Persistent notification storage must be configured.');
  }
  await enqueuePendingPodReminders();
  await enqueueOverdueTripAlerts();
  return await queueComplianceExpiryAlerts();
}

export async function dispatchQueuedNotifications(
  req: Request,
  options?: { skipCronAuth?: boolean }
): Promise<{
  claimed: number;
  sent: number;
  retried: number;
  failed: number;
}> {
  if (!options?.skipCronAuth && !isValidCronToken(req)) {
    throw new Error('Notification dispatch authorization failed.');
  }
  if (!isSupabaseAdminConfigured()) {
    throw new Error('Persistent notification storage must be configured.');
  }
  const provider = getProviderConfig();
  const client = createSupabaseAdminClient();
  await runReminderAndComplianceScans();
  const { data, error } = await client.rpc('claim_trip_notifications', { batch_size: 20 });
  if (error) throw new Error(`Unable to claim notifications: ${error.message}`);

  const rows = (data || []) as QueuedNotification[];
  const result = { claimed: rows.length, sent: 0, retried: 0, failed: 0 };
  for (const notification of rows) {
    let deliveryError: string | null = null;
    let httpStatus: number | null = null;
    let providerMessageId: string | null = null;
    let responseSnippet: string | null = null;
    try {
      const response = await fetch(provider.url, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${provider.token}`,
          'content-type': 'application/json',
          'idempotency-key': notification.idempotency_key,
        },
        body: JSON.stringify({
          channel: notification.channel.toLowerCase(),
          recipient: notification.recipient,
          eventType: notification.event_type,
          message: notification.message,
          idempotencyKey: notification.idempotency_key,
        }),
        cache: 'no-store',
        signal: AbortSignal.timeout(10_000),
      });
      httpStatus = response.status;
      const rawText = await response.text().catch(() => '');
      responseSnippet = rawText ? rawText.slice(0, 300) : null;
      if (rawText) {
        try {
          const parsedBody = JSON.parse(rawText) as {
            id?: unknown;
            messageId?: unknown;
            message_id?: unknown;
          };
          const candidateId =
            parsedBody.messageId || parsedBody.message_id || parsedBody.id;
          if (typeof candidateId === 'string' && candidateId.trim()) {
            providerMessageId = candidateId.trim().slice(0, 128);
          }
        } catch {
          // Non-JSON provider response; keep truncated snippet only.
        }
      }
      if (!response.ok) deliveryError = `Provider returned HTTP ${response.status}.`;
    } catch (error) {
      deliveryError = error instanceof Error ? error.message.slice(0, 300) : 'Provider request failed.';
    }

    const terminal = Boolean(deliveryError && notification.attempts >= 5);
    const attemptNow = new Date().toISOString();
    const { error: attemptError } = await client
      .from('trip_notification_attempts')
      .insert({
        notification_id: notification.id,
        attempt_no: notification.attempts,
        http_status: httpStatus,
        provider_message_id: providerMessageId,
        response_snippet: responseSnippet,
        error_message: deliveryError,
        attempted_at: attemptNow,
      });
    if (attemptError) {
      throw new Error(
        `Unable to record attempt history for notification ${notification.id}: ${attemptError.message}`
      );
    }

    const update = deliveryError
      ? {
          status: terminal ? 'FAILED' : 'PENDING',
          provider_status_code: httpStatus,
          last_error: deliveryError,
          next_attempt_at: new Date(Date.now() + retryDelaySeconds(notification.attempts) * 1000).toISOString(),
          updated_at: attemptNow,
        }
      : {
          status: 'SENT',
          provider_message_id: providerMessageId,
          provider_status_code: httpStatus,
          last_error: null,
          updated_at: attemptNow,
        };
    const { error: updateError } = await client
      .from('trip_notifications')
      .update(update)
      .eq('id', notification.id)
      .eq('status', 'PROCESSING');
    if (updateError) throw new Error(`Unable to update notification ${notification.id}: ${updateError.message}`);
    if (!deliveryError) result.sent += 1;
    else if (terminal) result.failed += 1;
    else result.retried += 1;
  }
  return result;
}

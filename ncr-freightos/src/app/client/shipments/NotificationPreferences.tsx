'use client';

import { useEffect, useState } from 'react';

type Channel = 'EMAIL' | 'WHATSAPP';
type EventType =
  | 'ETA_UPDATE'
  | 'POD_REMINDER'
  | 'TRIP_EXCEPTION'
  | 'DRIVER_ASSIGNED'
  | 'TRIP_CANCELLATION'
  | 'CLIENT_CHANGE'
  | 'HALTING_CLAIM';
type Preferences = Record<EventType, Record<Channel, boolean>>;

const CHANNELS: Array<{ value: Channel; label: string }> = [
  { value: 'EMAIL', label: 'Email' },
  { value: 'WHATSAPP', label: 'WhatsApp' },
];

const EVENTS: Array<{ value: EventType; label: string; description: string }> = [
  {
    value: 'ETA_UPDATE',
    label: 'ETA changes',
    description: 'Receive a message when dispatch updates a shipment ETA.',
  },
  {
    value: 'POD_REMINDER',
    label: 'Pending POD reminders',
    description: 'Receive a daily reminder when proof of delivery remains pending after unloading.',
  },
  {
    value: 'TRIP_EXCEPTION',
    label: 'Overdue trip alerts',
    description: 'Receive a daily alert when an active trip is past its expected delivery time.',
  },
  {
    value: 'DRIVER_ASSIGNED',
    label: 'Driver & truck assignment',
    description: 'Receive a message when a fleet truck and driver are assigned to your shipment.',
  },
  {
    value: 'TRIP_CANCELLATION',
    label: 'Cancellation updates',
    description: 'Receive updates when a cancellation request is submitted, approved, or rejected.',
  },
  {
    value: 'CLIENT_CHANGE',
    label: 'Account & invoice request updates',
    description: 'Receive updates when your account or invoice correction requests are reviewed.',
  },
  {
    value: 'HALTING_CLAIM',
    label: 'Halting / detention claim updates',
    description: 'Receive updates when a halting claim is logged or reviewed for your shipment.',
  },
];

function emptyPreferences(): Preferences {
  return {
    ETA_UPDATE: { EMAIL: false, WHATSAPP: false },
    POD_REMINDER: { EMAIL: false, WHATSAPP: false },
    TRIP_EXCEPTION: { EMAIL: false, WHATSAPP: false },
    DRIVER_ASSIGNED: { EMAIL: false, WHATSAPP: false },
    TRIP_CANCELLATION: { EMAIL: false, WHATSAPP: false },
    CLIENT_CHANGE: { EMAIL: false, WHATSAPP: false },
    HALTING_CLAIM: { EMAIL: false, WHATSAPP: false },
  };
}

export function NotificationPreferences() {
  const [preferences, setPreferences] = useState<Preferences>(emptyPreferences);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/client/notification-preferences', { cache: 'no-store' })
      .then(async (response) => {
        const payload = (await response.json()) as {
          preferences?: Array<{ event_type: EventType; channel: Channel; enabled: boolean }>;
          error?: string;
        };
        if (!response.ok) throw new Error(payload.error || 'Unable to load preferences.');
        const next = emptyPreferences();
        for (const preference of payload.preferences || []) {
          next[preference.event_type][preference.channel] = preference.enabled;
        }
        if (active) setPreferences(next);
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : 'Unable to load preferences.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function updatePreference(eventType: EventType, channel: Channel, enabled: boolean) {
    const previous = preferences[eventType][channel];
    const key = `${eventType}:${channel}`;
    setPreferences((current) => ({
      ...current,
      [eventType]: { ...current[eventType], [channel]: enabled },
    }));
    setSaving(key);
    setError('');
    try {
      const response = await fetch('/api/client/notification-preferences', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ eventType, channel, enabled }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error || 'Unable to save preference.');
    } catch (saveError) {
      setPreferences((current) => ({
        ...current,
        [eventType]: { ...current[eventType], [channel]: previous },
      }));
      setError(saveError instanceof Error ? saveError.message : 'Unable to save preference.');
    } finally {
      setSaving(null);
    }
  }

  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
      <h2 className="font-bold text-[#24211f]">Shipment notifications</h2>
      <p className="mt-1 text-xs text-stone-600">
        Choose your channels for each notification type. Everything is off until you opt in.
      </p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {EVENTS.map(({ value, label, description }) => (
          <fieldset key={value} className="rounded-lg border border-stone-200 p-3">
            <legend className="px-1 text-sm font-bold text-stone-800">{label}</legend>
            <p className="text-[11px] text-stone-600">{description}</p>
            <div className="mt-3 flex flex-wrap gap-4">
              {CHANNELS.map((channel) => (
                <label key={channel.value} className="flex items-center gap-2 text-sm text-stone-700">
                  <input
                    type="checkbox"
                    checked={preferences[value][channel.value]}
                    disabled={loading || saving !== null}
                    onChange={(event) => void updatePreference(value, channel.value, event.target.checked)}
                  />
                  {channel.label}
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
      {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
      {saving && <p className="mt-2 text-xs text-stone-500">Saving preference…</p>}
    </section>
  );
}

'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  CloudOff,
  FileText,
  Film,
  Lock,
  MapPin,
  MessageSquare,
  Navigation,
  Phone,
  Printer,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Truck,
  ZoomIn,
} from 'lucide-react';
import { DriverTripView } from '@/types/freight';
import { compressDriverPhoto } from '@/lib/utils/compressImage';
import { formatWhatsAppUrl } from '@/lib/utils/compliance';
import {
  computeDetentionStatus,
  MAX_POD_OTP_ATTEMPTS,
} from '@/lib/utils/operations';
import { useToast } from '@/components/ui/ToastProvider';
import { PhotoLightbox } from '@/components/ui/PhotoLightbox';
import { LiveCameraModal } from '@/components/driver/LiveCameraModal';
import { FlowVideoPlayer } from '@/components/ui/FlowVideoPlayer';
import { FLOW_MEDIA_ASSETS } from '@/lib/constants/mediaAssets';
import {
  enqueueDriverAction,
  isNetworkOfflineError,
  listQueuedDriverActions,
  OfflineDriverQueueItem,
  removeQueuedDriverAction,
  updateQueuedDriverAction,
} from '@/lib/offline/driverQueue';

type PhotoSlot = 'empty' | 'loading_50' | 'loading_100' | 'seal' | 'pod';
type DriverTab = 'duty' | 'photos' | 'docs';

const UPLOAD_STEPS: Array<{
  slot: PhotoSlot;
  titleEn: string;
  titleHi: string;
  subtitleEn: string;
  subtitleHi: string;
  field: keyof Pick<
    DriverTripView,
    | 'empty_photo_url'
    | 'loading_50_photo_url'
    | 'loading_100_photo_url'
    | 'seal_photo_url'
    | 'pod_photo_url'
  >;
}> = [
  {
    slot: 'empty',
    titleEn: '1. Empty Container + Front Plate',
    titleHi: '1. Khali Container + Gaadi Number Plate',
    subtitleEn: 'Click before loading starts at factory dock',
    subtitleHi: 'Load shuru hone se pehle gate par click karein',
    field: 'empty_photo_url',
  },
  {
    slot: 'loading_50',
    titleEn: '2. 50% Loaded Photo',
    titleHi: '2. Aadha Load (50%) Photo',
    subtitleEn: 'Mid-loading cargo stacking verification',
    subtitleHi: 'Maal aadha bharne ke baad photo daalein',
    field: 'loading_50_photo_url',
  },
  {
    slot: 'loading_100',
    titleEn: '3. 100% Loaded (Before Door Close)',
    titleHi: '3. Poora Load (100% Darwaza Band Se Pehle)',
    subtitleEn: 'Full container check before sealing',
    subtitleHi: 'Container seal karne se pehle photo lein',
    field: 'loading_100_photo_url',
  },
  {
    slot: 'seal',
    titleEn: '4. Locked Bolt Seal + Rear Plate',
    titleHi: '4. Bolt Seal + Peeche Number Plate Photo',
    subtitleEn: 'Must show serial number clearly',
    subtitleHi: 'Seal ka serial number saaf dikhna chahiye',
    field: 'seal_photo_url',
  },
  {
    slot: 'pod',
    titleEn: '5. Signed POD Copy (Unloaded)',
    titleHi: '5. Signed POD Copy (Delivery Ke Baad)',
    subtitleEn: 'Receiver sign & stamp on LR yellow copy',
    subtitleHi: 'Party sign aur stamp wali LR photo daalein',
    field: 'pod_photo_url',
  },
];

function getDriverTokenFromUrl(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  return new URLSearchParams(window.location.search).get('token') || undefined;
}

function formatShortTime(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });
}

export function DriverPodClient({ initialTrip }: { initialTrip: DriverTripView }) {
  const { pushToast } = useToast();
  const [trip, setTrip] = useState<DriverTripView>(initialTrip);
  const [lang, setLang] = useState<'en' | 'hi'>('en');
  const [activeTab, setActiveTab] = useState<DriverTab>('duty');
  const [uploadingSlot, setUploadingSlot] = useState<PhotoSlot | null>(null);
  const [checkinBusy, setCheckinBusy] = useState<string | null>(null);
  const [sealInput, setSealInput] = useState(initialTrip.bolt_seal_number || '');
  const [podOtpInput, setPodOtpInput] = useState('');
  const [compressedSizes, setCompressedSizes] = useState<Record<string, number>>({});
  const [lightbox, setLightbox] = useState<{ src: string; label: string } | null>(null);
  const [sharingLocation, setSharingLocation] = useState(false);
  const [locationBusy, setLocationBusy] = useState(false);
  const [locationError, setLocationError] = useState('');
  const locationWatchId = useRef<number | null>(null);
  const locationLastSentAt = useRef(0);
  const [queuedItems, setQueuedItems] = useState<OfflineDriverQueueItem[]>([]);
  const [queueUnavailable, setQueueUnavailable] = useState(false);
  const [syncingQueue, setSyncingQueue] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [expenseCategory, setExpenseCategory] = useState<'FUEL' | 'TOLL' | 'OTHER'>('FUEL');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseDescription, setExpenseDescription] = useState('');
  const [expenseReceipt, setExpenseReceipt] = useState<File | null>(null);
  const [expenseBusy, setExpenseBusy] = useState(false);
  const [waypointBusy, setWaypointBusy] = useState<string | null>(null);
  const [cameraTarget, setCameraTarget] = useState<
    { kind: 'pod_slot'; slot: PhotoSlot; title: string } | { kind: 'expense_receipt'; title: string } | null
  >(null);
  const [submittedExpenses, setSubmittedExpenses] = useState<
    Array<{ id: string; category: string; amount: number; description: string; status: string }>
  >([]);
  const syncQueueRef = useRef<() => Promise<void>>(async () => {});

  const completedCount = UPLOAD_STEPS.filter((s) => Boolean(trip[s.field])).length;
  const pct = Math.round((completedCount / UPLOAD_STEPS.length) * 100);
  const dispatchPhone = trip.dispatch_phone || '+919876543210';

  const mapsUrl = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(
    trip.origin_hub
  )}&destination=${encodeURIComponent(trip.destination_hub)}`;

  const detentionWhatsAppUrl = formatWhatsAppUrl(
    dispatchPhone,
    `Driver Update - LR: ${trip.lr_number} | Vehicle: ${trip.vehicle_number} | Driver: ${trip.driver_name} | Seal: ${trip.bolt_seal_number || 'Pending'} | Status: ${trip.pod_status}. Requesting dispatch desk assistance.`
  );

  useEffect(() => {
    let active = true;
    const syncOnlineStatus = () => {
      if (!active) return;
      setIsOnline(navigator.onLine);
      if (navigator.onLine) {
        void syncQueueRef.current();
      }
    };
    listQueuedDriverActions(trip.id).then((res) => {
      if (!active) return;
      setQueuedItems(res.items);
      setQueueUnavailable(Boolean(res.unavailable));
      setIsOnline(navigator.onLine);
    });
    window.addEventListener('online', syncOnlineStatus);
    window.addEventListener('offline', syncOnlineStatus);
    return () => {
      active = false;
      window.removeEventListener('online', syncOnlineStatus);
      window.removeEventListener('offline', syncOnlineStatus);
      if (locationWatchId.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(locationWatchId.current);
      }
    };
  }, [trip.id]);

  function getCurrentPosition(): Promise<GeolocationPosition> {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error('Location services are not available in this browser.'));
        return;
      }
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: false,
        maximumAge: 60_000,
        timeout: 15_000,
      });
    });
  }

  async function sendLocation(position: GeolocationPosition) {
    const driverToken = getDriverTokenFromUrl();
    const response = await fetch(`/api/trips/${trip.id}/location`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'location',
        driverToken,
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracy: position.coords.accuracy,
      }),
    });
    if (!response.ok) {
      const payload = (await response.json()) as { error?: string };
      throw new Error(payload.error || 'Unable to share location.');
    }
  }

  async function startLocationSharing() {
    setLocationBusy(true);
    setLocationError('');
    let consentGranted = false;
    try {
      const position = await getCurrentPosition();
      const driverToken = getDriverTokenFromUrl();
      const consentResponse = await fetch(`/api/trips/${trip.id}/location`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'consent', driverToken }),
      });
      const consentPayload = (await consentResponse.json()) as { error?: string };
      if (!consentResponse.ok) {
        throw new Error(consentPayload.error || 'Unable to record location consent.');
      }
      consentGranted = true;
      await sendLocation(position);
      locationLastSentAt.current = Date.now();
      setSharingLocation(true);
      locationWatchId.current = navigator.geolocation.watchPosition(
        (nextPosition) => {
          if (Date.now() - locationLastSentAt.current < 120_000) return;
          locationLastSentAt.current = Date.now();
          void sendLocation(nextPosition).catch((error: unknown) => {
            setLocationError(error instanceof Error ? error.message : 'Location update failed.');
          });
        },
        (error) => setLocationError(error.message),
        { enableHighAccuracy: false, maximumAge: 60_000, timeout: 15_000 }
      );
    } catch (error) {
      let message = error instanceof Error ? error.message : 'Unable to start location sharing.';
      if (consentGranted) {
        try {
          const revokeResponse = await fetch(`/api/trips/${trip.id}/location`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'revoke',
              driverToken: getDriverTokenFromUrl(),
            }),
          });
          if (!revokeResponse.ok) {
            message += ' The server may retain consent until its six-hour expiry.';
          }
        } catch {
          message += ' The server may retain consent until its six-hour expiry.';
        }
      }
      setLocationError(message);
    } finally {
      setLocationBusy(false);
    }
  }

  async function stopLocationSharing() {
    if (locationWatchId.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(locationWatchId.current);
      locationWatchId.current = null;
    }
    setSharingLocation(false);
    setLocationBusy(true);
    setLocationError('');
    try {
      const response = await fetch(`/api/trips/${trip.id}/location`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'revoke',
          driverToken: getDriverTokenFromUrl(),
        }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error || 'Unable to revoke location sharing.');
    } catch (error) {
      setLocationError(
        `${error instanceof Error ? error.message : 'Unable to revoke location sharing.'} The last location will expire within six hours.`
      );
    } finally {
      setLocationBusy(false);
    }
  }

  async function refreshQueue() {
    const res = await listQueuedDriverActions(trip.id);
    setQueuedItems(res.items);
    setQueueUnavailable(Boolean(res.unavailable));
  }

  async function syncOfflineQueue() {
    if (syncingQueue || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
    setSyncingQueue(true);
    try {
      const { items } = await listQueuedDriverActions(trip.id);
      const driverToken = getDriverTokenFromUrl();
      let syncedCount = 0;
      let conflictCount = 0;

      for (const item of items) {
        if (item.status === 'CONFLICT') continue;
        try {
          if (item.actionType === 'driver_checkin' && item.checkinType) {
            const res = await fetch(`/api/trips/${trip.id}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                action: 'driver_checkin',
                checkinType: item.checkinType,
                bolt_seal_number:
                  item.checkinType === 'confirm_seal' ? item.boltSealNumber : undefined,
                driverToken: item.driverToken || driverToken,
              }),
            });
            const json = (await res.json()) as { driverTrip?: DriverTripView; error?: string };
            if (res.status === 409 || res.status === 404 || res.status === 410) {
              await updateQueuedDriverAction({
                ...item,
                attempts: item.attempts + 1,
                status: 'CONFLICT',
                lastError: json.error || 'Trip state changed on server; discard or re-submit.',
              });
              conflictCount += 1;
              continue;
            }
            if (!res.ok || !json.driverTrip) {
              throw new Error(json.error || 'Failed to sync check-in.');
            }
            setTrip(json.driverTrip);
            await removeQueuedDriverAction(item.clientActionId);
            syncedCount += 1;
          } else if (
            item.actionType === 'upload_photo' &&
            item.photoSlot &&
            item.photoBytes
          ) {
            const file = new File(
              [item.photoBytes],
              item.photoFileName || `${item.photoSlot}.jpg`,
              { type: item.photoMimeType || 'image/jpeg' }
            );
            const form = new FormData();
            form.append('file', file);
            form.append('bucket', 'pod-photos');
            form.append('key', item.photoSlot);
            form.append('tripId', trip.id);
            if (item.driverToken || driverToken) {
              form.append('driverToken', item.driverToken || driverToken || '');
            }
            const uploadRes = await fetch('/api/storage/upload', {
              method: 'POST',
              body: form,
            });
            const uploadJson = (await uploadRes.json()) as {
              storageRef?: string;
              error?: string;
            };
            if (!uploadRes.ok || !uploadJson.storageRef) {
              throw new Error(uploadJson.error || 'Storage upload failed');
            }
            const res = await fetch(`/api/trips/${trip.id}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                action: 'upload_photo',
                photoSlot: item.photoSlot,
                photoUrl: uploadJson.storageRef,
                driverToken: item.driverToken || driverToken,
              }),
            });
            const json = (await res.json()) as { driverTrip?: DriverTripView; error?: string };
            if (res.status === 409 || res.status === 404 || res.status === 410) {
              await updateQueuedDriverAction({
                ...item,
                attempts: item.attempts + 1,
                status: 'CONFLICT',
                lastError: json.error || 'Trip state changed on server; discard or re-submit.',
              });
              conflictCount += 1;
              continue;
            }
            if (!res.ok || !json.driverTrip) {
              throw new Error(json.error || 'Failed to sync photo.');
            }
            setTrip(json.driverTrip);
            if (item.photoSizeKb) {
              setCompressedSizes((prev) => ({ ...prev, [item.photoSlot!]: item.photoSizeKb! }));
            }
            await removeQueuedDriverAction(item.clientActionId);
            syncedCount += 1;
          }
        } catch (err) {
          await updateQueuedDriverAction({
            ...item,
            attempts: item.attempts + 1,
            status: 'FAILED',
            lastError: err instanceof Error ? err.message : 'Sync failed',
          });
        }
      }
      await refreshQueue();
      if (syncedCount > 0) {
        pushToast(`Synced ${syncedCount} queued offline update${syncedCount === 1 ? '' : 's'}.`, 'success');
      }
      if (conflictCount > 0) {
        pushToast(
          `${conflictCount} queued update${conflictCount === 1 ? '' : 's'} conflicted with trip state. Review and discard.`,
          'error'
        );
      }
    } finally {
      setSyncingQueue(false);
    }
  }

  useEffect(() => {
    syncQueueRef.current = syncOfflineQueue;
  });

  async function discardQueuedItem(clientActionId: string) {
    await removeQueuedDriverAction(clientActionId);
    await refreshQueue();
    pushToast('Discarded queued offline item.', 'success');
  }

  async function handleFileSelect(slot: PhotoSlot, file: File | undefined) {
    if (!file) return;
    const isPodOtpNeeded = slot === 'pod' && Boolean(trip.pod_otp_required && !trip.pod_otp_verified_at);
    if (isPodOtpNeeded && trip.pod_otp_locked) {
      pushToast(
        lang === 'hi'
          ? 'OTP lock ho gaya hai. Dispatch Admin ko call karein.'
          : 'Delivery OTP is locked. Call Dispatch Admin to reset.',
        'error'
      );
      return;
    }
    if (isPodOtpNeeded && !/^\d{6}$/.test(podOtpInput.trim())) {
      pushToast(
        lang === 'hi'
          ? 'POD upload se pehle 6-digit receiver OTP daalein.'
          : 'Enter the 6-digit consignee delivery OTP before uploading POD.',
        'error'
      );
      return;
    }
    if (isPodOtpNeeded && typeof navigator !== 'undefined' && !navigator.onLine) {
      pushToast(
        lang === 'hi'
          ? 'OTP verify karne ke liye internet zaroori hai.'
          : 'Connect to the internet to verify the consignee OTP and close POD.',
        'error'
      );
      return;
    }
    setUploadingSlot(slot);
    let compressed: File | null = null;
    const driverToken = getDriverTokenFromUrl();
    try {
      compressed = await compressDriverPhoto(file);
      const sizeKb = Math.round(compressed.size / 1024);

      if (typeof navigator !== 'undefined' && !navigator.onLine && !isPodOtpNeeded) {
        await enqueueDriverAction({
          tripId: trip.id,
          actionType: 'upload_photo',
          driverToken,
          expectedPodStatus: trip.pod_status,
          photoSlot: slot,
          photoFile: compressed,
        });
        await refreshQueue();
        pushToast(`Offline: ${slot.toUpperCase()} (${sizeKb} KB) queued for sync.`, 'success');
        return;
      }

      const form = new FormData();
      form.append('file', compressed);
      form.append('bucket', 'pod-photos');
      form.append('key', slot);
      form.append('tripId', trip.id);
      form.append('captureMode', 'IN_APP_CAMERA');
      if (driverToken) form.append('driverToken', driverToken);

      const uploadRes = await fetch('/api/storage/upload', {
        method: 'POST',
        body: form,
      });
      const uploadJson = (await uploadRes.json()) as {
        storageRef?: string;
        error?: string;
      };
      if (!uploadRes.ok || !uploadJson.storageRef) {
        throw new Error(uploadJson.error || 'Storage upload failed');
      }

      const res = await fetch(`/api/trips/${trip.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'upload_photo',
          photoSlot: slot,
          photoUrl: uploadJson.storageRef,
          driverToken,
          ...(isPodOtpNeeded ? { podOtp: podOtpInput.trim() } : {}),
        }),
      });
      const json = (await res.json()) as {
        driverTrip?: DriverTripView;
        error?: string;
        otpLocked?: boolean;
        remainingAttempts?: number;
      };
      if (!res.ok || !json.driverTrip) {
        if (slot === 'pod' && (typeof json.remainingAttempts === 'number' || json.otpLocked)) {
          const nextAttempts =
            typeof json.remainingAttempts === 'number'
              ? MAX_POD_OTP_ATTEMPTS - json.remainingAttempts
              : MAX_POD_OTP_ATTEMPTS;
          setTrip((prev) => ({
            ...prev,
            pod_otp_attempts: nextAttempts,
            pod_otp_locked: Boolean(json.otpLocked || nextAttempts >= MAX_POD_OTP_ATTEMPTS),
          }));
        }
        throw new Error(json.error || 'Upload failed');
      }
      setTrip(json.driverTrip);
      if (slot === 'pod') setPodOtpInput('');
      setCompressedSizes((prev) => ({ ...prev, [slot]: sizeKb }));
      pushToast(
        lang === 'hi'
          ? `Photo save ho gaya (${sizeKb} KB)`
          : `Uploaded ${slot.toUpperCase()} (${sizeKb} KB)`,
        'success'
      );
    } catch (err) {
      if (compressed && isNetworkOfflineError(err) && !isPodOtpNeeded) {
        try {
          await enqueueDriverAction({
            tripId: trip.id,
            actionType: 'upload_photo',
            driverToken,
            expectedPodStatus: trip.pod_status,
            photoSlot: slot,
            photoFile: compressed,
          });
          await refreshQueue();
          pushToast(`Network lost: ${slot.toUpperCase()} queued for sync.`, 'success');
          return;
        } catch (queueErr) {
          pushToast(
            queueErr instanceof Error ? queueErr.message : 'Unable to queue photo offline.',
            'error'
          );
          return;
        }
      }
      pushToast(err instanceof Error ? err.message : 'Photo upload failed', 'error');
    } finally {
      setUploadingSlot(null);
    }
  }

  async function handleSubmitExpense(e: React.FormEvent) {
    e.preventDefault();
    const driverToken = getDriverTokenFromUrl();
    if (!driverToken) {
      pushToast('Valid driver token is required.', 'error');
      return;
    }
    const parsedAmount = Number(expenseAmount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      pushToast('Enter a valid expense amount in INR.', 'error');
      return;
    }
    if (expenseDescription.trim().length < 3) {
      pushToast('Enter a brief note (at least 3 characters).', 'error');
      return;
    }
    setExpenseBusy(true);
    try {
      const formData = new FormData();
      formData.append('tripId', trip.id);
      formData.append('driverToken', driverToken);
      formData.append('category', expenseCategory);
      formData.append('amount', String(parsedAmount));
      formData.append('description', expenseDescription.trim());
      if (expenseReceipt) {
        formData.append('evidence', expenseReceipt);
        formData.append('captureMode', 'IN_APP_CAMERA');
      }
      const res = await fetch('/api/driver/expenses', {
        method: 'POST',
        body: formData,
      });
      const json = (await res.json()) as {
        cost?: { id: string; category: string; amount: number; description: string; status: string };
        error?: string;
      };
      if (!res.ok || !json.cost) {
        throw new Error(json.error || 'Unable to submit expense claim.');
      }
      setSubmittedExpenses((prev) => [json.cost!, ...prev]);
      setExpenseAmount('');
      setExpenseDescription('');
      setExpenseReceipt(null);
      pushToast(
        lang === 'hi'
          ? 'Kharch claim approval ke liye bheja gaya'
          : 'Expense claim submitted for admin approval',
        'success'
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Expense claim failed', 'error');
    } finally {
      setExpenseBusy(false);
    }
  }

  async function handleWaypointEvent(waypointId: string, waypointEvent: 'arrive' | 'depart') {
    const driverToken = getDriverTokenFromUrl();
    if (!driverToken) {
      pushToast('Valid driver token is required.', 'error');
      return;
    }
    setWaypointBusy(waypointId);
    try {
      const res = await fetch(`/api/trips/${trip.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_waypoint',
          waypointId,
          waypointEvent,
          driverToken,
        }),
      });
      const json = (await res.json()) as { driverTrip?: DriverTripView; error?: string };
      if (!res.ok || !json.driverTrip) {
        throw new Error(json.error || 'Unable to update stop checkpoint.');
      }
      setTrip(json.driverTrip);
      pushToast(
        waypointEvent === 'arrive' ? 'Stop arrival recorded.' : 'Stop departure recorded.',
        'success'
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Stop update failed', 'error');
    } finally {
      setWaypointBusy(null);
    }
  }

  async function handleDutyCheckin(
    checkinType: 'gate_in' | 'confirm_seal' | 'arrived_drop',
    e?: React.FormEvent
  ) {
    if (e) e.preventDefault();
    setCheckinBusy(checkinType);
    const driverToken = getDriverTokenFromUrl();
    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        await enqueueDriverAction({
          tripId: trip.id,
          actionType: 'driver_checkin',
          driverToken,
          expectedPodStatus: trip.pod_status,
          checkinType,
          boltSealNumber: checkinType === 'confirm_seal' ? sealInput : undefined,
        });
        await refreshQueue();
        pushToast('Offline: duty check-in queued for sync.', 'success');
        return;
      }

      const res = await fetch(`/api/trips/${trip.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'driver_checkin',
          checkinType,
          bolt_seal_number: checkinType === 'confirm_seal' ? sealInput : undefined,
          driverToken,
        }),
      });
      const json = (await res.json()) as { driverTrip?: DriverTripView; error?: string };
      if (!res.ok || !json.driverTrip) {
        throw new Error(json.error || 'Update failed');
      }
      setTrip(json.driverTrip);
      if (checkinType === 'confirm_seal') {
        setSealInput(json.driverTrip.bolt_seal_number || sealInput);
      }
      pushToast(
        checkinType === 'gate_in'
          ? 'Factory Gate arrival time stamped'
          : checkinType === 'confirm_seal'
            ? `Bolt Seal ${json.driverTrip.bolt_seal_number} saved`
            : 'Delivery arrival stamped — click Signed POD Photo (#5)',
        'success'
      );
    } catch (err) {
      if (isNetworkOfflineError(err)) {
        try {
          await enqueueDriverAction({
            tripId: trip.id,
            actionType: 'driver_checkin',
            driverToken,
            expectedPodStatus: trip.pod_status,
            checkinType,
            boltSealNumber: checkinType === 'confirm_seal' ? sealInput : undefined,
          });
          await refreshQueue();
          pushToast('Network lost: duty check-in queued for sync.', 'success');
          return;
        } catch (queueErr) {
          pushToast(
            queueErr instanceof Error ? queueErr.message : 'Unable to queue check-in offline.',
            'error'
          );
          return;
        }
      }
      pushToast(err instanceof Error ? err.message : 'Check-in failed', 'error');
    } finally {
      setCheckinBusy(null);
    }
  }

  const reportedLabel = formatShortTime(trip.reported_at);
  const unloadedLabel = formatShortTime(trip.unloaded_at);
  const detentionStatus = computeDetentionStatus({
    reportedAt: trip.reported_at,
    unloadedAt: trip.unloaded_at,
    freeHours: trip.detention_free_hours ?? 24,
  });

  return (
    <div className="space-y-4 pb-[calc(6rem+env(safe-area-inset-bottom))] print:pb-0">
      {/* High-Contrast Cab Summary Header */}
      <div className="rounded-2xl border border-stone-800 bg-[#24211f] p-4 shadow-lg print:hidden">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-full bg-[#e85d3f] px-2.5 py-0.5 font-mono text-xs font-extrabold text-white">
                {trip.lr_number}
              </span>
              <span className="rounded-full border border-stone-700 bg-stone-900 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#f4d06f]">
                {trip.pod_status.toUpperCase()}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-950/70 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                <ShieldCheck className="h-3 w-3" /> ZERO-RATE
              </span>
            </div>
            <div className="mt-2 text-base font-extrabold text-white">
              {trip.driver_name}
            </div>
            <div className="font-mono text-[11px] text-stone-400">
              {trip.vehicle_number} ({trip.vehicle_type}) • DL: {trip.driver_dl_no || 'On File'}
            </div>
          </div>

          <div className="flex rounded-xl border border-stone-700 bg-stone-900 p-0.5 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`rounded-lg px-2.5 py-1 transition ${
                lang === 'en' ? 'bg-[#f4d06f] text-[#24211f]' : 'text-stone-400'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => setLang('hi')}
              className={`rounded-lg px-2.5 py-1 transition ${
                lang === 'hi' ? 'bg-[#f4d06f] text-[#24211f]' : 'text-stone-400'
              }`}
            >
              Hinglish
            </button>
          </div>
        </div>

        {/* 5-Photo & Duty Readiness Bar */}
        <div className="mt-4">
          <div className="flex justify-between font-mono text-[11px] font-bold">
            <span className="text-stone-300">
              {lang === 'hi' ? 'TRIP PHOTO & POD PROGRESS' : 'PHOTO KYC & e-POD'}
            </span>
            <span className="text-[#f4d06f]">
              {completedCount} / {UPLOAD_STEPS.length} ({pct}%)
            </span>
          </div>
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-stone-800">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        {/* 3 Mobile Tabs */}
        <div className="mt-4 grid grid-cols-3 gap-1.5 rounded-xl bg-stone-900 p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => setActiveTab('duty')}
            className={`flex items-center justify-center gap-1 rounded-lg py-2 transition ${
              activeTab === 'duty'
                ? 'bg-[#e85d3f] text-white shadow'
                : 'text-stone-400 hover:text-white'
            }`}
          >
            <ClipboardCheck className="h-3.5 w-3.5" />
            <span>{lang === 'hi' ? 'Duty / Gate' : 'Duty Check-In'}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('photos')}
            className={`flex items-center justify-center gap-1 rounded-lg py-2 transition ${
              activeTab === 'photos'
                ? 'bg-[#e85d3f] text-white shadow'
                : 'text-stone-400 hover:text-white'
            }`}
          >
            <Camera className="h-3.5 w-3.5" />
            <span>
              {lang === 'hi' ? `Photos (${completedCount}/5)` : `5 Photos (${completedCount})`}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('docs')}
            className={`flex items-center justify-center gap-1 rounded-lg py-2 transition ${
              activeTab === 'docs'
                ? 'bg-[#e85d3f] text-white shadow'
                : 'text-stone-400 hover:text-white'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            <span>{lang === 'hi' ? 'LR Gate Pass' : 'LR Pass'}</span>
          </button>
        </div>
      </div>

      {/* Offline & Pending Sync Queue Banner */}
      {(!isOnline || queueUnavailable || queuedItems.length > 0) && (
        <div
          role="status"
          className="space-y-2 rounded-2xl border border-amber-400 bg-amber-950/90 p-3.5 text-xs text-amber-100 print:hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-bold">
              <CloudOff className="h-4 w-4 text-[#f4d06f]" />
              {!isOnline
                ? 'Offline Mode — check-ins & photos queue locally (GPS stays online-only)'
                : `Pending Sync: ${queuedItems.length}`}
            </span>
            {queuedItems.length > 0 && isOnline && (
              <button
                type="button"
                disabled={syncingQueue}
                onClick={() => void syncOfflineQueue()}
                className="inline-flex items-center gap-1 rounded-lg bg-[#e85d3f] px-2.5 py-1 text-[11px] font-bold text-white disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${syncingQueue ? 'animate-spin' : ''}`} />
                {syncingQueue ? 'Syncing...' : 'Sync Now'}
              </button>
            )}
          </div>
          {queueUnavailable && (
            <p className="text-[11px] text-amber-200">
              Browser offline storage is unavailable; keep a live connection before submitting updates.
            </p>
          )}
          {queuedItems.length > 0 && (
            <ul className="space-y-1.5">
              {queuedItems.map((item) => (
                <li
                  key={item.clientActionId}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                    item.status === 'CONFLICT'
                      ? 'border-red-400 bg-red-950/80 text-red-100'
                      : 'border-amber-700 bg-stone-900/70'
                  }`}
                >
                  <div className="min-w-0">
                    <span className="font-mono font-bold">
                      {item.actionType === 'upload_photo'
                        ? `PHOTO:${item.photoSlot?.toUpperCase()} (${item.photoSizeKb || 0} KB)`
                        : `CHECKIN:${item.checkinType?.toUpperCase()}`}
                    </span>
                    <span className="ml-2 text-amber-300">[{item.status}]</span>
                    {item.lastError && (
                      <div className="truncate text-[10px] text-red-200">{item.lastError}</div>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label="Discard queued item"
                    onClick={() => void discardQueuedItem(item.clientActionId)}
                    className="inline-flex shrink-0 items-center gap-1 rounded border border-stone-600 px-2 py-0.5 text-[10px] font-bold text-stone-200 hover:border-red-400 hover:text-red-200"
                  >
                    <Trash2 className="h-3 w-3" /> Discard
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* TAB 1: DUTY CHECK-INS, ROUTE & SEAL */}
      {activeTab === 'duty' && (
        <div className="space-y-3.5 print:hidden">
          {/* Route & Navigation Card */}
          <div className="rounded-2xl border border-stone-800 bg-[#24211f] p-4 space-y-3">
            <div className="flex items-start gap-2.5 text-sm">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <div>
                <div className="text-[10px] font-bold uppercase text-stone-400">
                  {lang === 'hi' ? 'Maal Uthane Ki Factory (Pickup)' : 'Pickup Factory'}
                </div>
                <div className="font-bold text-white">{trip.origin_hub}</div>
                <div className="text-xs text-stone-400">{trip.consignor_name}</div>
              </div>
            </div>

            <div className="flex items-start gap-2.5 text-sm">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#e85d3f]" />
              <div>
                <div className="text-[10px] font-bold uppercase text-stone-400">
                  {lang === 'hi' ? 'Delivery Point (Drop)' : 'Drop Consignee'}
                </div>
                <div className="font-bold text-white">{trip.destination_hub}</div>
                {trip.expected_delivery_at && (
                  <div className="mt-0.5 font-mono text-[11px] text-[#f4d06f]">
                    ETA: {new Date(trip.expected_delivery_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} (
                    {trip.eta_source === 'GPS_ESTIMATE' ? 'GPS Estimate' : 'Manual ETA'})
                  </div>
                )}
                {trip.consignee_name && (
                  <div className="text-xs text-stone-300">{trip.consignee_name}</div>
                )}
                {trip.consignee_address && (
                  <div className="text-[11px] text-stone-400">{trip.consignee_address}</div>
                )}
              </div>
            </div>

            <a
              href={mapsUrl}
              target="_blank"
              rel="noreferrer"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#f4d06f] py-3 text-sm font-extrabold text-[#24211f] hover:bg-amber-300"
            >
              <Navigation className="h-4 w-4" />
              {lang === 'hi' ? 'Google Maps Rasta Kholen' : 'Open Route in Google Maps'}
            </a>
          </div>

          {trip.pod_status === 'In Transit' && (
            <section className="rounded-2xl border border-stone-700 bg-stone-900 p-4">
              <div className="flex items-start gap-3">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <div className="flex-1">
                  <h2 className="text-sm font-bold text-white">Optional trip location sharing</h2>
                  <p className="mt-1 text-xs text-stone-400">
                    Shares an approximate location only for this active trip. Sharing stops when
                    you leave this page, revoke it, or consent expires after six hours.
                  </p>
                  <button
                    type="button"
                    disabled={locationBusy}
                    onClick={() => void (sharingLocation ? stopLocationSharing() : startLocationSharing())}
                    className="mt-3 rounded-lg bg-[#f4d06f] px-3 py-2 text-xs font-bold text-[#24211f] disabled:opacity-50"
                  >
                    {locationBusy
                      ? 'Updating…'
                      : sharingLocation
                        ? 'Stop sharing and delete current location'
                        : 'Opt in and start sharing'}
                  </button>
                  {sharingLocation && <p className="mt-2 text-xs text-emerald-300">Sharing is active.</p>}
                  {locationError && <p role="alert" className="mt-2 text-xs text-amber-300">{locationError}</p>}
                </div>
              </div>
            </section>
          )}

          {/* 3-Step Driver Check-In Actions */}
          {(trip.waypoints?.length || 0) > 0 && (
            <div className="rounded-2xl border border-stone-800 bg-[#24211f] p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#f4d06f]">
                  Multi-Stop Checkpoints ({trip.waypoints!.length})
                </h2>
              </div>
              <div className="space-y-2">
                {trip.waypoints!.map((wp) => (
                  <div
                    key={wp.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-700 bg-stone-900 p-3"
                  >
                    <div>
                      <div className="text-xs font-bold text-white">
                        #{wp.seq_order} {wp.stop_type}: {wp.location_name}
                      </div>
                      <div className="text-[11px] text-stone-400">
                        {wp.city || 'Route Stop'}
                        {wp.arrived_at ? ` • Arrived ${formatShortTime(wp.arrived_at)}` : ''}
                        {wp.departed_at ? ` • Departed ${formatShortTime(wp.departed_at)}` : ''}
                      </div>
                    </div>
                    <div className="flex gap-1.5">
                      {!wp.arrived_at && (
                        <button
                          type="button"
                          disabled={waypointBusy === wp.id || !isOnline}
                          onClick={() => void handleWaypointEvent(wp.id, 'arrive')}
                          className="rounded-lg bg-[#f4d06f] px-2.5 py-1.5 text-[11px] font-extrabold text-[#24211f] disabled:opacity-50"
                        >
                          Arrived
                        </button>
                      )}
                      {wp.arrived_at && !wp.departed_at && (
                        <button
                          type="button"
                          disabled={waypointBusy === wp.id || !isOnline}
                          onClick={() => void handleWaypointEvent(wp.id, 'depart')}
                          className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-extrabold text-white disabled:opacity-50"
                        >
                          Departed
                        </button>
                      )}
                      {wp.departed_at && (
                        <span className="rounded-lg bg-emerald-900/50 px-2 py-1 text-[10px] font-bold text-emerald-300">
                          Done ✓
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="rounded-2xl border border-stone-800 bg-[#24211f] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#f4d06f]">
                {lang === 'hi' ? 'Gate & Delivery Check-In' : 'Live Duty Check-Ins'}
              </h2>
              <span className="font-mono text-[10px] text-stone-400">
                KYC {trip.kyc_passed_count}/10
              </span>
            </div>

            {/* Step 1: Gate Arrival Check-in */}
            <div className="rounded-xl border border-stone-700 bg-stone-900 p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-white">
                    {lang === 'hi'
                      ? '1. Pickup Factory Gate Pahunch Gaye?'
                      : '1. Factory Gate Arrival (Detention Proof)'}
                  </div>
                  <div className="mt-0.5 text-[11px] text-stone-400">
                    {reportedLabel ? (
                      <span className="inline-flex items-center gap-1 text-emerald-400">
                        <Clock className="h-3 w-3" /> Checked in: {reportedLabel}
                      </span>
                    ) : lang === 'hi' ? (
                      'Gate par pahunche hi button dabayein (halting proof ke liye)'
                    ) : (
                      'Tap on arrival to log verified factory gate timestamp'
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={Boolean(reportedLabel) || checkinBusy === 'gate_in'}
                  onClick={() => handleDutyCheckin('gate_in')}
                  className={`shrink-0 rounded-xl px-3 py-2 text-xs font-extrabold transition ${
                    reportedLabel
                      ? 'bg-emerald-700/40 text-emerald-300'
                      : 'bg-[#e85d3f] text-white hover:bg-[#d14c30]'
                  }`}
                >
                  {checkinBusy === 'gate_in'
                    ? 'Saving...'
                    : reportedLabel
                      ? 'Checked In ✓'
                      : lang === 'hi'
                        ? 'Gate Pahuncha'
                        : 'Mark Gate-In'}
                </button>
              </div>
              {trip.reported_at && (
                <div
                  className={`mt-2 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-mono text-[10px] font-bold ${
                    detentionStatus.state === 'DETENTION_ACTIVE'
                      ? 'bg-rose-950 text-rose-200 border border-rose-700'
                      : detentionStatus.state === 'CLOSED'
                        ? 'bg-stone-800 text-stone-300'
                        : 'bg-sky-950 text-sky-200 border border-sky-800'
                  }`}
                >
                  <Clock className="h-3 w-3" />
                  {detentionStatus.state === 'DETENTION_ACTIVE'
                    ? lang === 'hi'
                      ? `Waiting: ${detentionStatus.elapsedHours}h (${detentionStatus.billableHours}h extra, ${detentionStatus.billableDays} din)`
                      : `Detention Active: ${detentionStatus.elapsedHours}h (${detentionStatus.billableHours}h beyond ${detentionStatus.freeHours}h free)`
                    : detentionStatus.state === 'CLOSED'
                      ? `Gate wait closed: ${detentionStatus.elapsedHours}h (${detentionStatus.freeHours}h free)`
                      : lang === 'hi'
                        ? `Free waiting: ${detentionStatus.remainingFreeHours}h baaki (${detentionStatus.freeHours}h free)`
                        : `Free waiting time: ${detentionStatus.remainingFreeHours}h left of ${detentionStatus.freeHours}h`}
                </div>
              )}
            </div>

            {/* Step 2: Bolt Seal Confirm / Update */}
            <form
              onSubmit={(e) => handleDutyCheckin('confirm_seal', e)}
              className="rounded-xl border border-stone-700 bg-stone-900 p-3 space-y-2"
            >
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-bold text-white">
                  <Lock className="h-3.5 w-3.5 text-[#f4d06f]" />
                  {lang === 'hi'
                    ? '2. Factory Bolt Seal Number Confirm Karein'
                    : '2. Confirm / Enter Bolt Seal Serial No'}
                </span>
                {trip.bolt_seal_number && (
                  <span className="font-mono text-[10px] font-bold text-emerald-400">
                    Saved: {trip.bolt_seal_number}
                  </span>
                )}
              </div>
              <div className="flex gap-2">
                <input
                  value={sealInput}
                  onChange={(e) => setSealInput(e.target.value.toUpperCase())}
                  placeholder="SEAL-88435"
                  className="flex-1 rounded-lg border border-stone-700 bg-[#141210] px-3 py-2 font-mono text-xs text-[#f4d06f] focus:border-[#f4d06f] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={checkinBusy === 'confirm_seal' || sealInput.trim().length < 4}
                  className="rounded-lg bg-[#f4d06f] px-3.5 py-2 text-xs font-extrabold text-[#24211f] hover:bg-amber-300 disabled:opacity-50"
                >
                  {checkinBusy === 'confirm_seal'
                    ? 'Saving...'
                    : lang === 'hi'
                      ? 'Seal Save'
                      : 'Save Seal'}
                </button>
              </div>
            </form>

            {/* Step 3: Delivery Arrival */}
            <div className="rounded-xl border border-stone-700 bg-stone-900 p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-white">
                    {lang === 'hi'
                      ? '3. Delivery Unloading Point Pahunch Gaye?'
                      : '3. Delivery Unloading Point Arrival'}
                  </div>
                  <div className="mt-0.5 text-[11px] text-stone-400">
                    {unloadedLabel ? (
                      <span className="inline-flex items-center gap-1 text-emerald-400">
                        <Clock className="h-3 w-3" /> Arrived / Unloaded: {unloadedLabel}
                      </span>
                    ) : lang === 'hi' ? (
                      'Party gate par pahunch kar click karein, phir Photo #5 lein'
                    ) : (
                      'Mark dock arrival before capturing signed POD photo'
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={Boolean(unloadedLabel) || checkinBusy === 'arrived_drop'}
                  onClick={() => handleDutyCheckin('arrived_drop')}
                  className={`shrink-0 rounded-xl px-3 py-2 text-xs font-extrabold transition ${
                    unloadedLabel
                      ? 'bg-emerald-700/40 text-emerald-300'
                      : 'bg-emerald-600 text-white hover:bg-emerald-500'
                  }`}
                >
                  {checkinBusy === 'arrived_drop'
                    ? 'Saving...'
                    : unloadedLabel
                      ? 'Arrived ✓'
                      : lang === 'hi'
                        ? 'Delivery Pahuncha'
                        : 'Mark Arrived'}
                </button>
              </div>
            </div>

            {/* Next Step CTA into Photos + Gate Delay Alert */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setActiveTab('photos')}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-[#e85d3f] py-2.5 text-xs font-extrabold text-white hover:bg-[#d14c30]"
              >
                <Camera className="h-4 w-4" />
                {lang === 'hi' ? 'Photo Upload Kholen' : `Capture Photos (${completedCount}/5)`}
              </button>
              <a
                href={detentionWhatsAppUrl}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-center gap-1.5 rounded-xl border border-stone-700 bg-stone-900 py-2.5 text-xs font-bold text-amber-300 hover:bg-stone-800"
              >
                <AlertTriangle className="h-4 w-4" />
                {lang === 'hi' ? 'Gate Delay / SOS' : 'Report Delay'}
              </a>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: 5-PHOTO GATE KYC & SIGNED POD */}
      {activeTab === 'photos' && (
        <div className="space-y-3 print:hidden">
          <details className="rounded-2xl border border-stone-700 bg-[#24211f] p-3.5 text-xs text-stone-200">
            <summary className="flex cursor-pointer items-center justify-between font-bold text-[#f4d06f]">
              <span className="inline-flex items-center gap-2">
                <Film className="h-4 w-4 text-[#e85d3f]" />
                {lang === 'hi'
                  ? '15 Second Guide: Dock aur Bolt Seal Photo Kaise Lein'
                  : 'Watch 15s Guide: How to Click Dock & Bolt Seal Photos'}
              </span>
              <span className="font-mono text-[10px] text-stone-400">EN / HI</span>
            </summary>
            <div className="mt-3">
              <FlowVideoPlayer
                asset={FLOW_MEDIA_ASSETS['driver-dock-guide']}
                preferredLang={lang}
                className="rounded-xl border border-stone-700"
              />
            </div>
          </details>

          {UPLOAD_STEPS.map((step) => {
            const uploadedUrl = trip[step.field];
            const isBusy = uploadingSlot === step.slot;
            const kb = compressedSizes[step.slot];
            const isPodStep = step.slot === 'pod';
            const otpRequired = isPodStep && Boolean(trip.pod_otp_required && !trip.pod_otp_verified_at);
            const otpLocked = otpRequired && Boolean(trip.pod_otp_locked);
            return (
              <div
                key={step.slot}
                className={`rounded-2xl border p-4 transition ${
                  uploadedUrl
                    ? 'border-emerald-600 bg-emerald-950/35'
                    : 'border-stone-700 bg-[#24211f]'
                }`}
              >
                {isPodStep && trip.pod_otp_verified_at && (
                  <div className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-emerald-900/70 px-2.5 py-1 font-mono text-[10px] font-bold text-emerald-200">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {lang === 'hi' ? 'Receiver OTP Verify Ho Gaya ✓' : 'Consignee OTP Verified'}
                  </div>
                )}
                {otpRequired && (
                  <div
                    className={`mb-3 rounded-xl border p-3 text-xs ${
                      otpLocked
                        ? 'border-rose-600 bg-rose-950/70 text-rose-100'
                        : 'border-amber-600 bg-stone-900 text-amber-100'
                    }`}
                  >
                    <div className="flex items-center justify-between font-bold">
                      <span>
                        {otpLocked
                          ? lang === 'hi'
                            ? 'Delivery OTP Locked (5/5 Galat)'
                            : 'Delivery OTP Locked (Max Attempts)'
                          : lang === 'hi'
                            ? 'Consignee 6-Digit Delivery OTP Daalein'
                            : 'Enter 6-Digit Consignee Delivery OTP'}
                      </span>
                      <span className="font-mono text-[10px] text-amber-300">
                        {trip.pod_otp_attempts || 0}/{MAX_POD_OTP_ATTEMPTS}
                      </span>
                    </div>
                    {otpLocked ? (
                      <p className="mt-1 text-[11px] text-rose-200">
                        {lang === 'hi'
                          ? 'Dispatch Admin ko call karke naya OTP reset karwayein.'
                          : 'Too many wrong attempts. Call Dispatch Admin to reset delivery OTP.'}
                      </p>
                    ) : (
                      <>
                        <p className="mt-1 text-[11px] text-stone-300">
                          {lang === 'hi'
                            ? 'Party / receiver se 6-digit OTP lein. Online rehna zaroori hai.'
                            : 'Ask the unloading receiver for the 6-digit OTP. Requires live internet.'}
                        </p>
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="\d{6}"
                          maxLength={6}
                          value={podOtpInput}
                          onChange={(e) =>
                            setPodOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                          }
                          placeholder="000000"
                          aria-label="Consignee 6-digit delivery OTP"
                          className="mt-2 w-full rounded-lg border border-stone-600 bg-[#141210] px-3 py-2 text-center font-mono text-base font-extrabold tracking-[0.4em] text-[#f4d06f] focus:border-[#f4d06f] focus:outline-none"
                        />
                      </>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  disabled={isBusy || otpLocked}
                  onClick={() =>
                    setCameraTarget({
                      kind: 'pod_slot',
                      slot: step.slot,
                      title: lang === 'hi' ? step.titleHi : step.titleEn,
                    })
                  }
                  className="block w-full cursor-pointer text-left active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-extrabold text-white">
                        {lang === 'hi' ? step.titleHi : step.titleEn}
                      </div>
                      <div className="mt-0.5 text-xs text-stone-400">
                        {lang === 'hi' ? step.subtitleHi : step.subtitleEn}
                      </div>
                    </div>
                    <div
                      className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl ${
                        uploadedUrl
                          ? 'bg-emerald-600 text-white'
                          : 'bg-[#e85d3f] text-white'
                      }`}
                    >
                      {uploadedUrl ? (
                        <CheckCircle2 className="h-7 w-7" />
                      ) : (
                        <Camera className="h-7 w-7" />
                      )}
                    </div>
                  </div>
                  <div className="mt-2 font-mono text-[11px] font-bold text-[#f4d06f]">
                    {isBusy
                      ? 'Compressing (<180 KB) & uploading...'
                      : uploadedUrl
                        ? `PHOTO SAVED${kb ? ` (${kb} KB)` : ''} — Tap to retake live`
                        : lang === 'hi'
                          ? 'LIVE CAMERA KHOLNE KE LIYE DABAYEIN'
                          : 'TAP TO CAPTURE LIVE PHOTO'}
                  </div>
                </button>

                {uploadedUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      setLightbox({
                        src: uploadedUrl,
                        label: lang === 'hi' ? step.titleHi : step.titleEn,
                      })
                    }
                    className="group relative mt-3 block w-full overflow-hidden rounded-xl border border-stone-700"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={uploadedUrl}
                      alt={step.titleEn}
                      className="h-36 w-full object-cover"
                    />
                    <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg bg-black/75 px-2 py-1 text-[10px] font-bold text-white">
                      <ZoomIn className="h-3 w-3 text-[#f4d06f]" /> Zoom
                    </span>
                  </button>
                )}
              </div>
            );
          })}

          {/* Road Expense Claim (Fuel / Toll / Other) */}
          {!['Digital POD', 'Hard Copy POD', 'Settled'].includes(trip.pod_status) && (
            <form
              onSubmit={handleSubmitExpense}
              className="rounded-2xl border border-stone-800 bg-[#24211f] p-4 shadow-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#f4d06f]">
                    {lang === 'hi' ? 'Raaste ka Kharch' : 'Road Expense Claim'}
                  </div>
                  <h3 className="text-sm font-extrabold text-white">
                    {lang === 'hi'
                      ? 'Diesel / Toll / Unloading Parchi'
                      : 'Fuel / Toll / Loading Receipt'}
                  </h3>
                </div>
                <span className="rounded-md bg-stone-800 px-2 py-0.5 text-[10px] font-bold text-stone-300">
                  Admin Approval
                </span>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2">
                <select
                  aria-label="Expense category"
                  value={expenseCategory}
                  onChange={(e) =>
                    setExpenseCategory(e.target.value as 'FUEL' | 'TOLL' | 'OTHER')
                  }
                  className="rounded-xl border border-stone-700 bg-[#181614] px-3 py-2 text-xs font-bold text-white"
                >
                  <option value="FUEL">FUEL (Diesel)</option>
                  <option value="TOLL">TOLL (FASTag/Slip)</option>
                  <option value="OTHER">OTHER (Loading/Misc)</option>
                </select>
                <input
                  type="number"
                  min={1}
                  max={250000}
                  step="1"
                  placeholder="Amount (INR)"
                  value={expenseAmount}
                  onChange={(e) => setExpenseAmount(e.target.value)}
                  className="rounded-xl border border-stone-700 bg-[#181614] px-3 py-2 font-mono text-xs text-white placeholder:text-stone-500"
                />
              </div>

              <input
                type="text"
                maxLength={300}
                placeholder={
                  lang === 'hi'
                    ? 'Details likhein (e.g. KMP Toll / 50L Diesel)'
                    : 'Note (e.g. KMP Toll plaza / 50L Diesel)'
                }
                value={expenseDescription}
                onChange={(e) => setExpenseDescription(e.target.value)}
                className="mt-2 w-full rounded-xl border border-stone-700 bg-[#181614] px-3 py-2 text-xs text-white placeholder:text-stone-500"
              />

              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setCameraTarget({
                      kind: 'expense_receipt',
                      title: 'Capture Live Receipt Photo',
                    })
                  }
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-stone-700 bg-[#181614] px-3 py-2 text-[11px] font-bold text-stone-300 hover:border-[#f4d06f]"
                >
                  <Camera className="h-3.5 w-3.5 text-[#f4d06f]" />
                  <span>
                    {expenseReceipt
                      ? `Live Receipt Ready (${Math.round(expenseReceipt.size / 1024)} KB)`
                      : 'Capture Live Receipt (optional)'}
                  </span>
                </button>
                <button
                  type="submit"
                  disabled={expenseBusy || !isOnline}
                  className="rounded-xl bg-[#e85d3f] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#d14d31] disabled:opacity-50"
                >
                  {expenseBusy ? 'Submitting...' : 'Submit Claim'}
                </button>
              </div>

              {submittedExpenses.length > 0 && (
                <div className="mt-3 space-y-1.5 border-t border-stone-800 pt-2.5">
                  {submittedExpenses.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between rounded-lg bg-[#181614] px-2.5 py-1.5 text-[11px]"
                    >
                      <span className="font-semibold text-stone-200">
                        {item.category} • ₹{item.amount} ({item.description})
                      </span>
                      <span className="rounded bg-amber-900/50 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                        {item.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </form>
          )}
        </div>
      )}

      {/* TAB 3: DIGITAL LR GATE PASS & CHECKPOST GLOVEBOX (ZERO-RATE) */}
      {activeTab === 'docs' && (
        <div className="space-y-3.5">
          <div className="rounded-2xl border border-stone-700 bg-white p-5 text-[#24211f] shadow-lg print:border print:shadow-none">
            <div className="flex items-start justify-between gap-2 border-b border-stone-200 pb-3">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase text-[#e85d3f]">
                  <Truck className="h-4 w-4" />
                  {trip.firm_trade_name || 'NCR FreightOS Carrier'}
                </div>
                <h2 className="mt-0.5 text-base font-extrabold">
                  Driver Copy — Digital LR &amp; Gate Pass
                </h2>
                {trip.firm_gstin && (
                  <div className="font-mono text-[10px] text-stone-500">
                    GTA GSTIN: {trip.firm_gstin}
                  </div>
                )}
              </div>
              <span className="rounded-lg bg-[#24211f] px-2.5 py-1 font-mono text-xs font-bold text-[#f4d06f]">
                {trip.lr_number}
              </span>
            </div>

            <div className="mt-3 rounded-lg bg-amber-50 px-3 py-2 font-mono text-[10px] font-bold text-amber-900">
              ZERO-RATE DRIVER COPY — Freight, Margin &amp; Billing Rates Excluded
            </div>

            <div className="mt-3.5 grid grid-cols-2 gap-3 text-xs">
              <div>
                <div className="text-[10px] font-bold uppercase text-stone-400">Trip Date</div>
                <div className="font-mono font-bold">{trip.trip_date}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-stone-400">Vehicle / Type</div>
                <div className="font-mono font-bold">
                  {trip.vehicle_number} ({trip.vehicle_type})
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-stone-400">
                  Consignor (Pickup)
                </div>
                <div className="font-bold">{trip.consignor_name}</div>
                <div className="text-[11px] text-stone-600">{trip.origin_hub}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-stone-400">
                  Consignee (Drop)
                </div>
                <div className="font-bold">{trip.consignee_name || 'Factory Receiver'}</div>
                <div className="text-[11px] text-stone-600">{trip.destination_hub}</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-stone-400">Driver &amp; DL</div>
                <div className="font-bold">{trip.driver_name}</div>
                <div className="font-mono text-[11px] text-stone-600">
                  {trip.driver_dl_no || 'DL Verified'}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-stone-400">
                  Bolt Seal Serial
                </div>
                <div className="font-mono font-extrabold text-[#e85d3f]">
                  {trip.bolt_seal_number || 'Pending Seal'}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-stone-400">
                  Cargo &amp; Load
                </div>
                <div className="font-semibold">
                  {trip.goods_description || 'Industrial Boxed Goods'}
                </div>
                <div className="font-mono text-[11px] text-stone-600">
                  {trip.no_of_pkgs || 0} Pkgs • {trip.charged_weight_kg || 0} Kg
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-stone-400">
                  E-Way Bill &amp; Inv Ref
                </div>
                <div className="font-mono text-[11px] font-bold">
                  EWB: {trip.eway_bill_no || 'Pending'}
                </div>
                <div className="font-mono text-[11px] text-stone-600">
                  Inv: {trip.party_invoice_no || 'On File'}
                </div>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 pt-3">
              <div className="flex items-center gap-1.5 text-xs font-bold">
                <ShieldCheck
                  className={`h-4 w-4 ${
                    trip.kyc_complete ? 'text-emerald-600' : 'text-amber-600'
                  }`}
                />
                <span>
                  10-Point Gate KYC: {trip.kyc_passed_count}/10{' '}
                  {trip.kyc_complete ? '(Cleared)' : '(In Progress)'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#24211f] px-3.5 py-2 text-xs font-extrabold text-[#f4d06f] hover:bg-stone-800 print:hidden"
              >
                <Printer className="h-3.5 w-3.5" />
                {lang === 'hi' ? 'Print / PDF Save' : 'Print Gate Pass'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sticky Bottom Driver Call / WhatsApp / SOS Bar */}
      <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-stone-800 bg-[#181614] px-3 py-2.5 print:hidden">
        <div className="mx-auto grid max-w-lg grid-cols-3 gap-2">
          <a
            href={trip.owner_phone ? `tel:${trip.owner_phone}` : '#'}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-stone-700 bg-[#24211f] py-2.5 text-xs font-extrabold text-[#f4d06f]"
          >
            <Phone className="h-3.5 w-3.5" />
            {lang === 'hi' ? 'Maalik Call' : 'Call Owner'}
          </a>
          <a
            href={detentionWhatsAppUrl}
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-extrabold text-white"
          >
            <MessageSquare className="h-3.5 w-3.5" />
            WhatsApp
          </a>
          <a
            href={`tel:${dispatchPhone}`}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-[#e85d3f] py-2.5 text-xs font-extrabold text-white"
          >
            <Phone className="h-3.5 w-3.5" /> SOS Dispatch
          </a>
        </div>
      </div>

      <PhotoLightbox
        src={lightbox?.src || null}
        label={lightbox?.label || ''}
        onClose={() => setLightbox(null)}
      />

      {cameraTarget && (
        <LiveCameraModal
          open
          title={cameraTarget.title}
          lrNumber={trip.lr_number}
          onClose={() => setCameraTarget(null)}
          onCapture={(file) => {
            const target = cameraTarget;
            setCameraTarget(null);
            if (target.kind === 'pod_slot') {
              void handleFileSelect(target.slot, file);
            } else {
              void compressDriverPhoto(file)
                .then((compressed) => setExpenseReceipt(compressed))
                .catch(() => setExpenseReceipt(file));
            }
          }}
        />
      )}
    </div>
  );
}

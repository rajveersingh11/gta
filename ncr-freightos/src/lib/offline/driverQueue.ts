'use client';

import type { PodStatus } from '@/types/freight';

export type OfflineQueueActionType = 'driver_checkin' | 'upload_photo';
export type OfflineQueueItemStatus = 'PENDING' | 'FAILED' | 'CONFLICT';

export interface OfflineDriverQueueItem {
  clientActionId: string;
  tripId: string;
  actionType: OfflineQueueActionType;
  driverToken?: string;
  expectedPodStatus: PodStatus;
  createdAt: number;
  expiresAt: number;
  attempts: number;
  status: OfflineQueueItemStatus;
  lastError?: string;
  checkinType?: 'gate_in' | 'confirm_seal' | 'arrived_drop';
  boltSealNumber?: string;
  photoSlot?: 'empty' | 'loading_50' | 'loading_100' | 'seal' | 'pod';
  photoBytes?: ArrayBuffer;
  photoMimeType?: string;
  photoFileName?: string;
  photoSizeKb?: number;
}

const DB_NAME = 'ncr_freightos_offline';
const DB_VERSION = 1;
const STORE_NAME = 'driver_actions';
const MAX_ITEMS = 20;
const TTL_MS = 24 * 60 * 60 * 1000;
const MAX_PHOTO_BYTES = 220 * 1024;

function isIndexedDbSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isIndexedDbSupported()) {
      reject(new Error('Offline storage (IndexedDB) is unavailable on this browser.'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'clientActionId' });
        store.createIndex('tripId', 'tripId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open offline queue.'));
  });
}

function generateId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `act-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

export async function listQueuedDriverActions(
  tripId?: string
): Promise<{ items: OfflineDriverQueueItem[]; unavailable?: boolean }> {
  if (!isIndexedDbSupported()) {
    return { items: [], unavailable: true };
  }
  try {
    const db = await openDb();
    const now = Date.now();
    const items = await new Promise<OfflineDriverQueueItem[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const all = (req.result || []) as OfflineDriverQueueItem[];
        const valid: OfflineDriverQueueItem[] = [];
        for (const item of all) {
          if (item.expiresAt <= now) {
            store.delete(item.clientActionId);
          } else {
            valid.push(item);
          }
        }
        resolve(valid);
      };
      req.onerror = () => reject(req.error || new Error('Failed to read offline queue.'));
    });
    db.close();
    const filtered = tripId ? items.filter((i) => i.tripId === tripId) : items;
    filtered.sort((a, b) => a.createdAt - b.createdAt);
    return { items: filtered };
  } catch {
    return { items: [], unavailable: true };
  }
}

export async function enqueueDriverAction(input: {
  tripId: string;
  actionType: OfflineQueueActionType;
  driverToken?: string;
  expectedPodStatus: PodStatus;
  checkinType?: 'gate_in' | 'confirm_seal' | 'arrived_drop';
  boltSealNumber?: string;
  photoSlot?: 'empty' | 'loading_50' | 'loading_100' | 'seal' | 'pod';
  photoFile?: File;
}): Promise<OfflineDriverQueueItem> {
  if (input.actionType === 'upload_photo') {
    if (!input.photoFile) {
      throw new Error('Missing photo file for offline queue.');
    }
    if (input.photoFile.size > MAX_PHOTO_BYTES) {
      throw new Error('Compressed photo exceeds 220 KB offline queue cap.');
    }
  }

  const db = await openDb();
  const existing = await listQueuedDriverActions();
  if (existing.items.length >= MAX_ITEMS) {
    db.close();
    throw new Error('Offline queue is full (max 20 pending items). Sync or discard items first.');
  }

  const now = Date.now();
  const photoBytes = input.photoFile ? await input.photoFile.arrayBuffer() : undefined;
  const item: OfflineDriverQueueItem = {
    clientActionId: generateId(),
    tripId: input.tripId,
    actionType: input.actionType,
    driverToken: input.driverToken,
    expectedPodStatus: input.expectedPodStatus,
    createdAt: now,
    expiresAt: now + TTL_MS,
    attempts: 0,
    status: 'PENDING',
    checkinType: input.checkinType,
    boltSealNumber: input.boltSealNumber,
    photoSlot: input.photoSlot,
    photoBytes,
    photoMimeType: input.photoFile?.type || undefined,
    photoFileName: input.photoFile?.name || undefined,
    photoSizeKb: input.photoFile ? Math.round(input.photoFile.size / 1024) : undefined,
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to queue offline action.'));
  });
  db.close();
  return item;
}

export async function updateQueuedDriverAction(
  item: OfflineDriverQueueItem
): Promise<void> {
  if (!isIndexedDbSupported()) return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to update offline item.'));
  });
  db.close();
}

export async function removeQueuedDriverAction(clientActionId: string): Promise<void> {
  if (!isIndexedDbSupported()) return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(clientActionId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to delete offline item.'));
  });
  db.close();
}

export function isNetworkOfflineError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (error instanceof TypeError) return true;
  return false;
}

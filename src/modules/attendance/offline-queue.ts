"use client";

import type { CheckpointSource, CheckpointType } from "@/core/db/types";
import { recordPunchCheckpointAction } from "./actions";

export interface OfflineAttendanceCheckpoint {
  clientSyncId: string;
  checkpointType: CheckpointType;
  source: Exclude<CheckpointSource, "native_bg">;
  capturedAt: string;
  lat: number;
  lng: number;
  accuracyM: number | null;
  label?: string | null;
  serviceVisitId?: string;
  calendarEventId?: string;
  hasSelfie: boolean;
  queuedAt: string;
  lastError?: string | null;
}

export interface OfflineReplaySummary {
  syncedCount: number;
  blockedCount: number;
  failedCount: number;
  pausedOffline: boolean;
  lastBlockReason: string | null;
}

const QUEUE_STORAGE_KEY = "vexrds_offline_attendance_queue_v1";
const IDB_NAME = "vexrds_offline_attendance_media_v1";
const IDB_STORE = "queued_selfies";

interface StoredSelfieRecord {
  id: string;
  blob: Blob;
  queuedAt: string;
}

function openSelfieDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("indexedDB" in window)) {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = window.indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
  });
}

async function saveQueuedSelfieBlob(
  clientSyncId: string,
  blob: Blob
): Promise<boolean> {
  try {
    const db = await openSelfieDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      const record: StoredSelfieRecord = {
        id: clientSyncId,
        blob,
        queuedAt: new Date().toISOString(),
      };
      tx.objectStore(IDB_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error("Failed to store selfie offline"));
    });
    db.close();
    return true;
  } catch {
    return false;
  }
}

export async function getQueuedSelfieBlob(
  clientSyncId: string
): Promise<Blob | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) return null;
  try {
    const db = await openSelfieDb();
    const record = await new Promise<StoredSelfieRecord | undefined>(
      (resolve, reject) => {
        const tx = db.transaction(IDB_STORE, "readonly");
        const req = tx.objectStore(IDB_STORE).get(clientSyncId);
        req.onsuccess = () =>
          resolve(req.result as StoredSelfieRecord | undefined);
        req.onerror = () =>
          reject(req.error ?? new Error("Failed to read offline selfie"));
      }
    );
    db.close();
    return record?.blob ?? null;
  } catch {
    return null;
  }
}

async function removeQueuedSelfieBlob(clientSyncId: string): Promise<void> {
  if (typeof window === "undefined" || !("indexedDB" in window)) return;
  try {
    const db = await openSelfieDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).delete(clientSyncId);
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error("Failed to remove offline selfie"));
    });
    db.close();
  } catch {
    // ignore cleanup failures
  }
}

function writeQueue(items: OfflineAttendanceCheckpoint[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

export function listOfflineAttendancePunches(): OfflineAttendanceCheckpoint[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as OfflineAttendanceCheckpoint[]).sort((a, b) =>
      a.capturedAt.localeCompare(b.capturedAt)
    );
  } catch {
    return [];
  }
}

export async function enqueueOfflineAttendancePunch(
  item: Omit<OfflineAttendanceCheckpoint, "hasSelfie" | "queuedAt" | "lastError">,
  selfieBlob?: Blob | null
): Promise<OfflineAttendanceCheckpoint> {
  let hasSelfie = false;
  if (selfieBlob && selfieBlob.size > 0) {
    hasSelfie = await saveQueuedSelfieBlob(item.clientSyncId, selfieBlob);
  }

  const record: OfflineAttendanceCheckpoint = {
    ...item,
    hasSelfie,
    queuedAt: new Date().toISOString(),
    lastError: null,
  };

  const current = listOfflineAttendancePunches().filter(
    (entry) => entry.clientSyncId !== item.clientSyncId
  );
  current.push(record);
  writeQueue(current);
  return record;
}

export async function removeOfflineAttendancePunch(
  clientSyncId: string
): Promise<void> {
  const remaining = listOfflineAttendancePunches().filter(
    (entry) => entry.clientSyncId !== clientSyncId
  );
  writeQueue(remaining);
  await removeQueuedSelfieBlob(clientSyncId);
}

export function markOfflineAttendancePunchError(
  clientSyncId: string,
  errorMessage: string
): void {
  const updated = listOfflineAttendancePunches().map((entry) =>
    entry.clientSyncId === clientSyncId
      ? { ...entry, lastError: errorMessage }
      : entry
  );
  writeQueue(updated);
}

/**
 * Replays queued attendance punches chronologically.
 * Stops cleanly if network drops mid-flight, removes synced/blocked items,
 * and annotates permanent validation failures for manual regularization.
 */
export async function replayOfflineAttendanceQueue(): Promise<OfflineReplaySummary> {
  if (typeof window === "undefined" || !navigator.onLine) {
    return {
      syncedCount: 0,
      blockedCount: 0,
      failedCount: 0,
      pausedOffline: true,
      lastBlockReason: null,
    };
  }

  const queue = listOfflineAttendancePunches();
  let syncedCount = 0;
  let blockedCount = 0;
  let failedCount = 0;
  let pausedOffline = false;
  let lastBlockReason: string | null = null;

  for (const item of queue) {
    if (!navigator.onLine) {
      pausedOffline = true;
      break;
    }

    let selfieFormData: FormData | undefined;
    if (item.hasSelfie) {
      const blob = await getQueuedSelfieBlob(item.clientSyncId);
      if (blob && blob.size > 0) {
        selfieFormData = new FormData();
        selfieFormData.append("file", blob, "attendance-selfie.jpg");
      }
    }

    try {
      const res = await recordPunchCheckpointAction(
        {
          checkpointType: item.checkpointType,
          source: item.source,
          capturedAt: item.capturedAt,
          lat: item.lat,
          lng: item.lng,
          accuracyM: item.accuracyM,
          label: item.label ?? null,
          serviceVisitId: item.serviceVisitId,
          calendarEventId: item.calendarEventId,
          clientSyncId: item.clientSyncId,
        },
        selfieFormData
      );

      if (res.ok) {
        await removeOfflineAttendancePunch(item.clientSyncId);
        if (res.data.blocked) {
          blockedCount += 1;
          if (res.data.blockReason) {
            lastBlockReason = res.data.blockReason;
          }
        } else {
          syncedCount += 1;
        }
      } else {
        failedCount += 1;
        markOfflineAttendancePunchError(item.clientSyncId, res.error);
      }
    } catch {
      pausedOffline = true;
      break;
    }
  }

  return {
    syncedCount,
    blockedCount,
    failedCount,
    pausedOffline,
    lastBlockReason,
  };
}

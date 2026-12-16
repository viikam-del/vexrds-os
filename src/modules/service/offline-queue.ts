"use client";

export interface OfflineVisitDraft {
  clientSyncId: string;
  visitId: string;
  visitStatus:
    | "scheduled"
    | "accepted"
    | "en_route"
    | "arrived"
    | "in_progress"
    | "waiting_parts"
    | "escalated"
    | "completed"
    | "cancelled";
  diagnosis: string;
  workPerformed: string;
  technicalFindings: string;
  engineerNotes: string;
  customerFeedback: string;
  customerConfirmed: boolean;
  customerAcknowledgedBy: string;
  customerSignatureDataUrl?: string;
  savedAt: string;
}

export interface OfflineQueuedPhoto {
  id: string;
  entityType: "service_visit";
  entityId: string;
  customerId?: string;
  fileName: string;
  mimeType: string;
  blob: Blob;
  queuedAt: string;
}

export interface OfflineQueuedPart {
  clientSyncId: string;
  visitId: string;
  productId: string | null;
  partName: string;
  partNumber: string;
  quantity: number;
  queuedAt: string;
}

const STORAGE_KEY = "company_os_offline_visit_queue_v1";
const PARTS_STORAGE_KEY = "company_os_offline_parts_queue_v1";
const IDB_NAME = "company_os_offline_media_v1";
const IDB_STORE = "queued_photos";

export function readOfflinePartsQueue(): OfflineQueuedPart[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(PARTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function enqueueOfflinePart(part: OfflineQueuedPart): void {
  if (typeof window === "undefined") return;
  const current = readOfflinePartsQueue().filter(
    (p) => p.clientSyncId !== part.clientSyncId
  );
  current.push(part);
  window.localStorage.setItem(PARTS_STORAGE_KEY, JSON.stringify(current));
}

export function removeOfflinePart(clientSyncId: string): void {
  if (typeof window === "undefined") return;
  const remaining = readOfflinePartsQueue().filter(
    (p) => p.clientSyncId !== clientSyncId
  );
  window.localStorage.setItem(PARTS_STORAGE_KEY, JSON.stringify(remaining));
}

export function readOfflineVisitQueue(): OfflineVisitDraft[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineVisitDraft(draft: OfflineVisitDraft): void {
  if (typeof window === "undefined") return;
  const current = readOfflineVisitQueue().filter(
    (d) => d.visitId !== draft.visitId
  );
  current.push(draft);
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
}

export function removeOfflineVisitDraft(visitId: string): void {
  if (typeof window === "undefined") return;
  const remaining = readOfflineVisitQueue().filter((d) => d.visitId !== visitId);
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(remaining));
}

function openPhotoDb(): Promise<IDBDatabase> {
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

export async function enqueueOfflinePhoto(photo: OfflineQueuedPhoto): Promise<void> {
  const db = await openPhotoDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readwrite");
    tx.objectStore(IDB_STORE).put(photo);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Photo queue write failed"));
  });
  db.close();
}

export async function listOfflinePhotos(): Promise<OfflineQueuedPhoto[]> {
  if (typeof window === "undefined" || !("indexedDB" in window)) return [];
  try {
    const db = await openPhotoDb();
    const items = await new Promise<OfflineQueuedPhoto[]>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).getAll();
      req.onsuccess = () =>
        resolve(Array.isArray(req.result) ? (req.result as OfflineQueuedPhoto[]) : []);
      req.onerror = () => reject(req.error ?? new Error("Photo queue read failed"));
    });
    db.close();
    return items;
  } catch {
    return [];
  }
}

export async function removeOfflinePhoto(id: string): Promise<void> {
  if (typeof window === "undefined" || !("indexedDB" in window)) return;
  try {
    const db = await openPhotoDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Photo queue delete failed"));
    });
    db.close();
  } catch {
    // ignore cleanup failures
  }
}

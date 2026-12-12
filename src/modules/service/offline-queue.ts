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
  savedAt: string;
}

const STORAGE_KEY = "company_os_offline_visit_queue_v1";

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

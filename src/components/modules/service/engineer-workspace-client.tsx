"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  BookOpen,
  Bot,
  Camera,
  CheckCircle2,
  Clock,
  Copy,
  Eraser,
  FileDown,
  MapPin,
  MessageCircle,
  Navigation,
  Phone,
  Play,
  Plus,
  Printer,
  RefreshCw,
  Share2,
  WifiOff,
} from "lucide-react";
import {
  pinCustomerLocationCoordsAction,
  recordPunchCheckpointAction,
} from "@/modules/attendance/actions";
import type { CalendarEventView } from "@/modules/calendar/service";
import type { ProductListItem } from "@/modules/catalog/service";
import type {
  ServiceTicketView,
  ServiceVisitView,
} from "@/modules/service/service";
import {
  enqueueOfflinePart,
  enqueueOfflinePhoto,
  enqueueOfflineVisitDraft,
  listOfflinePhotos,
  readOfflinePartsQueue,
  readOfflineVisitQueue,
  removeOfflinePart,
  removeOfflinePhoto,
  removeOfflineVisitDraft,
} from "@/modules/service/offline-queue";
import {
  addVisitPartAction,
  createCustomerShareLinkAction,
  updateVisitFieldAction,
} from "@/modules/service/actions";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { formatDateTime, formatTime } from "@/lib/utils";

interface AttendanceStatusSummary {
  status: "checked_in" | "checked_out" | "not_checked_in";
  checkInAt: string | null;
  checkOutAt: string | null;
  canPunch: boolean;
}

interface Props {
  visits: ServiceVisitView[];
  tickets: ServiceTicketView[];
  events: CalendarEventView[];
  catalogParts: ProductListItem[];
  compatMap: Record<string, string[]>;
  initialVisitId?: string;
  attendanceStatus?: AttendanceStatusSummary | null;
  companyTimezone?: string;
  locationCoordsMap?: Record<
    string,
    { lat: number | null; lng: number | null }
  >;
  canPinSite?: boolean;
}

const VISIT_SYNC_CHECKPOINT_TYPES: Partial<
  Record<
    ServiceVisitView["visit_status"],
    "travel_start" | "stop_arrive" | "stop_leave"
  >
> = {
  en_route: "travel_start",
  arrived: "stop_arrive",
  completed: "stop_leave",
};

function roundCoord(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function captureVisitSyncCheckpoint(params: {
  visitId: string;
  nextStatus: ServiceVisitView["visit_status"];
  label?: string;
}): void {
  const checkpointType = VISIT_SYNC_CHECKPOINT_TYPES[params.nextStatus];
  if (!checkpointType) return;
  if (
    typeof window === "undefined" ||
    !window.isSecureContext ||
    !navigator.geolocation ||
    !navigator.onLine
  ) {
    return;
  }

  try {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
        const accuracyM = Number.isFinite(pos.coords.accuracy)
          ? pos.coords.accuracy
          : null;
        void recordPunchCheckpointAction({
          checkpointType,
          source: "visit_sync",
          capturedAt: new Date(pos.timestamp || Date.now()).toISOString(),
          lat,
          lng,
          accuracyM,
          serviceVisitId: params.visitId,
          label: params.label ?? null,
          clientSyncId: crypto.randomUUID(),
        }).catch(() => {
          // Best-effort checkpoint sync: never block service visit updates.
        });
      },
      () => {
        // Swallow geolocation failures/denials so service updates succeed.
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  } catch {
    // Swallow unexpected geolocation errors.
  }
}

async function uploadVisitPhotoOnline(params: {
  visitId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  body: Blob;
}) {
  const signRes = await fetch("/api/attachments", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mode: "sign",
      entityType: "service_visit",
      entityId: params.visitId,
      fileName: params.fileName,
      mimeType: params.mimeType,
      sizeBytes: params.sizeBytes,
    }),
  });
  const signData = await signRes.json();
  if (!signRes.ok) throw new Error(signData.error || "Sign failed");

  const putRes = await fetch(signData.signedUrl, {
    method: "PUT",
    headers: { "Content-Type": params.mimeType },
    body: params.body,
  });
  if (!putRes.ok) throw new Error("Storage PUT failed");

  const regRes = await fetch("/api/attachments", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mode: "register",
      entityType: "service_visit",
      entityId: params.visitId,
      bucketName: signData.bucketName,
      storagePath: signData.storagePath,
      fileName: params.fileName,
      mimeType: params.mimeType,
      sizeBytes: params.sizeBytes,
    }),
  });
  if (!regRes.ok) throw new Error("Attachment register failed");
}

export function EngineerWorkspaceClient({
  visits,
  tickets,
  events,
  catalogParts,
  compatMap,
  initialVisitId = "",
  attendanceStatus = null,
  companyTimezone = "Asia/Kolkata",
  locationCoordsMap = {},
  canPinSite = false,
}: Props) {
  const router = useRouter();
  const { toast } = useToast();
  const [pinnedLocationIds, setPinnedLocationIds] = React.useState<
    Record<string, true>
  >({});
  const [selectedVisitId, setSelectedVisitId] = React.useState(
    () =>
      initialVisitId ||
      visits.find((v) => v.visit_status !== "completed")?.id ||
      visits[0]?.id ||
      ""
  );
  const [offlineCount, setOfflineCount] = React.useState(0);
  const [syncingOffline, setSyncingOffline] = React.useState(false);

  const refreshOfflineCount = React.useCallback(async () => {
    const drafts = readOfflineVisitQueue().length;
    const parts = readOfflinePartsQueue().length;
    const photos = (await listOfflinePhotos()).length;
    setOfflineCount(drafts + parts + photos);
  }, []);

  const syncOfflineQueue = React.useCallback(async () => {
    const queue = readOfflineVisitQueue();
    const partsQueue = readOfflinePartsQueue();
    const photoQueue = await listOfflinePhotos();
    setOfflineCount(queue.length + partsQueue.length + photoQueue.length);
    if (
      (queue.length === 0 && partsQueue.length === 0 && photoQueue.length === 0) ||
      !navigator.onLine
    ) {
      return;
    }

    setSyncingOffline(true);
    let syncedCount = 0;
    for (const draft of queue) {
      const res = await updateVisitFieldAction({
        visitId: draft.visitId,
        visitStatus: draft.visitStatus,
        diagnosis: draft.diagnosis,
        workPerformed: draft.workPerformed,
        technicalFindings: draft.technicalFindings,
        engineerNotes: draft.engineerNotes,
        customerFeedback: draft.customerFeedback,
        customerConfirmed: draft.customerConfirmed,
        customerAcknowledgedBy: draft.customerAcknowledgedBy,
        customerSignatureDataUrl: draft.customerSignatureDataUrl,
        clientSyncId: draft.clientSyncId,
      });
      if (res.ok) {
        removeOfflineVisitDraft(draft.visitId);
        syncedCount += 1;
      }
    }

    for (const part of partsQueue) {
      const res = await addVisitPartAction({
        visitId: part.visitId,
        productId: part.productId,
        partName: part.partName,
        partNumber: part.partNumber,
        quantity: part.quantity,
        clientSyncId: part.clientSyncId,
      });
      if (res.ok) {
        removeOfflinePart(part.clientSyncId);
        syncedCount += 1;
      }
    }

    for (const photo of photoQueue) {
      try {
        await uploadVisitPhotoOnline({
          visitId: photo.entityId,
          fileName: photo.fileName,
          mimeType: photo.mimeType,
          sizeBytes: photo.blob.size,
          body: photo.blob,
        });
        await removeOfflinePhoto(photo.id);
        syncedCount += 1;
      } catch {
        // retain photo in IndexedDB for next sync attempt
      }
    }

    setSyncingOffline(false);
    await refreshOfflineCount();
    if (syncedCount > 0) {
      toast({
        tone: "success",
        title: `Synced ${syncedCount} offline item(s)`,
      });
    }
    router.refresh();
  }, [refreshOfflineCount, router, toast]);

  React.useEffect(() => {
    const initTimer = window.setTimeout(() => {
      void refreshOfflineCount();
    }, 0);
    const onOnline = () => {
      void syncOfflineQueue();
    };
    window.addEventListener("online", onOnline);
    return () => {
      window.clearTimeout(initTimer);
      window.removeEventListener("online", onOnline);
    };
  }, [refreshOfflineCount, syncOfflineQueue]);

  const [showCompleted, setShowCompleted] = React.useState(false);
  const [visitDirty, setVisitDirty] = React.useState(false);

  const activeVisits = [...visits]
    .filter(
      (v) => v.visit_status !== "completed" && v.visit_status !== "cancelled"
    )
    .sort(
      (a, b) =>
        new Date(a.scheduled_start_at).getTime() -
        new Date(b.scheduled_start_at).getTime()
    );
  const completedVisits = visits.filter(
    (v) => v.visit_status === "completed" || v.visit_status === "cancelled"
  );
  const pendingReports = visits.filter(
    (v) => v.visit_status === "completed" && v.reports.length === 0
  );
  const escalatedTickets = tickets.filter((t) => t.status_code === "escalated");
  const revisits = tickets.filter((t) => {
    const count = visits.filter((v) => v.ticket_id === t.id).length;
    return count > 1 && t.status_code !== "resolved" && t.status_code !== "closed";
  });

  const selectedVisit =
    visits.find((v) => v.id === selectedVisitId) ?? activeVisits[0] ?? visits[0] ?? null;

  function handleSelectVisit(nextId: string) {
    if (nextId === selectedVisit?.id) return;
    if (
      visitDirty &&
      typeof window !== "undefined" &&
      !window.confirm("You have unsaved field notes on this visit. Switch visits anyway?")
    ) {
      return;
    }
    setVisitDirty(false);
    setSelectedVisitId(nextId);
  }

  function renderVisitSelectorButton(v: ServiceVisitView) {
    const selected = selectedVisit?.id === v.id;
    const city = v.ticket?.location?.city;
    const machineText =
      v.ticket?.machine?.model_name ??
      v.ticket?.machine_serial_snapshot ??
      null;
    const priority = v.ticket?.priority;

    return (
      <button
        key={v.id}
        type="button"
        onClick={() => handleSelectVisit(v.id)}
        className={`w-full rounded-lg border p-3.5 text-left transition-colors cursor-pointer ${
          selected
            ? "border-brand-accent bg-blue-50/60 dark:bg-blue-950/40"
            : "border-border-default bg-surface hover:bg-subtle/60"
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-xs font-semibold text-text-primary">
            {v.ticket?.ticket_number} · Visit #{v.visit_number}
          </span>
          <StatusBadge status={v.visit_status} />
        </div>
        <p className="mt-1 text-sm font-medium text-text-primary">
          {v.ticket?.customer?.business_name}
        </p>
        <p className="mt-0.5 text-xs text-text-secondary">
          {[priority ? priority.toUpperCase() : null, city, machineText]
            .filter(Boolean)
            .join(" · ") || formatDateTime(v.scheduled_start_at)}
        </p>
        <p className="mt-0.5 text-[11px] text-text-muted">
          {formatDateTime(v.scheduled_start_at)}
        </p>
      </button>
    );
  }

  return (
    <div className="space-y-5">
      {attendanceStatus ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-default bg-surface px-4 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Clock className="h-4 w-4 text-text-muted" />
            <span className="font-medium text-text-secondary">
              Today&apos;s Attendance:
            </span>
            {attendanceStatus.status === "checked_in" ? (
              <Badge tone="emerald">Checked In</Badge>
            ) : attendanceStatus.status === "checked_out" ? (
              <Badge tone="slate">Checked Out</Badge>
            ) : (
              <Badge tone="amber">Not Checked In</Badge>
            )}
            {attendanceStatus.status === "checked_in" &&
            attendanceStatus.checkInAt ? (
              <span className="font-mono text-[11px] text-text-muted">
                since {formatTime(attendanceStatus.checkInAt, companyTimezone)}
              </span>
            ) : null}
            {attendanceStatus.status === "checked_out" &&
            attendanceStatus.checkOutAt ? (
              <span className="font-mono text-[11px] text-text-muted">
                at {formatTime(attendanceStatus.checkOutAt, companyTimezone)}
              </span>
            ) : null}
          </div>
          <Link
            href="/attendance"
            className="inline-flex h-8 items-center rounded-md border border-border-default bg-canvas px-3 text-xs font-medium text-brand-accent hover:bg-subtle"
          >
            Attendance →
          </Link>
        </div>
      ) : null}

      {offlineCount > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200">
          <span className="flex items-center gap-2 font-medium">
            <WifiOff className="h-4 w-4 text-amber-700 dark:text-amber-400" />
            {offlineCount} offline visit update(s) / photo(s) queued for synchronization.
          </span>
          <Button
            size="sm"
            variant="secondary"
            disabled={syncingOffline}
            onClick={syncOfflineQueue}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {syncingOffline ? "Syncing..." : "Sync Now"}
          </Button>
        </div>
      ) : null}

      {/* Mobile-first Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card>
          <CardContent className="p-3.5">
            <p className="text-xs text-text-muted">Active Calls</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-text-primary">
              {activeVisits.length}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5">
            <p className="text-xs text-text-muted">Pending Reports</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-amber-700">
              {pendingReports.length}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5">
            <p className="text-xs text-text-muted">Revisits</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-text-primary">
              {revisits.length}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5">
            <p className="text-xs text-text-muted">Escalated</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-red-600">
              {escalatedTickets.length}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        {/* Left 2 cols on Desktop (Below active execution card on mobile) */}
        <div className="order-last space-y-4 lg:order-first lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Active Service Visits ({activeVisits.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {activeVisits.length === 0 ? (
                <p className="py-5 text-center text-xs text-text-muted">
                  No active visits queued right now.
                </p>
              ) : (
                activeVisits.map(renderVisitSelectorButton)
              )}

              {completedVisits.length > 0 ? (
                <div className="border-t border-border-default pt-3">
                  <button
                    type="button"
                    onClick={() => setShowCompleted((s) => !s)}
                    className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-xs font-medium text-text-secondary hover:bg-subtle cursor-pointer"
                  >
                    <span>
                      Completed History ({completedVisits.length})
                    </span>
                    <span>{showCompleted ? "Hide" : "Show"}</span>
                  </button>
                  {showCompleted ? (
                    <div className="mt-2 space-y-2">
                      {completedVisits.map(renderVisitSelectorButton)}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </CardContent>
          </Card>

          {events.filter((e) => e.module_source !== "service").length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>Invited Sales Demos &amp; Meetings</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {events
                  .filter((e) => e.module_source !== "service")
                  .map((ev) => (
                    <div
                      key={ev.id}
                      className="rounded-md border border-border-default p-2.5"
                    >
                      <p className="font-semibold text-text-primary">
                        {ev.title}
                      </p>
                      <p className="text-text-muted">
                        {formatDateTime(ev.start_at)}
                      </p>
                    </div>
                  ))}
              </CardContent>
            </Card>
          ) : null}
        </div>

        {/* Right 3 cols on Desktop (First on mobile for single-thumb execution) */}
        <div className="order-first lg:order-last lg:col-span-3">
          {selectedVisit ? (
            <VisitExecutionCard
              key={selectedVisit.id}
              visit={selectedVisit}
              catalogParts={catalogParts}
              compatMap={compatMap}
              canRecordVisitSync={attendanceStatus?.canPunch ?? false}
              locationCoordsMap={locationCoordsMap}
              pinnedLocationIds={pinnedLocationIds}
              canPinSite={canPinSite}
              onLocationPinned={(locationId) => {
                setPinnedLocationIds((prev) => ({ ...prev, [locationId]: true }));
                router.refresh();
              }}
              onDirtyChange={setVisitDirty}
              onSaved={() => {
                setVisitDirty(false);
                router.refresh();
              }}
              onQueuedOffline={() => {
                setVisitDirty(false);
                void refreshOfflineCount();
              }}
            />
          ) : (
            <Card>
              <CardContent className="py-12 text-center text-xs text-text-muted">
                Select an assigned service visit to begin field execution.
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function VisitExecutionCard({
  visit,
  catalogParts,
  compatMap,
  canRecordVisitSync,
  locationCoordsMap,
  pinnedLocationIds,
  canPinSite,
  onLocationPinned,
  onDirtyChange,
  onSaved,
  onQueuedOffline,
}: {
  visit: ServiceVisitView;
  catalogParts: ProductListItem[];
  compatMap: Record<string, string[]>;
  canRecordVisitSync: boolean;
  locationCoordsMap: Record<
    string,
    { lat: number | null; lng: number | null }
  >;
  pinnedLocationIds: Record<string, true>;
  canPinSite: boolean;
  onLocationPinned: (locationId: string) => void;
  onDirtyChange: (dirty: boolean) => void;
  onSaved: () => void;
  onQueuedOffline: () => void;
}) {
  const { toast } = useToast();
  const photoInputRef = React.useRef<HTMLInputElement>(null);
  const sigCanvasRef = React.useRef<HTMLCanvasElement>(null);
  const isDrawingRef = React.useRef(false);

  const [effectiveStatus, setOptimisticVisitStatus] = React.useOptimistic(
    visit.visit_status,
    (_curr, next: ServiceVisitView["visit_status"]) => next
  );

  const [diagnosis, setDiagnosis] = React.useState(visit.diagnosis ?? "");
  const [workPerformed, setWorkPerformed] = React.useState(
    visit.work_performed ?? ""
  );
  const [technicalFindings, setTechnicalFindings] = React.useState(
    visit.technical_findings ?? ""
  );
  const [engineerNotes, setEngineerNotes] = React.useState(
    visit.engineer_notes ?? ""
  );
  const [customerAcknowledgedBy, setCustomerAcknowledgedBy] = React.useState(
    visit.customer_acknowledged_by ?? ""
  );
  const [customerFeedback, setCustomerFeedback] = React.useState(
    visit.customer_feedback ?? ""
  );
  const [customerConfirmed, setCustomerConfirmed] = React.useState(
    visit.customer_confirmed
  );
  const [signatureDataUrl, setSignatureDataUrl] = React.useState(
    visit.customer_signature_data_url ?? ""
  );
  const [editingSignature, setEditingSignature] = React.useState(
    !visit.customer_signature_data_url
  );

  const [selectedProductId, setSelectedProductId] = React.useState("");
  const [partName, setPartName] = React.useState("");
  const [partNumber, setPartNumber] = React.useState("");
  const [partQty, setPartQty] = React.useState("1");
  const [partUnit, setPartUnit] = React.useState("pcs");

  const [saving, setSaving] = React.useState(false);
  const [uploadingPhoto, setUploadingPhoto] = React.useState(false);
  const [uploadedPhotoNames, setUploadedPhotoNames] = React.useState<string[]>([]);
  const [confirmTransition, setConfirmTransition] = React.useState<
    "escalated" | "completed" | null
  >(null);
  const [sharingLink, setSharingLink] = React.useState(false);
  const [pinningLocation, setPinningLocation] = React.useState(false);
  const [shareResult, setShareResult] = React.useState<{
    shareUrl: string;
    whatsappUrl: string;
  } | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);

  const machineProductId = visit.ticket?.machine?.product_id ?? "";
  const compatibleSet = React.useMemo(
    () => new Set(machineProductId ? compatMap[machineProductId] ?? [] : []),
    [compatMap, machineProductId]
  );

  const sortedCatalogParts = React.useMemo(() => {
    return [...catalogParts].sort((a, b) => {
      const aComp = compatibleSet.has(a.id) ? 0 : 1;
      const bComp = compatibleSet.has(b.id) ? 0 : 1;
      if (aComp !== bComp) return aComp - bComp;
      return a.name.localeCompare(b.name);
    });
  }, [catalogParts, compatibleSet]);

  function getCanvasCoords(
    canvas: HTMLCanvasElement,
    e: React.PointerEvent<HTMLCanvasElement>
  ) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    canvas.setPointerCapture(e.pointerId);
    const pt = getCanvasCoords(canvas, e);
    isDrawingRef.current = true;
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#0f172a";
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!isDrawingRef.current) return;
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const pt = getCanvasCoords(canvas, e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  }

  function handlePointerUp() {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    setSignatureDataUrl(canvas.toDataURL("image/png"));
    onDirtyChange(true);
  }

  function clearSignature() {
    const canvas = sigCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    setSignatureDataUrl("");
    setEditingSignature(true);
    onDirtyChange(true);
  }

  async function saveVisitState(nextStatus: ServiceVisitView["visit_status"]) {
    setSaving(true);
    setMessage(null);
    const clientSyncId = crypto.randomUUID();
    const payload = {
      visitId: visit.id,
      visitStatus: nextStatus,
      diagnosis,
      workPerformed,
      technicalFindings,
      engineerNotes,
      customerFeedback,
      customerConfirmed,
      customerAcknowledgedBy,
      customerSignatureDataUrl: signatureDataUrl || undefined,
      clientSyncId,
    };

    React.startTransition(() => {
      setOptimisticVisitStatus(nextStatus);
    });

    try {
      if (!navigator.onLine) {
        enqueueOfflineVisitDraft({
          ...payload,
          savedAt: new Date().toISOString(),
        });
        onQueuedOffline();
        onDirtyChange(false);
        setMessage("Offline detected — visit update saved locally for sync.");
        toast({
          tone: "info",
          title: "Saved offline",
          description: `Status "${nextStatus.replace("_", " ")}" queued for auto-sync.`,
        });
        return;
      }

      const res = await updateVisitFieldAction(payload);
      if (!res.ok) {
        setMessage(`Error: ${res.error}`);
        toast({
          tone: "error",
          title: "Could not save visit",
          description: res.error,
        });
        return;
      }
      if (signatureDataUrl) {
        setEditingSignature(false);
      }
      onDirtyChange(false);
      const label = nextStatus.replace(/_/g, " ");
      setMessage(`Saved (${label}).`);
      toast({
        tone: "success",
        title: `Visit updated: ${label}`,
      });
      if (canRecordVisitSync) {
        captureVisitSyncCheckpoint({
          visitId: visit.id,
          nextStatus,
          label:
            visit.ticket?.location?.location_name ??
            visit.ticket?.customer?.business_name,
        });
      }
      onSaved();
    } catch {
      enqueueOfflineVisitDraft({
        ...payload,
        savedAt: new Date().toISOString(),
      });
      onQueuedOffline();
      onDirtyChange(false);
      setMessage("Connection unstable — saved offline for automatic retry.");
      toast({
        tone: "info",
        title: "Queued offline",
        description: "Will sync automatically once connectivity returns.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleAddPart(e: React.FormEvent) {
    e.preventDefault();
    if (!partName.trim()) return;
    const partPayload = {
      visitId: visit.id,
      productId: selectedProductId || null,
      partName: partName.trim(),
      partNumber: partNumber.trim(),
      quantity: Number(partQty || 1),
      clientSyncId: crypto.randomUUID(),
    };

    const queueLocally = (reason: string) => {
      enqueueOfflinePart({
        clientSyncId: partPayload.clientSyncId,
        visitId: partPayload.visitId,
        productId: partPayload.productId,
        partName: partPayload.partName,
        partNumber: partPayload.partNumber,
        quantity: partPayload.quantity,
        queuedAt: new Date().toISOString(),
      });
      setSelectedProductId("");
      setPartName("");
      setPartNumber("");
      setPartQty("1");
      setPartUnit("pcs");
      onQueuedOffline();
      setMessage(reason);
      toast({
        tone: "info",
        title: "Part queued offline",
        description: `${partPayload.partName} (Qty ${partPayload.quantity}) will deduct stock when back online.`,
      });
    };

    if (!navigator.onLine) {
      queueLocally("Offline detected — spare part queued for automatic sync.");
      return;
    }

    try {
      const res = await addVisitPartAction(partPayload);
      if (res.ok) {
        const hadProduct = Boolean(selectedProductId);
        setSelectedProductId("");
        setPartName("");
        setPartNumber("");
        setPartQty("1");
        setPartUnit("pcs");
        const msg = hadProduct
          ? "Part logged and deducted from catalog stock."
          : "Part logged to service visit.";
        setMessage(msg);
        toast({ tone: "success", title: msg });
        onSaved();
      } else {
        setMessage(`Error adding part: ${res.error}`);
        toast({
          tone: "error",
          title: "Error logging part",
          description: res.error,
        });
      }
    } catch {
      queueLocally("Connection unstable — spare part queued for automatic sync.");
    }
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    try {
      if (!navigator.onLine) {
        await enqueueOfflinePhoto({
          id: crypto.randomUUID(),
          entityType: "service_visit",
          entityId: visit.id,
          customerId: visit.ticket?.customer_id,
          fileName: file.name,
          mimeType: file.type || "image/jpeg",
          blob: file,
          queuedAt: new Date().toISOString(),
        });
        setUploadedPhotoNames((prev) => [...prev, `${file.name} (queued)`]);
        onQueuedOffline();
        setMessage("Offline detected — photo queued in IndexedDB for auto-upload.");
        return;
      }

      await uploadVisitPhotoOnline({
        visitId: visit.id,
        fileName: file.name,
        mimeType: file.type || "image/jpeg",
        sizeBytes: file.size,
        body: file,
      });
      setUploadedPhotoNames((prev) => [...prev, file.name]);
      setMessage("Site photo uploaded to service visit.");
      toast({
        tone: "success",
        title: "Site photo uploaded",
        description: file.name,
      });
      onSaved();
    } catch {
      await enqueueOfflinePhoto({
        id: crypto.randomUUID(),
        entityType: "service_visit",
        entityId: visit.id,
        customerId: visit.ticket?.customer_id,
        fileName: file.name,
        mimeType: file.type || "image/jpeg",
        blob: file,
        queuedAt: new Date().toISOString(),
      });
      setUploadedPhotoNames((prev) => [...prev, `${file.name} (queued)`]);
      onQueuedOffline();
      setMessage("Upload failed — photo saved in IndexedDB offline queue.");
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleCreateShareLink() {
    setSharingLink(true);
    setMessage(null);
    const res = await createCustomerShareLinkAction({
      entityType: "service_visit_report",
      entityId: visit.id,
    });
    setSharingLink(false);
    if (!res.ok) {
      setMessage(`Share failed: ${res.error}`);
      return;
    }
    const shareUrl = `${window.location.origin}${res.data.sharePath}`;
    setShareResult({ shareUrl, whatsappUrl: res.data.whatsappUrl });
  }

  const ticket = visit.ticket;
  const phone =
    ticket?.contact?.phones?.[0] || ticket?.customer?.primary_phone || "";
  const locationId = ticket?.location?.id ?? "";
  const locCoords = locationId ? locationCoordsMap[locationId] : undefined;
  const locationIsPinned =
    Boolean(locationId && pinnedLocationIds[locationId]) ||
    (locCoords != null && locCoords.lat != null && locCoords.lng != null);
  const showSaveSitePin = Boolean(
    canPinSite && locationId && locCoords != null && !locationIsPinned
  );

  function handleSaveSitePin() {
    if (!locationId || pinningLocation) return;
    if (typeof window === "undefined") return;

    if (!window.isSecureContext) {
      toast({
        tone: "error",
        title: "HTTPS required for GPS",
        description: "Open the app over HTTPS to capture and save a site pin.",
      });
      return;
    }

    if (!navigator.geolocation) {
      toast({
        tone: "error",
        title: "Location unavailable",
        description: "This browser does not support GPS geolocation.",
      });
      return;
    }

    setPinningLocation(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = roundCoord(pos.coords.latitude);
        const lng = roundCoord(pos.coords.longitude);
        try {
          const res = await pinCustomerLocationCoordsAction({
            locationId,
            lat,
            lng,
            geoSource: "gps_capture",
          });
          if (!res.ok) {
            if (res.code === "SCHEDULE_CONFLICT") {
              onLocationPinned(locationId);
              toast({
                tone: "info",
                title: "Site already pinned",
                description: "This customer site already has saved coordinates.",
              });
              return;
            }
            toast({
              tone: "error",
              title: "Could not save site pin",
              description: res.error,
            });
            return;
          }
          onLocationPinned(locationId);
          toast({
            tone: "success",
            title: "Site pin saved",
            description: `${lat.toFixed(5)}, ${lng.toFixed(5)} saved for ${ticket?.location?.location_name ?? "site"}.`,
          });
        } catch {
          toast({
            tone: "error",
            title: "Could not save site pin",
            description: "Check your connection and try again.",
          });
        } finally {
          setPinningLocation(false);
        }
      },
      (err) => {
        setPinningLocation(false);
        toast({
          tone: "error",
          title: "GPS capture failed",
          description:
            err.code === err.PERMISSION_DENIED
              ? "Allow location permission in browser settings to save the site pin."
              : "Could not get a GPS fix right now. Try again near an open area.",
        });
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  }

  return (
    <Card>
      <CardHeader className="flex-wrap">
        <div>
          <CardTitle className="flex items-center gap-2">
            <span className="font-mono">{ticket?.ticket_number}</span>
            <span>· Visit #{visit.visit_number}</span>
          </CardTitle>
          <p className="mt-1 text-xs text-text-secondary">
            {ticket?.customer?.business_name}
          </p>
        </div>
        <StatusBadge status={effectiveStatus} />
      </CardHeader>

      <CardContent className="space-y-5">
        {message ? (
          <div className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/50 dark:text-blue-200">
            {message}
          </div>
        ) : null}

        {/* Customer Contact & Site Summary */}
        <div className="space-y-1.5 rounded-lg border border-border-default bg-canvas p-3.5 text-xs">
          <p className="font-semibold text-text-primary">
            Problem: {ticket?.problem_description}
          </p>
          {ticket?.location ? (
            <div className="space-y-1.5">
              <p className="flex flex-wrap items-center gap-1.5 text-text-secondary">
                <MapPin className="h-3.5 w-3.5 text-text-muted" />
                <span>
                  {ticket.location.location_name},{" "}
                  {ticket.location.address_line1}, {ticket.location.city}
                </span>
                {locationIsPinned ? <Badge tone="sky">Pinned</Badge> : null}
              </p>
              {showSaveSitePin ? (
                <div
                  className={
                    effectiveStatus === "arrived"
                      ? "flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-2 text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200"
                      : "flex flex-wrap items-center gap-2"
                  }
                >
                  {effectiveStatus === "arrived" ? (
                    <span className="text-[11px] font-medium">
                      This site has no GPS pin yet.
                    </span>
                  ) : null}
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={pinningLocation}
                    onClick={handleSaveSitePin}
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    {pinningLocation ? "Saving pin..." : "Save site pin?"}
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}
          {phone ? (
            <a
              href={`tel:${phone}`}
              className="inline-flex items-center gap-1.5 font-medium text-brand-accent"
            >
              <Phone className="h-3.5 w-3.5" />
              Call {ticket?.contact?.full_name ?? "Contact"} ({phone})
            </a>
          ) : null}
          <div className="flex flex-wrap gap-3 pt-1">
            {ticket?.machine?.id ? (
              <Link
                href={`/machines/${ticket.machine.id}`}
                className="inline-flex items-center gap-1.5 font-medium text-brand-accent hover:underline"
              >
                <Printer className="h-3.5 w-3.5" />
                Machine History ({ticket.machine.machine_code})
              </Link>
            ) : null}
            <Link
              href={
                ticket?.machine?.model_name
                  ? `/knowledge?q=${encodeURIComponent(ticket.machine.model_name)}`
                  : "/knowledge"
              }
              className="inline-flex items-center gap-1.5 font-medium text-brand-accent hover:underline"
            >
              <BookOpen className="h-3.5 w-3.5" />
              Manuals &amp; Error Codes
            </Link>
            <Link
              href={
                ticket?.machine?.id
                  ? `/assistant?machineId=${ticket.machine.id}`
                  : "/assistant"
              }
              className="inline-flex items-center gap-1.5 font-medium text-brand-accent hover:underline"
            >
              <Bot className="h-3.5 w-3.5" />
              Ask AI Troubleshooter
            </Link>
          </div>
        </div>

        {/* Touch-Friendly Step Progression Buttons (next logical step highlighted) */}
        {(() => {
          const nextStep: ServiceVisitView["visit_status"] =
            effectiveStatus === "scheduled"
              ? "accepted"
              : effectiveStatus === "accepted"
                ? "en_route"
                : effectiveStatus === "en_route"
                  ? "arrived"
                  : "in_progress";
          const stepOrder: Array<{
            status: ServiceVisitView["visit_status"];
            label: string;
            icon: React.ReactNode;
          }> = [
            {
              status: "accepted",
              label: "Accept",
              icon: <CheckCircle2 className="h-4 w-4" />,
            },
            {
              status: "en_route",
              label: "Start Travel",
              icon: <Navigation className="h-4 w-4" />,
            },
            {
              status: "arrived",
              label: "Arrived",
              icon: <MapPin className="h-4 w-4" />,
            },
            {
              status: "in_progress",
              label: "Start Service",
              icon: <Play className="h-4 w-4" />,
            },
          ];
          const currentIdx = stepOrder.findIndex(
            (s) => s.status === effectiveStatus
          );

          return (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {stepOrder.map((step, idx) => {
                const isNext = step.status === nextStep && effectiveStatus !== "in_progress";
                const isCurrent = step.status === effectiveStatus;
                const isDone = currentIdx > idx || effectiveStatus === "completed";
                return (
                  <Button
                    key={step.status}
                    size="lg"
                    variant={
                      isNext && effectiveStatus !== "completed"
                        ? "accent"
                        : isCurrent
                          ? "primary"
                          : "secondary"
                    }
                    className={isDone && !isCurrent ? "opacity-75" : undefined}
                    disabled={saving}
                    onClick={() => saveVisitState(step.status)}
                  >
                    {step.icon}
                    {step.label}
                  </Button>
                );
              })}
            </div>
          );
        })()}

        {/* Technical Documentation Form */}
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium">Diagnosis</label>
            <Textarea
              rows={2}
              value={diagnosis}
              onChange={(e) => {
                setDiagnosis(e.target.value);
                onDirtyChange(true);
              }}
              placeholder="Root cause identified (e.g., clogged damper, carriage belt tension)"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">
              Technical Findings
            </label>
            <Textarea
              rows={2}
              value={technicalFindings}
              onChange={(e) => {
                setTechnicalFindings(e.target.value);
                onDirtyChange(true);
              }}
              placeholder="Voltage readings, nozzle check status, error logs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">
              Work Performed
            </label>
            <Textarea
              rows={2}
              value={workPerformed}
              onChange={(e) => {
                setWorkPerformed(e.target.value);
                onDirtyChange(true);
              }}
              placeholder="Actions completed on-site"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">
              Engineer Notes
            </label>
            <Input
              value={engineerNotes}
              onChange={(e) => {
                setEngineerNotes(e.target.value);
                onDirtyChange(true);
              }}
              placeholder="Follow-up recommendations"
            />
          </div>
        </div>

        {/* Parts Used with Compatible Catalog Picker */}
        <div className="rounded-lg border border-border-default p-3.5">
          <p className="mb-2 text-xs font-semibold text-text-primary">
            Parts &amp; Consumables Used ({visit.parts_used.length})
          </p>
          {visit.parts_used.length > 0 ? (
            <div className="mb-3 space-y-1 text-xs">
              {visit.parts_used.map((p) => (
                <div
                  key={p.id}
                  className="flex justify-between rounded bg-canvas px-2.5 py-1.5"
                >
                  <span>
                    {p.part_name}
                    {p.part_number ? ` (${p.part_number})` : ""}
                  </span>
                  <Badge tone="slate">Qty {p.quantity}</Badge>
                </div>
              ))}
            </div>
          ) : null}
          <form onSubmit={handleAddPart} className="space-y-2">
            {sortedCatalogParts.length > 0 ? (
              <Select
                value={selectedProductId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedProductId(id);
                  const found = sortedCatalogParts.find((p) => p.id === id);
                  if (found) {
                    setPartName(found.name);
                    setPartNumber(found.sku);
                    setPartUnit(found.unit_of_measure || "pcs");
                  } else {
                    setPartUnit("pcs");
                  }
                }}
              >
                <option value="">
                  Pick from catalog or enter manually
                </option>
                {sortedCatalogParts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {compatibleSet.has(p.id) ? "★ Compatible · " : ""}
                    {p.name} ({p.sku}) · {p.unit_of_measure}
                  </option>
                ))}
              </Select>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <Input
                className="min-w-44 flex-1"
                value={partName}
                onChange={(e) => {
                  setPartName(e.target.value);
                  if (selectedProductId) setSelectedProductId("");
                }}
                placeholder="Part name (e.g., Epson I3200 Damper)"
              />
              <Input
                className="w-28"
                value={partNumber}
                onChange={(e) => setPartNumber(e.target.value)}
                placeholder="SKU"
              />
              <div className="flex items-center gap-1.5">
                <Input
                  className="w-20"
                  type="number"
                  min="0.5"
                  step="0.5"
                  value={partQty}
                  onChange={(e) => setPartQty(e.target.value)}
                />
                <span className="text-xs text-text-muted">{partUnit}</span>
              </div>
              <Button type="submit" size="sm" variant="secondary">
                <Plus className="h-3.5 w-3.5" />
                Add
              </Button>
            </div>
          </form>
        </div>

        {/* Camera Upload, PDF Report & External Share */}
        <div className="space-y-2">
          <div className="grid gap-2.5 sm:grid-cols-3">
            <div>
              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={handlePhotoUpload}
              />
              <Button
                variant="secondary"
                className="w-full"
                disabled={uploadingPhoto}
                onClick={() => photoInputRef.current?.click()}
              >
                <Camera className="h-4 w-4" />
                {uploadingPhoto ? "Uploading..." : "Site Photo"}
              </Button>
            </div>
            <a
              href={`/api/service/reports/${visit.id}/pdf`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-md border border-border-default bg-surface px-3 text-sm font-medium text-text-primary hover:bg-subtle sm:h-9"
            >
              <FileDown className="h-4 w-4" />
              Service PDF
            </a>
            <Button
              variant="secondary"
              disabled={sharingLink}
              onClick={handleCreateShareLink}
            >
              <Share2 className="h-4 w-4" />
              {sharingLink ? "Creating..." : "Share Link"}
            </Button>
          </div>
          {uploadedPhotoNames.length > 0 ? (
            <p className="text-xs text-text-secondary">
              Attached this session: {uploadedPhotoNames.join(", ")}
            </p>
          ) : null}
        </div>

        {shareResult ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200">
            <span className="truncate font-mono">{shareResult.shareUrl}</span>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  void navigator.clipboard.writeText(shareResult.shareUrl);
                  setMessage("Customer portal link copied to clipboard.");
                }}
              >
                <Copy className="h-3.5 w-3.5" />
                Copy
              </Button>
              <a
                href={shareResult.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-11 items-center gap-1.5 rounded-md bg-emerald-600 px-3 text-xs font-medium text-white hover:bg-emerald-700 sm:h-8"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                WhatsApp
              </a>
            </div>
          </div>
        ) : null}

        {/* Customer Sign-Off + Digital Signature Canvas / Saved Preview */}
        <div className="space-y-3 rounded-lg border border-border-default bg-canvas p-3.5 text-xs">
          <div className="grid gap-2 sm:grid-cols-2">
            <Input
              value={customerAcknowledgedBy}
              onChange={(e) => {
                setCustomerAcknowledgedBy(e.target.value);
                onDirtyChange(true);
              }}
              placeholder="Customer representative name"
            />
            <Input
              value={customerFeedback}
              onChange={(e) => {
                setCustomerFeedback(e.target.value);
                onDirtyChange(true);
              }}
              placeholder="Customer feedback / remarks"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="font-medium text-text-secondary">
                Customer On-Site Signature
              </span>
              <button
                type="button"
                onClick={clearSignature}
                className="inline-flex items-center gap-1 text-xs text-text-muted hover:text-text-primary cursor-pointer"
              >
                <Eraser className="h-3.5 w-3.5" />
                {editingSignature ? "Clear" : "Re-sign"}
              </button>
            </div>
            {!editingSignature && signatureDataUrl ? (
              <div className="flex h-28 items-center justify-center rounded-md border border-border-default bg-white p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={signatureDataUrl}
                  alt="Saved customer signature"
                  className="max-h-24 w-auto object-contain"
                />
              </div>
            ) : (
              <canvas
                ref={sigCanvasRef}
                width={480}
                height={130}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerLeave={handlePointerUp}
                className="h-28 w-full touch-none rounded-md border border-dashed border-border-default bg-white cursor-crosshair"
              />
            )}
            {signatureDataUrl ? (
              <p className="mt-1 text-xs text-emerald-700">
                Signature captured and ready to embed in PDF Service Report.
              </p>
            ) : null}
          </div>

          <label className="flex items-center gap-2 font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={customerConfirmed}
              onChange={(e) => {
                setCustomerConfirmed(e.target.checked);
                onDirtyChange(true);
              }}
            />
            Customer confirmed service completion on-site
          </label>
        </div>

        {/* Final Resolution / Escalation Actions */}
        <div className="grid gap-2 sm:grid-cols-4">
          <Button
            variant="secondary"
            disabled={saving}
            onClick={() => saveVisitState(visit.visit_status)}
          >
            Save Notes
          </Button>
          <Button
            variant="secondary"
            disabled={saving}
            onClick={() => saveVisitState("waiting_parts")}
          >
            Waiting Parts
          </Button>
          <Button
            variant="danger"
            disabled={saving}
            onClick={() => setConfirmTransition("escalated")}
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            Escalate
          </Button>
          <Button
            variant="accent"
            disabled={saving}
            onClick={() => setConfirmTransition("completed")}
          >
            Mark Resolved
          </Button>
        </div>

        <ConfirmDialog
          open={confirmTransition === "escalated"}
          onClose={() => setConfirmTransition(null)}
          title="Escalate Service Visit?"
          description={
            !diagnosis.trim() && !engineerNotes.trim()
              ? "Diagnosis and Engineer Notes are currently empty. Escalating flags this ticket for Head Engineer review."
              : "This marks the visit and ticket as escalated for Head Engineer intervention."
          }
          confirmLabel="Confirm Escalation"
          destructive
          loading={saving}
          onConfirm={async () => {
            setConfirmTransition(null);
            await saveVisitState("escalated");
          }}
        />

        <ConfirmDialog
          open={confirmTransition === "completed"}
          onClose={() => setConfirmTransition(null)}
          title="Mark Visit Resolved?"
          description={
            !diagnosis.trim() || !workPerformed.trim()
              ? "Diagnosis or Work Performed is still blank. Confirm only if service documentation is complete."
              : !customerConfirmed && !signatureDataUrl
                ? "Customer on-site confirmation/signature has not been recorded yet. Confirm resolving this visit anyway?"
                : "This marks the service visit completed and closes active field work."
          }
          confirmLabel="Confirm & Resolve"
          destructive={false}
          loading={saving}
          onConfirm={async () => {
            setConfirmTransition(null);
            await saveVisitState("completed");
          }}
        />
      </CardContent>
    </Card>
  );
}

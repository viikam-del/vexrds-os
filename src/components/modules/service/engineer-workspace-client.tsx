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
  FileDown,
  MapPin,
  Navigation,
  Phone,
  Play,
  Plus,
  Printer,
  RefreshCw,
  WifiOff,
} from "lucide-react";
import type { CalendarEventView } from "@/modules/calendar/service";
import type {
  ServiceTicketView,
  ServiceVisitView,
} from "@/modules/service/service";
import {
  enqueueOfflineVisitDraft,
  readOfflineVisitQueue,
  removeOfflineVisitDraft,
} from "@/modules/service/offline-queue";
import {
  addVisitPartAction,
  updateVisitFieldAction,
} from "@/modules/service/actions";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTime } from "@/lib/utils";

interface Props {
  visits: ServiceVisitView[];
  tickets: ServiceTicketView[];
  events: CalendarEventView[];
  initialVisitId?: string;
}

export function EngineerWorkspaceClient({
  visits,
  tickets,
  events,
  initialVisitId = "",
}: Props) {
  const router = useRouter();
  const [selectedVisitId, setSelectedVisitId] = React.useState(
    () =>
      initialVisitId ||
      visits.find((v) => v.visit_status !== "completed")?.id ||
      visits[0]?.id ||
      ""
  );
  const [offlineCount, setOfflineCount] = React.useState(0);
  const [syncingOffline, setSyncingOffline] = React.useState(false);

  const syncOfflineQueue = React.useCallback(async () => {
    const queue = readOfflineVisitQueue();
    setOfflineCount(queue.length);
    if (queue.length === 0 || !navigator.onLine) return;

    setSyncingOffline(true);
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
        clientSyncId: draft.clientSyncId,
      });
      if (res.ok) {
        removeOfflineVisitDraft(draft.visitId);
      }
    }
    setSyncingOffline(false);
    setOfflineCount(readOfflineVisitQueue().length);
    router.refresh();
  }, [router]);

  React.useEffect(() => {
    const initTimer = window.setTimeout(() => {
      setOfflineCount(readOfflineVisitQueue().length);
    }, 0);
    const onOnline = () => {
      void syncOfflineQueue();
    };
    window.addEventListener("online", onOnline);
    return () => {
      window.clearTimeout(initTimer);
      window.removeEventListener("online", onOnline);
    };
  }, [syncOfflineQueue]);

  const activeVisits = visits.filter(
    (v) => v.visit_status !== "completed" && v.visit_status !== "cancelled"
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
    visits.find((v) => v.id === selectedVisitId) ?? activeVisits[0] ?? null;

  return (
    <div className="space-y-5">
      {offlineCount > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
          <span className="flex items-center gap-2 font-medium">
            <WifiOff className="h-4 w-4 text-amber-700" />
            {offlineCount} field visit draft(s) saved offline for synchronization.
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
            <p className="text-[11px] text-text-muted">Active Calls</p>
            <p className="mt-1 text-xl font-semibold text-text-primary">
              {activeVisits.length}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5">
            <p className="text-[11px] text-text-muted">Pending Reports</p>
            <p className="mt-1 text-xl font-semibold text-amber-700">
              {pendingReports.length}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5">
            <p className="text-[11px] text-text-muted">Revisits</p>
            <p className="mt-1 text-xl font-semibold text-text-primary">
              {revisits.length}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5">
            <p className="text-[11px] text-text-muted">Escalated</p>
            <p className="mt-1 text-xl font-semibold text-red-600">
              {escalatedTickets.length}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        {/* Left 2 cols: Assigned Visits & Sales Technical Meetings */}
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Assigned Service Visits ({visits.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {visits.length === 0 ? (
                <p className="py-6 text-center text-xs text-text-muted">
                  No service visits assigned to you yet.
                </p>
              ) : (
                visits.map((v) => {
                  const selected = selectedVisit?.id === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setSelectedVisitId(v.id)}
                      className={`w-full rounded-lg border p-3.5 text-left transition-colors cursor-pointer ${
                        selected
                          ? "border-brand-accent bg-blue-50/60"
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
                        {formatDateTime(v.scheduled_start_at)}
                      </p>
                    </button>
                  );
                })
              )}
            </CardContent>
          </Card>

          {events.filter((e) => e.module_source !== "service").length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>Invited Sales Demos & Meetings</CardTitle>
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

        {/* Right 3 cols: Touch-Friendly Field Execution Panel */}
        <div className="lg:col-span-3">
          {selectedVisit ? (
            <VisitExecutionCard
              key={selectedVisit.id}
              visit={selectedVisit}
              onSaved={() => router.refresh()}
              onQueuedOffline={() =>
                setOfflineCount(readOfflineVisitQueue().length)
              }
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
  onSaved,
  onQueuedOffline,
}: {
  visit: ServiceVisitView;
  onSaved: () => void;
  onQueuedOffline: () => void;
}) {
  const photoInputRef = React.useRef<HTMLInputElement>(null);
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

  const [partName, setPartName] = React.useState("");
  const [partNumber, setPartNumber] = React.useState("");
  const [partQty, setPartQty] = React.useState("1");

  const [saving, setSaving] = React.useState(false);
  const [uploadingPhoto, setUploadingPhoto] = React.useState(false);
  const [message, setMessage] = React.useState<string | null>(null);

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
      clientSyncId,
    };

    try {
      if (!navigator.onLine) {
        enqueueOfflineVisitDraft({
          ...payload,
          savedAt: new Date().toISOString(),
        });
        onQueuedOffline();
        setMessage("Offline detected — visit update saved locally for sync.");
        return;
      }

      const res = await updateVisitFieldAction(payload);
      if (!res.ok) {
        setMessage(`Error: ${res.error}`);
        return;
      }
      setMessage(`Saved (${nextStatus.replace("_", " ")}).`);
      onSaved();
    } catch {
      enqueueOfflineVisitDraft({
        ...payload,
        savedAt: new Date().toISOString(),
      });
      onQueuedOffline();
      setMessage("Connection unstable — saved offline for automatic retry.");
    } finally {
      setSaving(false);
    }
  }

  async function handleAddPart(e: React.FormEvent) {
    e.preventDefault();
    if (!partName.trim()) return;
    const res = await addVisitPartAction({
      visitId: visit.id,
      partName,
      partNumber,
      quantity: Number(partQty || 1),
    });
    if (res.ok) {
      setPartName("");
      setPartNumber("");
      setPartQty("1");
      onSaved();
    }
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const signRes = await fetch("/api/attachments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "sign",
          entityType: "service_visit",
          entityId: visit.id,
          fileName: file.name,
          mimeType: file.type || "image/jpeg",
          sizeBytes: file.size,
        }),
      });
      const signData = await signRes.json();
      if (!signRes.ok) throw new Error(signData.error);

      await fetch(signData.signedUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type || "image/jpeg" },
        body: file,
      });

      await fetch("/api/attachments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "register",
          entityType: "service_visit",
          entityId: visit.id,
          bucketName: signData.bucketName,
          storagePath: signData.storagePath,
          fileName: file.name,
          mimeType: file.type || "image/jpeg",
          sizeBytes: file.size,
        }),
      });
      setMessage("Site photo uploaded to service visit.");
      onSaved();
    } catch {
      setMessage("Photo upload failed. Retry when signal stabilizes.");
    } finally {
      setUploadingPhoto(false);
    }
  }

  const ticket = visit.ticket;
  const phone =
    ticket?.contact?.phones?.[0] || ticket?.customer?.primary_phone || "";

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
        <StatusBadge status={visit.visit_status} />
      </CardHeader>

      <CardContent className="space-y-5">
        {message ? (
          <div className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
            {message}
          </div>
        ) : null}

        {/* Customer Contact & Site Summary */}
        <div className="space-y-1.5 rounded-lg border border-border-default bg-canvas p-3.5 text-xs">
          <p className="font-semibold text-text-primary">
            Problem: {ticket?.problem_description}
          </p>
          {ticket?.location ? (
            <p className="flex items-center gap-1.5 text-text-secondary">
              <MapPin className="h-3.5 w-3.5 text-text-muted" />
              {ticket.location.location_name}, {ticket.location.address_line1},{" "}
              {ticket.location.city}
            </p>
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

        {/* Touch-Friendly Step Progression Buttons */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Button
            size="lg"
            variant={visit.visit_status === "accepted" ? "accent" : "secondary"}
            disabled={saving}
            onClick={() => saveVisitState("accepted")}
          >
            <CheckCircle2 className="h-4 w-4" />
            Accept
          </Button>
          <Button
            size="lg"
            variant={visit.visit_status === "en_route" ? "accent" : "secondary"}
            disabled={saving}
            onClick={() => saveVisitState("en_route")}
          >
            <Navigation className="h-4 w-4" />
            Start Travel
          </Button>
          <Button
            size="lg"
            variant={visit.visit_status === "arrived" ? "accent" : "secondary"}
            disabled={saving}
            onClick={() => saveVisitState("arrived")}
          >
            <MapPin className="h-4 w-4" />
            Arrived
          </Button>
          <Button
            size="lg"
            variant={visit.visit_status === "in_progress" ? "accent" : "secondary"}
            disabled={saving}
            onClick={() => saveVisitState("in_progress")}
          >
            <Play className="h-4 w-4" />
            Start Service
          </Button>
        </div>

        {/* Technical Documentation Form */}
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium">Diagnosis</label>
            <Textarea
              rows={2}
              value={diagnosis}
              onChange={(e) => setDiagnosis(e.target.value)}
              placeholder="Root cause identified (e.g., clogged damper, carriage belt tension)..."
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">
              Technical Findings
            </label>
            <Textarea
              rows={2}
              value={technicalFindings}
              onChange={(e) => setTechnicalFindings(e.target.value)}
              placeholder="Voltage readings, nozzle check status, error logs..."
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">
              Work Performed
            </label>
            <Textarea
              rows={2}
              value={workPerformed}
              onChange={(e) => setWorkPerformed(e.target.value)}
              placeholder="Actions completed on-site..."
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">
              Engineer Notes
            </label>
            <Input
              value={engineerNotes}
              onChange={(e) => setEngineerNotes(e.target.value)}
              placeholder="Follow-up recommendations..."
            />
          </div>
        </div>

        {/* Parts Used */}
        <div className="rounded-lg border border-border-default p-3.5">
          <p className="mb-2 text-xs font-semibold text-text-primary">
            Parts Used ({visit.parts_used.length})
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
          <form onSubmit={handleAddPart} className="flex flex-wrap gap-2">
            <Input
              className="flex-1"
              value={partName}
              onChange={(e) => setPartName(e.target.value)}
              placeholder="Part name (e.g., Epson I3200 Damper)"
            />
            <Input
              className="w-28"
              value={partNumber}
              onChange={(e) => setPartNumber(e.target.value)}
              placeholder="SKU"
            />
            <Input
              className="w-20"
              type="number"
              min="0.5"
              step="0.5"
              value={partQty}
              onChange={(e) => setPartQty(e.target.value)}
            />
            <Button type="submit" size="sm" variant="secondary">
              <Plus className="h-3.5 w-3.5" />
              Add
            </Button>
          </form>
        </div>

        {/* Camera Upload & Customer Sign-Off */}
        <div className="grid gap-3 sm:grid-cols-2">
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
              {uploadingPhoto ? "Uploading Photo..." : "Capture / Upload Photo"}
            </Button>
          </div>
          <a
            href={`/api/service/reports/${visit.id}/pdf`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center justify-center gap-2 rounded-md border border-border-default bg-surface px-3.5 text-sm font-medium text-text-primary hover:bg-subtle"
          >
            <FileDown className="h-4 w-4" />
            Generate Service Report PDF
          </a>
        </div>

        <div className="space-y-2 rounded-lg border border-border-default bg-canvas p-3.5 text-xs">
          <div className="grid gap-2 sm:grid-cols-2">
            <Input
              value={customerAcknowledgedBy}
              onChange={(e) => setCustomerAcknowledgedBy(e.target.value)}
              placeholder="Customer representative name"
            />
            <Input
              value={customerFeedback}
              onChange={(e) => setCustomerFeedback(e.target.value)}
              placeholder="Customer feedback / remarks"
            />
          </div>
          <label className="flex items-center gap-2 font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={customerConfirmed}
              onChange={(e) => setCustomerConfirmed(e.target.checked)}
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
            onClick={() => saveVisitState("escalated")}
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            Escalate
          </Button>
          <Button
            variant="accent"
            disabled={saving}
            onClick={() => saveVisitState("completed")}
          >
            Mark Resolved
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

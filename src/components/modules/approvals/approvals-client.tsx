"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  Plus,
  Search,
  XCircle,
} from "lucide-react";
import {
  createApprovalRequestAction,
  decideApprovalRequestAction,
} from "@/modules/approvals/actions";
import { APPROVAL_REQUEST_TYPES } from "@/modules/approvals/schemas";
import type { ApprovalRequestView } from "@/modules/approvals/service";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTime } from "@/lib/utils";

interface Props {
  requests: ApprovalRequestView[];
  currentEmployeeId: string;
  canApprove: boolean;
}

export function ApprovalsClient({
  requests,
  currentEmployeeId,
  canApprove,
}: Props) {
  const router = useRouter();
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [decidingId, setDecidingId] = React.useState<string | null>(null);
  const [noteById, setNoteById] = React.useState<Record<string, string>>({});
  const [error, setError] = React.useState<string | null>(null);

  const filtered = requests.filter(
    (r) => statusFilter === "all" || r.status === statusFilter
  );

  async function handleDecide(
    id: string,
    decision: "approved" | "rejected" | "cancelled"
  ) {
    setDecidingId(id);
    setError(null);
    const res = await decideApprovalRequestAction({
      id,
      decision,
      decisionNote: noteById[id] ?? "",
    });
    setDecidingId(null);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Approval Workflows"
        description="Review assignment approvals, calendar conflict overrides, important record changes, and administrative requests."
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Management", href: "/management" },
          { label: "Approvals" },
        ]}
        actions={
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            Submit Request
          </Button>
        }
      />

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {["all", "pending", "approved", "rejected", "cancelled"].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize cursor-pointer ${
                  statusFilter === st
                    ? "bg-brand-primary text-white"
                    : "border border-border-default bg-surface text-text-secondary hover:bg-subtle"
                }`}
              >
                {st}
              </button>
            ))}
          </div>
          <span className="text-xs text-text-muted">
            Showing {filtered.length} request(s)
          </span>
        </CardContent>
      </Card>

      {error ? (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </div>
      ) : null}

      {filtered.length === 0 ? (
        <EmptyState
          icon={ClipboardCheck}
          title="No approval requests"
          description="Requests for schedule conflict overrides, assignment approvals, or major record updates appear here with full audit history."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((req) => (
            <Card key={req.id}>
              <CardContent className="space-y-3 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="blue">
                        {req.request_type.replace(/_/g, " ")}
                      </Badge>
                      {req.entityHref ? (
                        <Link
                          href={req.entityHref}
                          className="inline-flex items-center gap-1 font-mono text-xs text-brand-accent hover:underline"
                        >
                          <span>{req.entityLabel}</span>
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                      ) : (
                        <span className="font-mono text-xs text-text-muted">
                          {req.entityLabel ?? `${req.entity_type} · ${req.entity_id.slice(0, 8)}`}
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-sm font-semibold text-text-primary">
                      {req.reason}
                    </p>
                    <p className="mt-0.5 text-text-muted">
                      Requested by{" "}
                      <strong>{req.requester?.full_name ?? "Employee"}</strong> on{" "}
                      {formatDateTime(req.created_at)}
                    </p>
                  </div>
                  <StatusBadge status={req.status} />
                </div>

                {req.decision_note ? (
                  <p className="rounded bg-canvas px-3 py-2 text-text-secondary">
                    <strong>Decision Note:</strong> {req.decision_note} (by{" "}
                    {req.approver?.full_name ?? "Approver"})
                  </p>
                ) : null}

                {req.status === "pending" ? (
                  <div className="flex flex-wrap items-center gap-2 border-t border-border-default pt-3">
                    {canApprove ? (
                      <>
                        <Input
                          value={noteById[req.id] ?? ""}
                          onChange={(e) =>
                            setNoteById((prev) => ({
                              ...prev,
                              [req.id]: e.target.value,
                            }))
                          }
                          placeholder="Optional decision note..."
                          className="w-full sm:h-8 sm:max-w-xs sm:text-xs"
                        />
                        <Button
                          size="sm"
                          variant="accent"
                          disabled={decidingId === req.id}
                          onClick={() => handleDecide(req.id, "approved")}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={decidingId === req.id}
                          onClick={() => handleDecide(req.id, "rejected")}
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Reject
                        </Button>
                      </>
                    ) : null}
                    {req.requested_by === currentEmployeeId ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={decidingId === req.id}
                        onClick={() => handleDecide(req.id, "cancelled")}
                      >
                        Cancel Request
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <NewApprovalDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        currentEmployeeId={currentEmployeeId}
        onSaved={() => {
          setCreateOpen(false);
          router.refresh();
        }}
      />
    </div>
  );
}

const ENTITY_SEARCH_GROUP: Record<string, string> = {
  service_ticket: "Service Tickets",
  calendar_event: "Calendar Events",
  sales_opportunity: "Opportunities",
  customer: "Customers",
  employee: "Employees",
};

interface SearchOption {
  id: string;
  group: string;
  title: string;
  subtitle: string;
}

function NewApprovalDialog({
  open,
  onClose,
  currentEmployeeId: _currentEmployeeId,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  currentEmployeeId: string;
  onSaved: () => void;
}) {
  void _currentEmployeeId;
  const [requestType, setRequestType] = React.useState("assignment_approval");
  const [entityType, setEntityType] = React.useState("service_ticket");
  const [entityId, setEntityId] = React.useState("");
  const [selectedLabel, setSelectedLabel] = React.useState("");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [searchResults, setSearchResults] = React.useState<SearchOption[]>([]);
  const [searching, setSearching] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    const q = searchQuery.trim();
    if (!open || q.length < 2) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
        if (!res.ok) return;
        const data = (await res.json()) as { results?: SearchOption[] };
        if (!active) return;
        const targetGroup = ENTITY_SEARCH_GROUP[entityType];
        const filtered = (data.results ?? []).filter(
          (item) => !targetGroup || item.group === targetGroup
        );
        setSearchResults(filtered);
      } finally {
        if (active) setSearching(false);
      }
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [open, searchQuery, entityType]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!entityId) {
      setError("Search and select a target record before submitting.");
      return;
    }
    setSaving(true);
    setError(null);
    const res = await createApprovalRequestAction({
      requestType,
      entityType,
      entityId,
      reason,
      payload: {},
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setReason("");
    setEntityId("");
    setSelectedLabel("");
    setSearchQuery("");
    setSearchResults([]);
    onSaved();
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      hasUnsavedChanges={Boolean(entityId || reason.trim())}
      title="Submit Approval Request"
      description="Request management sign-off for schedule conflict overrides, ticket reassignments, or record updates."
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Approval Type
            </label>
            <Select
              value={requestType}
              onChange={(e) => setRequestType(e.target.value)}
            >
              {APPROVAL_REQUEST_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Module / Entity
            </label>
            <Select
              value={entityType}
              onChange={(e) => {
                setEntityType(e.target.value);
                setEntityId("");
                setSelectedLabel("");
                setSearchResults([]);
              }}
            >
              <option value="service_ticket">Service Ticket</option>
              <option value="calendar_event">Calendar Event</option>
              <option value="sales_opportunity">Sales Opportunity</option>
              <option value="customer">Customer Record</option>
              <option value="employee">Employee / Admin</option>
            </Select>
          </div>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-text-secondary">
            Target Record *
          </label>
          {selectedLabel ? (
            <div className="flex items-center justify-between gap-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs dark:border-blue-900/60 dark:bg-blue-950/50">
              <span className="truncate font-medium text-text-primary">
                {selectedLabel}
              </span>
              <button
                type="button"
                onClick={() => {
                  setEntityId("");
                  setSelectedLabel("");
                  setSearchQuery("");
                }}
                className="shrink-0 font-medium text-brand-accent hover:underline cursor-pointer"
              >
                Change
              </button>
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="relative">
                <Search className="absolute left-3 top-3 h-4 w-4 text-text-muted sm:top-2.5" />
                <Input
                  value={searchQuery}
                  onChange={(e) => {
                    const next = e.target.value;
                    setSearchQuery(next);
                    if (next.trim().length < 2) setSearchResults([]);
                  }}
                  placeholder={`Search ${ENTITY_SEARCH_GROUP[entityType] ?? "records"} by code or name`}
                  className="pl-9"
                />
              </div>
              {searching ? (
                <p className="text-xs text-text-muted">Searching records...</p>
              ) : searchResults.length > 0 ? (
                <div className="max-h-40 divide-y divide-border-default overflow-y-auto rounded-md border border-border-default bg-surface">
                  {searchResults.map((item) => {
                    const rawId = item.id.replace(/^[a-z]+-/, "");
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setEntityId(rawId);
                          setSelectedLabel(
                            item.subtitle
                              ? `${item.title} · ${item.subtitle}`
                              : item.title
                          );
                          setSearchResults([]);
                        }}
                        className="block w-full px-3 py-2 text-left text-xs hover:bg-subtle cursor-pointer"
                      >
                        <p className="font-medium text-text-primary">
                          {item.title}
                        </p>
                        {item.subtitle ? (
                          <p className="truncate text-text-muted">
                            {item.subtitle}
                          </p>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              ) : searchQuery.trim().length >= 2 ? (
                <p className="text-xs text-text-muted">
                  No matching {ENTITY_SEARCH_GROUP[entityType] ?? "records"} found.
                </p>
              ) : null}
            </div>
          )}
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-text-secondary">
            Justification / Details *
          </label>
          <Textarea
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Explain why approval or override is required..."
            required
          />
        </div>
        {error ? (
          <p className="rounded bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/50 dark:text-red-300">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? "Submitting..." : "Submit for Approval"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

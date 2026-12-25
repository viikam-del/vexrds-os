"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Clock,
  Plus,
} from "lucide-react";
import type { EmployeeDirectoryItem } from "@/modules/admin/service";
import type {
  FollowUpView,
  LeadView,
  OpportunityView,
} from "@/modules/crm/service";
import type { CustomerListItem } from "@/modules/customers/service";
import {
  createFollowUpAction,
  setFollowUpStatusAction,
} from "@/modules/crm/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { EmptyState } from "@/components/shared/empty-state";
import { formatDateTime } from "@/lib/utils";

interface Props {
  currentEmployeeId: string;
  followUps: FollowUpView[];
  employees: EmployeeDirectoryItem[];
  customers: CustomerListItem[];
  leads: LeadView[];
  opportunities: OpportunityView[];
  canCreate: boolean;
  canEdit: boolean;
  openNewOnLoad?: boolean;
}

export function FollowUpsClient({
  currentEmployeeId,
  followUps,
  employees,
  customers,
  leads,
  opportunities,
  canCreate,
  canEdit,
  openNewOnLoad = false,
}: Props) {
  const router = useRouter();
  const { toast } = useToast();
  const [nowMs] = React.useState(() => Date.now());
  const [filter, setFilter] = React.useState<"pending" | "overdue" | "completed" | "all">("pending");
  const [ownerFilter, setOwnerFilter] = React.useState("all");
  const [createOpen, setCreateOpen] = React.useState(openNewOnLoad);
  const [optimisticFollowUps, addOptimisticFollowUp] = React.useOptimistic(
    followUps,
    (
      state: FollowUpView[],
      update: { id: string; status: "pending" | "completed" | "cancelled" }
    ): FollowUpView[] =>
      state.map((f) =>
        f.id === update.id ? { ...f, status: update.status } : f
      )
  );

  const visible = React.useMemo(() => {
    return optimisticFollowUps.filter((f) => {
      if (ownerFilter !== "all" && f.assigned_to !== ownerFilter) return false;
      const isOverdue =
        f.status === "pending" && new Date(f.due_at).getTime() < nowMs;
      if (filter === "overdue") return isOverdue;
      if (filter === "pending") return f.status === "pending";
      if (filter === "completed") return f.status === "completed";
      return true;
    });
  }, [optimisticFollowUps, filter, ownerFilter, nowMs]);

  const overdueCount = optimisticFollowUps.filter(
    (f) => f.status === "pending" && new Date(f.due_at).getTime() < nowMs
  ).length;

  function toggleFollowUp(item: FollowUpView) {
    const next = item.status === "completed" ? "pending" : "completed";
    React.startTransition(async () => {
      addOptimisticFollowUp({ id: item.id, status: next });
      const res = await setFollowUpStatusAction(item.id, next);
      if (!res.ok) {
        toast({
          tone: "error",
          title: "Follow-up update failed",
          description: res.error,
        });
        return;
      }
      toast({
        tone: "success",
        title: next === "completed" ? "Follow-up completed" : "Follow-up reopened",
        description: item.title,
      });
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex w-full flex-wrap rounded-md border border-border-default bg-surface p-0.5 sm:w-auto">
            {(
              [
                { id: "pending", label: "Pending" },
                { id: "overdue", label: `Overdue (${overdueCount})` },
                { id: "completed", label: "Completed" },
                { id: "all", label: "All" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`min-h-10 flex-1 rounded px-2.5 py-1.5 text-xs font-medium cursor-pointer sm:min-h-8 sm:flex-none sm:py-1 ${
                  filter === tab.id
                    ? "bg-subtle text-text-primary"
                    : "text-text-secondary hover:text-text-primary"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <Select
            value={ownerFilter}
            onChange={(e) => setOwnerFilter(e.target.value)}
            className="w-full sm:w-48"
          >
            <option value="all">All Employees</option>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.full_name}
              </option>
            ))}
          </Select>
        </div>

        {canCreate ? (
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            New Follow-up
          </Button>
        ) : null}
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={Clock}
          title="No follow-ups in this view"
          description="Schedule sales follow-ups linked to customers, leads, or pipeline opportunities."
        />
      ) : (
        <div className="divide-y divide-border-default rounded-lg border border-border-default bg-surface">
          {visible.map((item) => {
            const isOverdue =
              item.status === "pending" &&
              new Date(item.due_at).getTime() < nowMs;
            const canToggle = canEdit || item.assigned_to === currentEmployeeId;
            return (
              <div
                key={item.id}
                className={`flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between ${
                  isOverdue ? "bg-red-50/30 dark:bg-red-950/25" : ""
                }`}
              >
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    disabled={!canToggle}
                    onClick={() => toggleFollowUp(item)}
                    className="mt-0.5 text-text-muted hover:text-brand-accent cursor-pointer"
                  >
                    {item.status === "completed" ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                    ) : (
                      <Circle className="h-5 w-5" />
                    )}
                  </button>
                  <div>
                    <p
                      className={`text-sm font-medium ${
                        item.status === "completed"
                          ? "text-text-muted line-through"
                          : "text-text-primary"
                      }`}
                    >
                      {item.title}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-text-secondary">
                      <span>{item.assignee?.full_name}</span>
                      {item.customer ? (
                        <Link
                          href={`/customers/${item.customer.id}`}
                          className="text-brand-accent hover:underline"
                        >
                          {item.customer.business_name}
                        </Link>
                      ) : null}
                      {item.opportunity ? (
                        <Link
                          href={`/crm/pipeline?opp=${item.opportunity.id}`}
                          className="text-brand-accent hover:underline"
                        >
                          {item.opportunity.opportunity_code}
                        </Link>
                      ) : null}
                      <span
                        className={
                          isOverdue
                            ? "inline-flex items-center gap-1 font-semibold text-red-600"
                            : "text-text-muted"
                        }
                      >
                        {isOverdue ? <AlertTriangle className="h-3 w-3" /> : null}
                        Due {formatDateTime(item.due_at)}
                      </span>
                    </div>
                  </div>
                </div>
                <Badge
                  tone={isOverdue ? "rose" : item.priority === "high" ? "amber" : "slate"}
                  className="capitalize self-start sm:self-center"
                >
                  {isOverdue ? "Overdue" : item.priority}
                </Badge>
              </div>
            );
          })}
        </div>
      )}

      <CreateFollowUpDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        currentEmployeeId={currentEmployeeId}
        employees={employees}
        customers={customers}
        leads={leads}
        opportunities={opportunities}
        onSaved={() => {
          setCreateOpen(false);
          router.refresh();
        }}
      />
    </div>
  );
}

function CreateFollowUpDialog({
  open,
  onClose,
  currentEmployeeId,
  employees,
  customers,
  leads,
  opportunities,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  currentEmployeeId: string;
  employees: EmployeeDirectoryItem[];
  customers: CustomerListItem[];
  leads: LeadView[];
  opportunities: OpportunityView[];
  onSaved: () => void;
}) {
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [assignedTo, setAssignedTo] = React.useState(currentEmployeeId);
  const [dueLocal, setDueLocal] = React.useState("");
  const [priority, setPriority] = React.useState<
    "low" | "medium" | "high" | "urgent"
  >("medium");
  const [customerId, setCustomerId] = React.useState("");
  const [leadId, setLeadId] = React.useState("");
  const [opportunityId, setOpportunityId] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const res = await createFollowUpAction({
      title,
      description,
      assignedTo,
      dueAt: new Date(dueLocal).toISOString(),
      priority,
      customerId: customerId || null,
      leadId: leadId || null,
      opportunityId: opportunityId || null,
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setTitle("");
    setDescription("");
    onSaved();
  }

  return (
    <Dialog open={open} onClose={onClose} title="Schedule Follow-up">
      <form onSubmit={handleSubmit} className="space-y-3">
        {error ? (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        ) : null}
        <div>
          <label className="mb-1 block text-xs font-medium">Title *</label>
          <Input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Call client regarding UV printer quote approval"
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium">Assigned To</label>
            <Select
              value={assignedTo}
              onChange={(e) => setAssignedTo(e.target.value)}
            >
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.full_name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Due Date & Time *</label>
            <Input
              type="datetime-local"
              required
              value={dueLocal}
              onChange={(e) => setDueLocal(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Priority</label>
            <Select
              value={priority}
              onChange={(e) =>
                setPriority(e.target.value as "low" | "medium" | "high" | "urgent")
              }
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Customer</label>
            <Select
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
            >
              <option value="">None</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.business_name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Lead</label>
            <Select value={leadId} onChange={(e) => setLeadId(e.target.value)}>
              <option value="">None</option>
              {leads.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.lead_name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Opportunity</label>
            <Select
              value={opportunityId}
              onChange={(e) => setOpportunityId(e.target.value)}
            >
              <option value="">None</option>
              {opportunities.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.title}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Notes</label>
          <Textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? "Saving..." : "Schedule Follow-up"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

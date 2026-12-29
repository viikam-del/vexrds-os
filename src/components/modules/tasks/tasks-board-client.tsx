"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  CheckSquare,
  Circle,
  MessageSquare,
  Plus,
  Search,
} from "lucide-react";
import type { AttachmentRow, TaskRow } from "@/core/db/types";
import type { CommentWithAuthor } from "@/core/comments/comments-service";
import type { EmployeeDirectoryItem } from "@/modules/admin/service";
import type { CustomerListItem } from "@/modules/customers/service";
import type { TaskView } from "@/modules/tasks/service";
import {
  addTaskCommentAction,
  createTaskAction,
  setTaskStatusAction,
  updateTaskAction,
} from "@/modules/tasks/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import {
  FormAlert,
  FormChipGroup,
  FormField,
  FormFooter,
  FormSection,
} from "@/components/ui/form-layout";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { AttachmentsPanel } from "@/components/shared/attachments-panel";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  getRelativeDatePreset,
  TASK_PRESET_CHIPS,
} from "@/lib/form-presets";
import { formatDateTime } from "@/lib/utils";
import { useSyncedState } from "@/lib/use-synced-state";

type TaskScope = "mine" | "supporting" | "all" | "overdue";

interface Props {
  currentEmployeeId: string;
  nowIso?: string;
  tasks: TaskView[];
  employees: EmployeeDirectoryItem[];
  customers: CustomerListItem[];
  canCreate: boolean;
  canEdit: boolean;
  openNewOnLoad?: boolean;
  defaultCustomerId?: string;
  initialTaskId?: string;
}

export function TasksBoardClient({
  currentEmployeeId,
  nowIso,
  tasks,
  employees,
  customers,
  canCreate,
  canEdit,
  openNewOnLoad = false,
  defaultCustomerId = "",
  initialTaskId = "",
}: Props) {
  const router = useRouter();
  const { toast } = useToast();
  const [taskRows, setTaskRows] = useSyncedState(tasks);

  const [scope, setScope] = React.useState<TaskScope>("mine");
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [priorityFilter, setPriorityFilter] = React.useState("all");
  const [createOpen, setCreateOpen] = React.useState(openNewOnLoad);
  const [detailTask, setDetailTask] = React.useState<TaskView | null>(
    () => tasks.find((t) => t.id === initialTaskId) ?? null
  );

  const [nowMs] = React.useState(() =>
    nowIso ? new Date(nowIso).getTime() : 0
  );
  const [optimisticTasks, addOptimisticTaskStatus] = React.useOptimistic(
    taskRows,
    (
      state: TaskView[],
      update: { id: string; status: TaskRow["status"] }
    ): TaskView[] =>
      state.map((t) =>
        t.id === update.id ? { ...t, status: update.status } : t
      )
  );

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return optimisticTasks.filter((t) => {
      if (scope === "mine") {
        const mine =
          t.owner_id === currentEmployeeId ||
          t.supporters.some((s) => s.employee?.id === currentEmployeeId);
        if (!mine) return false;
      } else if (scope === "supporting") {
        if (!t.supporters.some((s) => s.employee?.id === currentEmployeeId)) {
          return false;
        }
      } else if (scope === "overdue") {
        const overdue =
          Boolean(t.due_at) &&
          new Date(t.due_at!).getTime() < nowMs &&
          t.status !== "done" &&
          t.status !== "cancelled";
        if (!overdue) return false;
      }

      if (statusFilter !== "all" && t.status !== statusFilter) return false;
      if (priorityFilter !== "all" && t.priority !== priorityFilter) {
        return false;
      }
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        (t.customer?.business_name ?? "").toLowerCase().includes(q) ||
        (t.owner?.full_name ?? "").toLowerCase().includes(q)
      );
    });
  }, [
    optimisticTasks,
    scope,
    currentEmployeeId,
    nowMs,
    statusFilter,
    priorityFilter,
    search,
  ]);

  function toggleDone(task: TaskView) {
    const nextStatus: TaskRow["status"] =
      task.status === "done" ? "todo" : "done";
    React.startTransition(async () => {
      addOptimisticTaskStatus({ id: task.id, status: nextStatus });
      const res = await setTaskStatusAction(task.id, nextStatus);
      if (!res.ok) {
        toast({
          tone: "error",
          title: "Failed to update task",
          description: res.error,
        });
        return;
      }
      toast({
        tone: "success",
        title: nextStatus === "done" ? "Task completed" : "Task reopened",
        description: task.title,
      });
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-lg border border-border-default bg-surface p-3.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex w-full flex-wrap rounded-md border border-border-default bg-canvas p-0.5 sm:w-auto">
            {(
              [
                { id: "mine", label: "My Tasks" },
                { id: "supporting", label: "Supporting" },
                { id: "overdue", label: "Overdue" },
                { id: "all", label: "All Company" },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setScope(s.id)}
                className={`min-h-10 flex-1 rounded px-2.5 py-1.5 text-xs font-medium cursor-pointer sm:min-h-8 sm:flex-none sm:py-1 ${
                  scope === s.id
                    ? "bg-surface text-text-primary shadow-2xs"
                    : "text-text-secondary hover:text-text-primary"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-56">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-text-muted" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tasks..."
              className="pl-8"
            />
          </div>

          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full sm:w-36"
          >
            <option value="all">All Statuses</option>
            <option value="todo">To Do</option>
            <option value="in_progress">In Progress</option>
            <option value="blocked">Blocked</option>
            <option value="done">Done</option>
          </Select>

          <Select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="w-full sm:w-36"
          >
            <option value="all">All Priorities</option>
            <option value="urgent">Urgent</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </Select>
        </div>

        {canCreate ? (
          <Button
            size="sm"
            onClick={() => setCreateOpen(true)}
            className="shrink-0 self-start whitespace-nowrap lg:self-auto"
          >
            <Plus className="h-3.5 w-3.5" />
            New Task
          </Button>
        ) : null}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={CheckSquare}
          title="No tasks match this view"
          description="Create a task linked to a customer or internal operation to assign owners and due dates."
          action={
            canCreate ? (
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                <Plus className="h-3.5 w-3.5" />
                Create Task
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="divide-y divide-border-default rounded-lg border border-border-default bg-surface">
          {filtered.map((task) => {
            const isOverdue =
              Boolean(task.due_at) &&
              new Date(task.due_at!).getTime() < nowMs &&
              task.status !== "done" &&
              task.status !== "cancelled";
            const canToggle =
              canEdit || task.owner_id === currentEmployeeId;

            return (
              <div
                key={task.id}
                className="flex flex-col gap-3 px-4 py-3.5 hover:bg-canvas/60 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    disabled={!canToggle}
                    onClick={() => toggleDone(task)}
                    className="mt-0.5 text-text-muted hover:text-brand-accent disabled:opacity-40 cursor-pointer"
                    title={
                      task.status === "done"
                        ? "Reopen task"
                        : "Mark task completed"
                    }
                  >
                    {task.status === "done" ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                    ) : (
                      <Circle className="h-5 w-5" />
                    )}
                  </button>
                  <div>
                    <button
                      type="button"
                      onClick={() => setDetailTask(task)}
                      className={`text-left text-sm font-medium hover:text-brand-accent cursor-pointer ${
                        task.status === "done"
                          ? "text-text-muted line-through"
                          : "text-text-primary"
                      }`}
                    >
                      {task.title}
                    </button>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-text-secondary">
                      <span>Owner: {task.owner?.full_name}</span>
                      {task.customer ? (
                        <Link
                          href={`/customers/${task.customer.id}`}
                          className="text-brand-accent hover:underline"
                        >
                          {task.customer.business_name}
                        </Link>
                      ) : (
                        <span className="capitalize text-text-muted">
                          {task.entity_type}
                        </span>
                      )}
                      {task.due_at ? (
                        <span
                          className={
                            isOverdue
                              ? "inline-flex items-center gap-1 font-medium text-red-600"
                              : "text-text-muted"
                          }
                        >
                          {isOverdue ? (
                            <AlertCircle className="h-3 w-3" />
                          ) : null}
                          Due {formatDateTime(task.due_at)}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    tone={
                      task.priority === "urgent"
                        ? "rose"
                        : task.priority === "high"
                          ? "amber"
                          : "slate"
                    }
                    className="capitalize"
                  >
                    {task.priority}
                  </Badge>
                  <StatusBadge status={task.status} />
                </div>
              </div>
            );
          })}
        </div>
      )}

      <TaskFormDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        currentEmployeeId={currentEmployeeId}
        employees={employees}
        customers={customers}
        defaultCustomerId={defaultCustomerId}
        onSaved={(optimisticTask) => {
          setCreateOpen(false);
          if (optimisticTask) {
            setTaskRows((prev) => [optimisticTask, ...prev]);
          }
          React.startTransition(() => router.refresh());
        }}
      />

      {detailTask ? (
        <TaskDetailDialog
          task={detailTask}
          employees={employees}
          customers={customers}
          canEdit={canEdit || detailTask.owner_id === currentEmployeeId}
          onClose={() => setDetailTask(null)}
          onChanged={() => {
            setDetailTask(null);
            React.startTransition(() => router.refresh());
          }}
        />
      ) : null}
    </div>
  );
}

function TaskFormDialog({
  open,
  onClose,
  currentEmployeeId,
  employees,
  customers,
  defaultCustomerId = "",
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  currentEmployeeId: string;
  employees: EmployeeDirectoryItem[];
  customers: CustomerListItem[];
  defaultCustomerId?: string;
  onSaved: (optimisticTask?: TaskView) => void;
}) {
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [ownerId, setOwnerId] = React.useState(currentEmployeeId);
  const [supporterIds, setSupporterIds] = React.useState<string[]>([]);
  const [customerId, setCustomerId] = React.useState(defaultCustomerId);
  const [dueLocal, setDueLocal] = React.useState("");
  const [priority, setPriority] = React.useState<TaskRow["priority"]>("medium");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  function toggleSupporter(id: string) {
    setSupporterIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    const dueIso = dueLocal ? new Date(dueLocal).toISOString() : null;
    const res = await createTaskAction({
      title,
      description,
      ownerId,
      supportingEmployeeIds: supporterIds,
      dueAt: dueIso,
      priority,
      status: "todo",
      entityType: customerId ? "customer" : "internal",
      entityId: customerId || null,
      customerId: customerId || null,
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    const ownerObj = employees.find((emp) => emp.id === ownerId) ?? null;
    const custObj = customers.find((c) => c.id === customerId) ?? null;
    const nowIsoStr = new Date().toISOString();
    const optimistic: TaskView = {
      id: res.data.id,
      company_id: "",
      title,
      description: description || null,
      owner_id: ownerId,
      due_at: dueIso,
      priority,
      status: "todo",
      entity_type: customerId ? "customer" : "internal",
      entity_id: customerId || null,
      customer_id: customerId || null,
      completed_at: null,
      created_by: currentEmployeeId,
      updated_by: currentEmployeeId,
      created_at: nowIsoStr,
      updated_at: nowIsoStr,
      deleted_at: null,
      owner: ownerObj
        ? {
            id: ownerObj.id,
            full_name: ownerObj.full_name,
            designation: ownerObj.designation,
          }
        : null,
      customer: custObj
        ? {
            id: custObj.id,
            business_name: custObj.business_name,
            customer_code: custObj.customer_code,
          }
        : null,
      supporters: supporterIds
        .map((sid) => employees.find((emp) => emp.id === sid))
        .filter((emp): emp is EmployeeDirectoryItem => Boolean(emp))
        .map((emp) => ({
          employee: { id: emp.id, full_name: emp.full_name },
        })),
    };
    setTitle("");
    setDescription("");
    setSupporterIds([]);
    onSaved(optimistic);
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New Operational Task"
      description="Tasks with a due date automatically show on Central Calendar."
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <FormAlert message={error} />

        <FormSection title="1. Task & Deadline">
          <FormChipGroup
            label="Common Printing Ops Tasks"
            items={TASK_PRESET_CHIPS}
            selectedValue={title}
            onSelect={setTitle}
          />
          <FormField label="Task Title" required>
            <Input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Confirm 3-phase power readiness before DTF install"
            />
          </FormField>

          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Due Date & Time">
              <Input
                type="datetime-local"
                value={dueLocal}
                onChange={(e) => setDueLocal(e.target.value)}
              />
            </FormField>
            <FormField label="Priority">
              <Select
                value={priority}
                onChange={(e) =>
                  setPriority(e.target.value as TaskRow["priority"])
                }
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </Select>
            </FormField>
          </div>

          <FormChipGroup
            label="Quick Due Preset"
            items={[
              {
                label: "Today 6:00 PM",
                value: getRelativeDatePreset(0, 18, 0).dateTime,
              },
              {
                label: "Tomorrow 11:00 AM",
                value: getRelativeDatePreset(1, 11, 0).dateTime,
              },
              {
                label: "+3 Days",
                value: getRelativeDatePreset(3, 18, 0).dateTime,
              },
              {
                label: "+1 Week",
                value: getRelativeDatePreset(7, 11, 0).dateTime,
              },
            ]}
            selectedValue={dueLocal}
            onSelect={setDueLocal}
          />
        </FormSection>

        <FormSection title="2. Owner, Collaborators & Customer">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Owner" required>
              <Select
                value={ownerId}
                onChange={(e) => setOwnerId(e.target.value)}
              >
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.full_name}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Linked Customer">
              <Select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
              >
                <option value="">Internal Activity</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.business_name}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-text-secondary">
              Supporting Employees
            </label>
            <div className="flex flex-wrap gap-1.5">
              {employees
                .filter((e) => e.id !== ownerId)
                .map((emp) => {
                  const selected = supporterIds.includes(emp.id);
                  return (
                    <button
                      key={emp.id}
                      type="button"
                      onClick={() => toggleSupporter(emp.id)}
                      className={`min-h-10 rounded-full border px-3 py-1 text-xs font-medium cursor-pointer sm:min-h-8 ${
                        selected
                          ? "border-brand-accent bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                          : "border-border-default bg-surface text-text-secondary hover:bg-subtle"
                      }`}
                    >
                      {emp.full_name}
                    </button>
                  );
                })}
            </div>
          </div>

          <FormField label="Instructions / Notes">
            <Textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Machine model, delivery requirements, or preparation notes..."
            />
          </FormField>
        </FormSection>

        <FormFooter
          onCancel={onClose}
          saving={saving}
          savingLabel="Creating..."
          submitLabel="Create Task"
        />
      </form>
    </Dialog>
  );
}

function TaskDetailDialog({
  task,
  employees,
  customers,
  canEdit,
  onClose,
  onChanged,
}: {
  task: TaskView;
  employees: EmployeeDirectoryItem[];
  customers: CustomerListItem[];
  canEdit: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [status, setStatus] = React.useState(task.status);
  const [ownerId, setOwnerId] = React.useState(task.owner_id);
  const [priority, setPriority] = React.useState(task.priority);
  const [saving, setSaving] = React.useState(false);

  const [comments, setComments] = React.useState<CommentWithAuthor[]>([]);
  const [attachments, setAttachments] = React.useState<
    Array<AttachmentRow & { signedUrl: string | null }>
  >([]);
  const [commentBody, setCommentBody] = React.useState("");
  const [postingComment, setPostingComment] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    fetch(`/api/tasks/${task.id}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setComments(data.comments ?? []);
        setAttachments(data.attachments ?? []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [task.id]);

  async function handleSaveUpdate() {
    setSaving(true);
    const res = await updateTaskAction({
      taskId: task.id,
      title: task.title,
      description: task.description ?? "",
      ownerId,
      supportingEmployeeIds: task.supporters
        .map((s) => s.employee?.id)
        .filter(Boolean) as string[],
      dueAt: task.due_at,
      priority,
      status,
      entityType: task.entity_type,
      entityId: task.entity_id,
      customerId: task.customer_id,
    });
    setSaving(false);
    if (res.ok) onChanged();
  }

  async function handleAddComment(e: React.FormEvent) {
    e.preventDefault();
    if (!commentBody.trim()) return;
    setPostingComment(true);
    const res = await addTaskCommentAction({
      taskId: task.id,
      body: commentBody,
      customerId: task.customer_id,
    });
    setPostingComment(false);
    if (res.ok) {
      setCommentBody("");
      const detailRes = await fetch(`/api/tasks/${task.id}`);
      if (detailRes.ok) {
        const data = await detailRes.json();
        setComments(data.comments ?? []);
      }
    }
  }

  const customerName =
    task.customer?.business_name ??
    customers.find((c) => c.id === task.customer_id)?.business_name ??
    null;

  return (
    <Dialog
      open
      onClose={onClose}
      title={task.title}
      description={customerName ? `Linked to ${customerName}` : "Internal task"}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-5">
        {task.description ? (
          <p className="rounded-md bg-canvas p-3 text-xs text-text-secondary">
            {task.description}
          </p>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium">Status</label>
            <Select
              value={status}
              disabled={!canEdit}
              onChange={(e) => setStatus(e.target.value as TaskRow["status"])}
            >
              <option value="todo">To Do</option>
              <option value="in_progress">In Progress</option>
              <option value="blocked">Blocked</option>
              <option value="done">Done</option>
              <option value="cancelled">Cancelled</option>
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Owner</label>
            <Select
              value={ownerId}
              disabled={!canEdit}
              onChange={(e) => setOwnerId(e.target.value)}
            >
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.full_name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Priority</label>
            <Select
              value={priority}
              disabled={!canEdit}
              onChange={(e) =>
                setPriority(e.target.value as TaskRow["priority"])
              }
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </Select>
          </div>
        </div>

        {canEdit ? (
          <div className="flex justify-end">
            <Button size="sm" onClick={handleSaveUpdate} disabled={saving}>
              {saving ? "Saving..." : "Save Changes"}
            </Button>
          </div>
        ) : null}

        <div className="border-t border-border-default pt-4">
          <h3 className="mb-2 text-xs font-semibold text-text-primary">
            Comments ({comments.length})
          </h3>
          <form onSubmit={handleAddComment} className="mb-3 flex gap-2">
            <Input
              value={commentBody}
              onChange={(e) => setCommentBody(e.target.value)}
              placeholder="Write a task update..."
            />
            <Button
              type="submit"
              size="sm"
              variant="secondary"
              disabled={postingComment || !commentBody.trim()}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Post
            </Button>
          </form>
          <div className="space-y-2">
            {comments.map((c) => (
              <div
                key={c.id}
                className="rounded border border-border-default px-3 py-2 text-xs"
              >
                <div className="flex justify-between text-text-muted">
                  <span className="font-semibold text-text-primary">
                    {c.author?.full_name ?? "Team Member"}
                  </span>
                  <span>{formatDateTime(c.created_at)}</span>
                </div>
                <p className="mt-1 text-text-secondary">{c.body}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="border-t border-border-default pt-4">
          <AttachmentsPanel
            entityType="task"
            entityId={task.id}
            attachments={attachments}
            canUpload={canEdit}
          />
        </div>
      </div>
    </Dialog>
  );
}

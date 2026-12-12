import type { z } from "zod";
import type { AuthContext } from "@/core/auth/context";
import { requirePermission } from "@/core/auth/context";
import { hasPermission } from "@/core/auth/permissions";
import { logActivity } from "@/core/activity/activity-service";
import { writeAuditLog } from "@/core/audit/audit-service";
import { listEntityComments, type CommentWithAuthor } from "@/core/comments/comments-service";
import { createServerSupabaseClient } from "@/core/db/server";
import type { AttachmentRow, TaskRow } from "@/core/db/types";
import { NotFoundError, PermissionError } from "@/core/errors/app-error";
import { listEntityAttachments } from "@/core/files/storage-service";
import { createNotification } from "@/core/notifications/notification-service";
import type { createTaskSchema, updateTaskSchema } from "./schemas";

export interface TaskView extends TaskRow {
  owner: { id: string; full_name: string; designation: string } | null;
  customer: { id: string; business_name: string; customer_code: string } | null;
  supporters: Array<{
    employee: { id: string; full_name: string } | null;
  }>;
}

export async function listTasks(
  ctx: AuthContext,
  options?: {
    scope?: "mine" | "supporting" | "all" | "overdue";
    status?: string;
    priority?: string;
    customerId?: string;
    ownerId?: string;
  }
): Promise<TaskView[]> {
  requirePermission(ctx, "tasks", "view");
  const supabase = await createServerSupabaseClient();

  let query = supabase
    .from("tasks")
    .select(
      `
      *,
      owner:employees!tasks_owner_id_fkey (id, full_name, designation),
      customer:customers!tasks_customer_id_fkey (id, business_name, customer_code),
      supporters:task_supporters (
        employee:employees!task_supporters_employee_id_fkey (id, full_name)
      )
    `
    )
    .eq("company_id", ctx.company.id)
    .is("deleted_at", null)
    .order("due_at", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false });

  if (options?.status && options.status !== "all") {
    query = query.eq("status", options.status);
  }
  if (options?.priority && options.priority !== "all") {
    query = query.eq("priority", options.priority);
  }
  if (options?.customerId) {
    query = query.eq("customer_id", options.customerId);
  }
  if (options?.ownerId && options.ownerId !== "all") {
    query = query.eq("owner_id", options.ownerId);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Failed to fetch tasks: ${error.message}`);
  }

  let tasks = (data ?? []) as unknown as TaskView[];
  const nowMs = Date.now();

  if (options?.scope === "mine") {
    tasks = tasks.filter(
      (t) =>
        t.owner_id === ctx.employee.id ||
        t.supporters.some((s) => s.employee?.id === ctx.employee.id)
    );
  } else if (options?.scope === "supporting") {
    tasks = tasks.filter((t) =>
      t.supporters.some((s) => s.employee?.id === ctx.employee.id)
    );
  } else if (options?.scope === "overdue") {
    tasks = tasks.filter(
      (t) =>
        t.due_at &&
        new Date(t.due_at).getTime() < nowMs &&
        t.status !== "done" &&
        t.status !== "cancelled"
    );
  }

  return tasks;
}

export async function getTaskDetail(
  ctx: AuthContext,
  taskId: string
): Promise<{
  task: TaskView;
  comments: CommentWithAuthor[];
  attachments: Array<AttachmentRow & { signedUrl: string | null }>;
}> {
  requirePermission(ctx, "tasks", "view");
  const supabase = await createServerSupabaseClient();

  const { data: task, error } = await supabase
    .from("tasks")
    .select(
      `
      *,
      owner:employees!tasks_owner_id_fkey (id, full_name, designation),
      customer:customers!tasks_customer_id_fkey (id, business_name, customer_code),
      supporters:task_supporters (
        employee:employees!task_supporters_employee_id_fkey (id, full_name)
      )
    `
    )
    .eq("id", taskId)
    .eq("company_id", ctx.company.id)
    .is("deleted_at", null)
    .maybeSingle();

  if (error || !task) {
    throw new NotFoundError("Task");
  }

  const [comments, attachments] = await Promise.all([
    listEntityComments(ctx.company.id, "task", taskId),
    listEntityAttachments(ctx.company.id, "task", taskId),
  ]);

  return {
    task: task as unknown as TaskView,
    comments,
    attachments,
  };
}

export async function createTask(
  ctx: AuthContext,
  input: z.infer<typeof createTaskSchema>
): Promise<TaskRow> {
  requirePermission(ctx, "tasks", "create");

  const resolvedCustomerId =
    input.entityType === "customer"
      ? (input.entityId ?? input.customerId ?? null)
      : (input.customerId ?? null);

  const supporterIds = Array.from(
    new Set(input.supportingEmployeeIds.filter((id) => id !== input.ownerId))
  );

  const supabase = await createServerSupabaseClient();
  const { data: created, error } = await supabase
    .from("tasks")
    .insert({
      company_id: ctx.company.id,
      title: input.title,
      description: input.description || null,
      owner_id: input.ownerId,
      due_at: input.dueAt ?? null,
      priority: input.priority,
      status: input.status,
      entity_type: input.entityType,
      entity_id: input.entityId ?? resolvedCustomerId,
      customer_id: resolvedCustomerId,
      completed_at: input.status === "done" ? new Date().toISOString() : null,
      created_by: ctx.employee.id,
      updated_by: ctx.employee.id,
    })
    .select("*")
    .single<TaskRow>();

  if (error || !created) {
    throw new Error(`Failed to create task: ${error?.message ?? "Unknown error"}`);
  }

  if (supporterIds.length > 0) {
    await supabase.from("task_supporters").insert(
      supporterIds.map((employeeId) => ({
        task_id: created.id,
        employee_id: employeeId,
      }))
    );
  }

  const recipients = Array.from(
    new Set([input.ownerId, ...supporterIds].filter((id) => id !== ctx.employee.id))
  );

  await Promise.all([
    ...recipients.map((empId) =>
      createNotification({
        companyId: ctx.company.id,
        recipientEmployeeId: empId,
        type: "task_assigned",
        title: `Task Assigned: ${created.title}`,
        body: `${ctx.employee.full_name} assigned a task to you.`,
        entityType: "task",
        entityId: created.id,
        actionUrl: `/tasks?task=${created.id}`,
      })
    ),
    logActivity(ctx, {
      action: "task.created",
      summary: `Created task "${created.title}"`,
      entityType: "task",
      entityId: created.id,
      customerId: created.customer_id,
    }),
    writeAuditLog(ctx, {
      action: "task.created",
      entityType: "task",
      entityId: created.id,
      newValues: {
        title: created.title,
        owner_id: created.owner_id,
        entity_type: created.entity_type,
      },
    }),
  ]);

  return created;
}

export async function updateTask(
  ctx: AuthContext,
  input: z.infer<typeof updateTaskSchema>
): Promise<TaskRow> {
  const supabase = await createServerSupabaseClient();
  const { data: existing } = await supabase
    .from("tasks")
    .select("*")
    .eq("id", input.taskId)
    .eq("company_id", ctx.company.id)
    .is("deleted_at", null)
    .maybeSingle<TaskRow>();

  if (!existing) {
    throw new NotFoundError("Task");
  }

  if (
    existing.owner_id !== ctx.employee.id &&
    !hasPermission(ctx.permissions, "tasks", "edit")
  ) {
    throw new PermissionError("tasks", "edit");
  }

  const resolvedCustomerId =
    input.entityType === "customer"
      ? (input.entityId ?? input.customerId ?? null)
      : (input.customerId ?? null);

  const supporterIds = Array.from(
    new Set(input.supportingEmployeeIds.filter((id) => id !== input.ownerId))
  );

  const { data: updated, error } = await supabase
    .from("tasks")
    .update({
      title: input.title,
      description: input.description || null,
      owner_id: input.ownerId,
      due_at: input.dueAt ?? null,
      priority: input.priority,
      status: input.status,
      entity_type: input.entityType,
      entity_id: input.entityId ?? resolvedCustomerId,
      customer_id: resolvedCustomerId,
      completed_at:
        input.status === "done"
          ? (existing.completed_at ?? new Date().toISOString())
          : null,
      updated_by: ctx.employee.id,
    })
    .eq("id", existing.id)
    .eq("company_id", ctx.company.id)
    .select("*")
    .single<TaskRow>();

  if (error || !updated) {
    throw new Error(`Failed to update task: ${error?.message ?? "Unknown error"}`);
  }

  if (hasPermission(ctx.permissions, "tasks", "edit")) {
    await supabase.from("task_supporters").delete().eq("task_id", updated.id);
    if (supporterIds.length > 0) {
      await supabase.from("task_supporters").insert(
        supporterIds.map((employeeId) => ({
          task_id: updated.id,
          employee_id: employeeId,
        }))
      );
    }
  }

  if (existing.status !== "done" && updated.status === "done") {
    await logActivity(ctx, {
      action: "task.completed",
      summary: `Completed task "${updated.title}"`,
      entityType: "task",
      entityId: updated.id,
      customerId: updated.customer_id,
    });
  }

  return updated;
}

export async function setTaskStatus(
  ctx: AuthContext,
  taskId: string,
  status: TaskRow["status"]
): Promise<TaskRow> {
  const supabase = await createServerSupabaseClient();
  const { data: existing } = await supabase
    .from("tasks")
    .select("*")
    .eq("id", taskId)
    .eq("company_id", ctx.company.id)
    .is("deleted_at", null)
    .maybeSingle<TaskRow>();

  if (!existing) throw new NotFoundError("Task");

  if (
    existing.owner_id !== ctx.employee.id &&
    !hasPermission(ctx.permissions, "tasks", "edit")
  ) {
    throw new PermissionError("tasks", "edit");
  }

  const { data: updated, error } = await supabase
    .from("tasks")
    .update({
      status,
      completed_at: status === "done" ? new Date().toISOString() : null,
      updated_by: ctx.employee.id,
    })
    .eq("id", taskId)
    .eq("company_id", ctx.company.id)
    .select("*")
    .single<TaskRow>();

  if (error || !updated) {
    throw new Error(`Failed to update task status: ${error?.message ?? "Unknown error"}`);
  }

  if (existing.status !== status) {
    await logActivity(ctx, {
      action: status === "done" ? "task.completed" : "task.status_changed",
      summary: `Marked task "${updated.title}" as ${status.replace("_", " ")}`,
      entityType: "task",
      entityId: updated.id,
      customerId: updated.customer_id,
    });
  }

  return updated;
}

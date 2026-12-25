"use server";

import { revalidatePath } from "next/cache";
import { requireActionAuthContext, requirePermission } from "@/core/auth/context";
import { addEntityComment } from "@/core/comments/comments-service";
import type { TaskRow } from "@/core/db/types";
import { toActionError, type ActionResult } from "@/core/errors/app-error";
import { createTaskSchema, updateTaskSchema } from "./schemas";
import { createTask, setTaskStatus, updateTask } from "./service";

export async function createTaskAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = createTaskSchema.parse(raw);
    const created = await createTask(ctx, parsed);
    revalidatePath("/tasks");
    revalidatePath("/calendar");
    revalidatePath("/");
    if (created.customer_id) {
      revalidatePath(`/customers/${created.customer_id}`);
    }
    return { ok: true, data: { id: created.id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function updateTaskAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = updateTaskSchema.parse(raw);
    const updated = await updateTask(ctx, parsed);
    revalidatePath("/tasks");
    revalidatePath("/calendar");
    revalidatePath("/");
    if (updated.customer_id) {
      revalidatePath(`/customers/${updated.customer_id}`);
    }
    return { ok: true, data: { id: updated.id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function setTaskStatusAction(
  taskId: string,
  status: TaskRow["status"]
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const updated = await setTaskStatus(ctx, taskId, status);
    revalidatePath("/tasks");
    revalidatePath("/calendar");
    revalidatePath("/");
    if (updated.customer_id) {
      revalidatePath(`/customers/${updated.customer_id}`);
    }
    return { ok: true, data: { id: updated.id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function addTaskCommentAction(input: {
  taskId: string;
  body: string;
  customerId?: string | null;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    requirePermission(ctx, "tasks", "view");
    const comment = await addEntityComment(ctx, {
      entityType: "task",
      entityId: input.taskId,
      body: input.body,
      isInternal: true,
      customerId: input.customerId ?? null,
    });
    revalidatePath("/tasks");
    return { ok: true, data: { id: comment.id } };
  } catch (err) {
    return toActionError(err);
  }
}

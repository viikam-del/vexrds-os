"use server";

import { revalidatePath } from "next/cache";
import { requireActionAuthContext } from "@/core/auth/context";
import { toActionError, type ActionResult } from "@/core/errors/app-error";
import { createApprovalRequestSchema, decideApprovalSchema } from "./schemas";
import { createApprovalRequest, decideApprovalRequest } from "./service";

export async function createApprovalRequestAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = createApprovalRequestSchema.parse(raw);
    const created = await createApprovalRequest(ctx, parsed);
    revalidatePath("/management");
    revalidatePath("/management/approvals");
    revalidatePath("/calendar");
    revalidatePath("/");
    return { ok: true, data: { id: created.id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function decideApprovalRequestAction(
  raw: unknown
): Promise<ActionResult<{ id: string; status: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = decideApprovalSchema.parse(raw);
    const updated = await decideApprovalRequest(ctx, parsed);
    revalidatePath("/management");
    revalidatePath("/management/approvals");
    revalidatePath("/calendar");
    revalidatePath("/");
    return { ok: true, data: { id: updated.id, status: updated.status } };
  } catch (err) {
    return toActionError(err);
  }
}

"use server";

import { revalidatePath } from "next/cache";
import { requireActionAuthContext, requirePermission } from "@/core/auth/context";
import { toActionError, type ActionResult } from "@/core/errors/app-error";
import {
  convertLeadSchema,
  createFollowUpSchema,
  createInteractionSchema,
  createLeadSchema,
  createSalesQuoteSchema,
  moveOpportunityStageSchema,
  opportunitySchema,
  setLeadStatusSchema,
  updateLeadSchema,
  updateSalesQuoteStatusSchema,
  wonDealHandoffSchema,
} from "./schemas";
import {
  createSalesQuote,
  updateSalesQuoteStatus,
  type SalesQuoteView,
} from "./quotes-service";
import {
  completeFollowUp,
  convertLeadToOpportunity,
  createFollowUp,
  createLead,
  createOpportunity,
  logInteraction,
  moveOpportunityStage,
  setLeadStatus,
  snoozeFollowUp,
  updateLead,
  updateOpportunity,
  wonDealHandoff,
} from "./service";

function revalidateCrmPaths(customerId?: string | null) {
  revalidatePath("/crm");
  revalidatePath("/crm/leads");
  revalidatePath("/crm/pipeline");
  revalidatePath("/crm/follow-ups");
  revalidatePath("/customers");
  revalidatePath("/calendar");
  revalidatePath("/");
  if (customerId) {
    revalidatePath(`/customers/${customerId}`);
  }
}

export async function createLeadAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = createLeadSchema.parse(raw);
    const created = await createLead(ctx, parsed);
    revalidateCrmPaths();
    return { ok: true, data: { id: created.id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function updateLeadAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = updateLeadSchema.parse(raw);
    const updated = await updateLead(ctx, parsed);
    revalidateCrmPaths();
    return { ok: true, data: { id: updated.id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function setLeadStatusAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = setLeadStatusSchema.parse(raw);
    const updated = await setLeadStatus(ctx, parsed);
    revalidateCrmPaths();
    return { ok: true, data: { id: updated.id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function convertLeadAction(
  raw: unknown
): Promise<ActionResult<{ customerId: string | null; opportunityId: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = convertLeadSchema.parse(raw);
    const res = await convertLeadToOpportunity(ctx, parsed);
    revalidateCrmPaths(res.customerId);
    revalidatePath("/customers");
    return { ok: true, data: res };
  } catch (err) {
    return toActionError(err);
  }
}

export async function createOpportunityAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = opportunitySchema.parse(raw);
    const created = await createOpportunity(ctx, parsed);
    revalidateCrmPaths(created.customer_id);
    return { ok: true, data: { id: created.id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function updateOpportunityAction(
  opportunityId: string,
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = opportunitySchema.parse(raw);
    const updated = await updateOpportunity(ctx, opportunityId, parsed);
    revalidateCrmPaths(updated.customer_id);
    return { ok: true, data: { id: updated.id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function moveOpportunityStageAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = moveOpportunityStageSchema.parse(raw);
    const updated = await moveOpportunityStage(ctx, parsed);
    revalidateCrmPaths(updated.customer_id);
    return { ok: true, data: { id: updated.id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function logInteractionAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    requirePermission(ctx, "crm", "create");
    const parsed = createInteractionSchema.parse(raw);
    const created = await logInteraction(ctx, parsed);
    revalidateCrmPaths(created.customer_id);
    return { ok: true, data: { id: created.id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function createFollowUpAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = createFollowUpSchema.parse(raw);
    const created = await createFollowUp(ctx, parsed);
    revalidateCrmPaths(created.customer_id);
    return { ok: true, data: { id: created.id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function setFollowUpStatusAction(
  followUpId: string,
  status: "completed" | "pending" | "cancelled"
): Promise<ActionResult<void>> {
  try {
    const ctx = await requireActionAuthContext();
    await completeFollowUp(ctx, followUpId, status);
    revalidateCrmPaths();
    return { ok: true, data: undefined };
  } catch (err) {
    return toActionError(err);
  }
}

export async function snoozeFollowUpAction(
  followUpId: string,
  daysToAdd: number
): Promise<ActionResult<{ dueAt: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const safeDays = Math.min(90, Math.max(1, Math.round(daysToAdd)));
    const nextDue = new Date(Date.now() + safeDays * 24 * 60 * 60 * 1000);
    nextDue.setHours(10, 0, 0, 0);
    const res = await snoozeFollowUp(ctx, followUpId, nextDue.toISOString());
    revalidateCrmPaths();
    return { ok: true, data: res };
  } catch (err) {
    return toActionError(err);
  }
}

export async function wonDealHandoffAction(
  raw: unknown
): Promise<
  ActionResult<{
    machineId: string;
    machineCode: string;
    ticketId: string;
    ticketNumber: string;
  }>
> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = wonDealHandoffSchema.parse(raw);
    const result = await wonDealHandoff(ctx, parsed);
    revalidateCrmPaths();
    revalidatePath("/machines");
    revalidatePath("/service/tickets");
    revalidatePath("/service/dispatch");
    return { ok: true, data: result };
  } catch (err) {
    return toActionError(err);
  }
}

export async function createSalesQuoteAction(
  raw: unknown
): Promise<ActionResult<SalesQuoteView>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = createSalesQuoteSchema.parse(raw);
    const quote = await createSalesQuote(ctx, parsed);
    revalidateCrmPaths(quote.customer_id);
    return { ok: true, data: quote };
  } catch (err) {
    return toActionError(err);
  }
}

export async function updateSalesQuoteStatusAction(
  raw: unknown
): Promise<ActionResult<{ id: string; status: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = updateSalesQuoteStatusSchema.parse(raw);
    const updated = await updateSalesQuoteStatus(ctx, parsed);
    revalidateCrmPaths(updated.customer_id);
    return { ok: true, data: { id: updated.id, status: updated.status } };
  } catch (err) {
    return toActionError(err);
  }
}

"use server";

import { revalidatePath } from "next/cache";
import { requireActionAuthContext, requirePermission } from "@/core/auth/context";
import { addEntityComment } from "@/core/comments/comments-service";
import { toActionError, type ActionResult } from "@/core/errors/app-error";
import {
  addVisitPartSchema,
  createTicketSchema,
  dispatchVisitSchema,
  generateReportSchema,
  updateVisitFieldSchema,
} from "./schemas";
import {
  addVisitPartUsed,
  createServiceTicket,
  dispatchServiceVisit,
  generateAndArchiveServiceReport,
  getDispatchSuggestions,
  updateVisitFieldProgress,
} from "./service";

function revalidateServicePaths(customerId?: string | null) {
  revalidatePath("/service");
  revalidatePath("/service/tickets");
  revalidatePath("/service/dispatch");
  revalidatePath("/service/my-day");
  revalidatePath("/calendar");
  revalidatePath("/");
  if (customerId) {
    revalidatePath(`/customers/${customerId}`);
  }
}

export async function createServiceTicketAction(
  raw: unknown
): Promise<ActionResult<{ id: string; ticketNumber: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = createTicketSchema.parse(raw);
    const created = await createServiceTicket(ctx, parsed);
    revalidateServicePaths(created.customer_id);
    return {
      ok: true,
      data: { id: created.id, ticketNumber: created.ticket_number },
    };
  } catch (err) {
    return toActionError(err);
  }
}

export async function getDispatchSuggestionsAction(input: {
  ticketId: string;
  scheduledStartAt: string;
  scheduledEndAt: string;
}) {
  try {
    const ctx = await requireActionAuthContext();
    const suggestions = await getDispatchSuggestions(ctx, input);
    return { ok: true as const, data: suggestions };
  } catch (err) {
    return toActionError(err);
  }
}

export async function dispatchServiceVisitAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = dispatchVisitSchema.parse(raw);
    const visit = await dispatchServiceVisit(ctx, parsed);
    revalidateServicePaths();
    return { ok: true, data: { id: visit.id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function updateVisitFieldAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = updateVisitFieldSchema.parse(raw);
    const visit = await updateVisitFieldProgress(ctx, parsed);
    revalidateServicePaths();
    return { ok: true, data: { id: visit.id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function addVisitPartAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = addVisitPartSchema.parse(raw);
    const part = await addVisitPartUsed(ctx, parsed);
    revalidateServicePaths();
    return { ok: true, data: { id: part.id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function generateServiceReportAction(
  raw: unknown
): Promise<ActionResult<{ reportId: string; reportNumber: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = generateReportSchema.parse(raw);
    const res = await generateAndArchiveServiceReport(ctx, parsed);
    revalidateServicePaths();
    return {
      ok: true,
      data: {
        reportId: res.report.id,
        reportNumber: res.report.report_number,
      },
    };
  } catch (err) {
    return toActionError(err);
  }
}

export async function addTicketCommentAction(input: {
  ticketId: string;
  body: string;
  customerId?: string | null;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    requirePermission(ctx, "service", "view");
    const comment = await addEntityComment(ctx, {
      entityType: "service_ticket",
      entityId: input.ticketId,
      body: input.body,
      isInternal: true,
      customerId: input.customerId ?? null,
    });
    revalidateServicePaths(input.customerId);
    return { ok: true, data: { id: comment.id } };
  } catch (err) {
    return toActionError(err);
  }
}

"use server";

import { revalidatePath } from "next/cache";
import { requireActionAuthContext, requirePermission } from "@/core/auth/context";
import { addEntityComment } from "@/core/comments/comments-service";
import { toActionError, type ActionResult } from "@/core/errors/app-error";
import {
  addVisitPartSchema,
  createShareLinkSchema,
  createTicketSchema,
  dispatchVisitSchema,
  generateReportSchema,
  updateVisitFieldSchema,
} from "./schemas";
import {
  addVisitPartUsed,
  createCustomerShareLink,
  createServiceTicket,
  dispatchServiceVisit,
  generateAndArchiveServiceReport,
  getDispatchSuggestions,
  rescheduleServiceVisit,
  updateVisitFieldProgress,
} from "./service";

function revalidateServicePaths(customerId?: string | null) {
  revalidatePath("/service");
  revalidatePath("/service/tickets");
  revalidatePath("/service/dispatch");
  revalidatePath("/service/my-day");
  revalidatePath("/calendar");
  revalidatePath("/catalog");
  revalidatePath("/machines");
  revalidatePath("/intelligence/predictive");
  revalidatePath("/management");
  revalidatePath("/");
  if (customerId) {
    revalidatePath(`/customers/${customerId}`);
  }
}

export async function createServiceTicketAction(
  raw: unknown
): Promise<ActionResult<{ id: string; ticketNumber: string; reportedAt: string; companyId: string; createdBy: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = createTicketSchema.parse(raw);
    const created = await createServiceTicket(ctx, parsed);
    revalidateServicePaths(created.customer_id);
    return {
      ok: true,
      data: {
        id: created.id,
        ticketNumber: created.ticket_number,
        reportedAt: created.reported_at,
        companyId: created.company_id,
        createdBy: created.created_by ?? ctx.employee.id,
      },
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

export async function rescheduleServiceVisitAction(input: {
  visitId: string;
  leadEngineerId: string;
  supportingEngineerIds: string[];
  scheduledStartAt: string;
  scheduledEndAt: string;
  conflictOverrideReason?: string;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const visit = await rescheduleServiceVisit(ctx, input);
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

export async function createCustomerShareLinkAction(
  raw: unknown
): Promise<ActionResult<{ token: string; sharePath: string; whatsappUrl: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = createShareLinkSchema.parse(raw);
    const created = await createCustomerShareLink(ctx, parsed);
    const appUrl =
      process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || "http://localhost:3000";
    const fullUrl = `${appUrl}${created.sharePath}`;
    const whatsappText = encodeURIComponent(
      `Hello, please find your ${ctx.company.name} service report & status link here: ${fullUrl}`
    );
    return {
      ok: true,
      data: {
        token: created.link.token,
        sharePath: created.sharePath,
        whatsappUrl: `https://wa.me/?text=${whatsappText}`,
      },
    };
  } catch (err) {
    return toActionError(err);
  }
}

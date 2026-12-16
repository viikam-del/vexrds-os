import type { z } from "zod";
import type { AuthContext } from "@/core/auth/context";
import { requirePermission } from "@/core/auth/context";
import { hasPermission } from "@/core/auth/permissions";
import { logActivity } from "@/core/activity/activity-service";
import { writeAuditLog } from "@/core/audit/audit-service";
import { createServerSupabaseClient } from "@/core/db/server";
import type { ApprovalRequestRow } from "@/core/db/types";
import {
  NotFoundError,
  PermissionError,
  ValidationError,
} from "@/core/errors/app-error";
import { createNotification } from "@/core/notifications/notification-service";
import type { createApprovalRequestSchema, decideApprovalSchema } from "./schemas";

export interface ApprovalRequestView extends ApprovalRequestRow {
  requester: { id: string; full_name: string; designation: string } | null;
  approver: { id: string; full_name: string; designation: string } | null;
}

export async function listApprovalRequests(
  ctx: AuthContext,
  statusFilter?: string
): Promise<ApprovalRequestView[]> {
  const supabase = await createServerSupabaseClient();
  const canApprove = hasPermission(ctx.permissions, "admin", "approve");
  const canViewAnalytics = hasPermission(ctx.permissions, "analytics", "view");

  let query = supabase
    .from("approval_requests")
    .select(
      `
      *,
      requester:employees!approval_requests_requested_by_fkey (id, full_name, designation),
      approver:employees!approval_requests_approver_id_fkey (id, full_name, designation)
    `
    )
    .eq("company_id", ctx.company.id)
    .order("created_at", { ascending: false });

  if (!canApprove && !canViewAnalytics) {
    query = query.eq("requested_by", ctx.employee.id);
  }
  if (statusFilter && statusFilter !== "all") {
    query = query.eq("status", statusFilter);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Failed to load approval requests: ${error.message}`);
  }
  return (data ?? []) as unknown as ApprovalRequestView[];
}

export async function createApprovalRequest(
  ctx: AuthContext,
  input: z.infer<typeof createApprovalRequestSchema>
): Promise<ApprovalRequestRow> {
  const supabase = await createServerSupabaseClient();

  const { data, error } = await supabase
    .from("approval_requests")
    .insert({
      company_id: ctx.company.id,
      request_type: input.requestType,
      entity_type: input.entityType,
      entity_id: input.entityId,
      requested_by: ctx.employee.id,
      payload: input.payload,
      reason: input.reason,
      status: "pending",
    })
    .select("*")
    .single<ApprovalRequestRow>();

  if (error || !data) {
    throw new Error(`Failed to submit approval request: ${error?.message ?? "Unknown error"}`);
  }

  // Discover active approvers via SECURITY INVOKER RPC (no service role key needed)
  const { data: rpcApprovers } = await supabase.rpc("list_company_approver_ids");
  const approverIds = new Set<string>(
    ((rpcApprovers ?? []) as string[]).filter((id) => id !== ctx.employee.id)
  );

  await Promise.all([
    ...Array.from(approverIds).map((empId) =>
      createNotification({
        companyId: ctx.company.id,
        recipientEmployeeId: empId,
        type: "approval_requested",
        title: `Approval Needed: ${input.requestType.replace(/_/g, " ")}`,
        body: `${ctx.employee.full_name}: ${input.reason}`,
        entityType: "approval_request",
        entityId: data.id,
      })
    ),
    logActivity(ctx, {
      action: "requested_approval",
      entityType: input.entityType,
      entityId: input.entityId,
      summary: `Submitted ${input.requestType.replace(/_/g, " ")} approval request`,
    }),
    writeAuditLog(ctx, {
      action: "create",
      entityType: "approval_request",
      entityId: data.id,
      newValues: {
        request_type: input.requestType,
        entity_type: input.entityType,
        reason: input.reason,
      },
    }),
  ]);

  return data;
}

export async function decideApprovalRequest(
  ctx: AuthContext,
  input: z.infer<typeof decideApprovalSchema>
): Promise<ApprovalRequestRow> {
  const supabase = await createServerSupabaseClient();

  const { data: existing } = await supabase
    .from("approval_requests")
    .select("*")
    .eq("company_id", ctx.company.id)
    .eq("id", input.id)
    .maybeSingle<ApprovalRequestRow>();

  if (!existing) {
    throw new NotFoundError("Approval request");
  }

  if (existing.status !== "pending") {
    throw new ValidationError(
      `This approval request has already been ${existing.status}.`
    );
  }

  if (input.decision === "cancelled") {
    if (
      existing.requested_by !== ctx.employee.id &&
      !hasPermission(ctx.permissions, "admin", "approve")
    ) {
      throw new PermissionError("admin", "approve");
    }
  } else {
    requirePermission(ctx, "admin", "approve");
  }

  const nowIso = new Date().toISOString();
  const { data: updated, error } = await supabase
    .from("approval_requests")
    .update({
      status: input.decision,
      approver_id: ctx.employee.id,
      decision_note: input.decisionNote || null,
      decided_at: nowIso,
    })
    .eq("company_id", ctx.company.id)
    .eq("id", existing.id)
    .eq("status", "pending")
    .select("*")
    .single<ApprovalRequestRow>();

  if (error || !updated) {
    throw new Error(`Failed to update approval request: ${error?.message ?? "Unknown error"}`);
  }

  let notificationActionUrl: string | null = null;

  if (
    existing.request_type === "conflict_override" &&
    input.decision === "approved" &&
    typeof existing.payload?.startAt === "string" &&
    typeof existing.payload?.endAt === "string" &&
    typeof existing.payload?.primaryEmployeeId === "string"
  ) {
    const { data: alreadyCreated } = await supabase
      .from("calendar_events")
      .select("id")
      .eq("company_id", ctx.company.id)
      .eq("id", existing.entity_id)
      .maybeSingle();

    if (!alreadyCreated) {
      const supportingIds = Array.isArray(existing.payload?.supportingIds)
        ? (existing.payload.supportingIds as unknown[]).filter(
            (id): id is string =>
              typeof id === "string" &&
              id !== existing.payload.primaryEmployeeId
          )
        : [];
      const eventTitle =
        typeof existing.payload?.title === "string" &&
        existing.payload.title.trim()
          ? existing.payload.title.trim()
          : "Approved Schedule Event";
      const priority =
        typeof existing.payload?.priority === "string" &&
        ["low", "medium", "high", "urgent"].includes(existing.payload.priority)
          ? (existing.payload.priority as "low" | "medium" | "high" | "urgent")
          : "medium";
      const reminderMinutes =
        typeof existing.payload?.reminderMinutes === "number" &&
        Number.isFinite(existing.payload.reminderMinutes)
          ? existing.payload.reminderMinutes
          : 30;

      const { data: createdEvent } = await supabase
        .from("calendar_events")
        .insert({
          id: existing.entity_id,
          company_id: ctx.company.id,
          title: eventTitle,
          category_code:
            typeof existing.payload?.categoryCode === "string"
              ? existing.payload.categoryCode
              : "sales_meeting",
          module_source: "calendar",
          description:
            typeof existing.payload?.description === "string" &&
            existing.payload.description.trim()
              ? existing.payload.description.trim()
              : null,
          customer_id:
            typeof existing.payload?.customerId === "string" &&
            existing.payload.customerId
              ? existing.payload.customerId
              : null,
          location_text:
            typeof existing.payload?.locationText === "string" &&
            existing.payload.locationText.trim()
              ? existing.payload.locationText.trim()
              : null,
          start_at: existing.payload.startAt,
          end_at: existing.payload.endAt,
          primary_employee_id: existing.payload.primaryEmployeeId,
          priority,
          reminder_minutes: reminderMinutes,
          status: "scheduled",
          conflict_override_reason: existing.reason,
          conflict_overridden_by: ctx.employee.id,
          created_by: existing.requested_by,
          updated_by: ctx.employee.id,
        })
        .select("id")
        .single<{ id: string }>();

      if (createdEvent) {
        notificationActionUrl = `/calendar?event=${createdEvent.id}`;
        await supabase.from("event_participants").insert([
          {
            event_id: createdEvent.id,
            employee_id: existing.payload.primaryEmployeeId,
            role_type: "primary",
            invite_status: "accepted",
            responded_at: nowIso,
          },
          ...supportingIds.map((empId) => ({
            event_id: createdEvent.id,
            employee_id: empId,
            role_type: "supporting",
            invite_status: "pending",
            responded_at: null,
          })),
        ]);
      }
    } else {
      notificationActionUrl = `/calendar?event=${alreadyCreated.id}`;
    }
  }

  await Promise.all([
    existing.requested_by !== ctx.employee.id
      ? createNotification({
          companyId: ctx.company.id,
          recipientEmployeeId: existing.requested_by,
          type: `approval_${input.decision}`,
          title: `Approval ${input.decision}: ${existing.request_type.replace(/_/g, " ")}`,
          body: input.decisionNote || existing.reason,
          entityType: existing.entity_type,
          entityId: existing.entity_id,
          actionUrl: notificationActionUrl,
        })
      : Promise.resolve(),
    logActivity(ctx, {
      action: `approval_${input.decision}`,
      entityType: existing.entity_type,
      entityId: existing.entity_id,
      summary: `${input.decision} ${existing.request_type.replace(/_/g, " ")} request`,
    }),
    writeAuditLog(ctx, {
      action: input.decision,
      entityType: "approval_request",
      entityId: existing.id,
      previousValues: { status: existing.status },
      newValues: { status: updated.status, decision_note: updated.decision_note },
    }),
  ]);

  return updated;
}

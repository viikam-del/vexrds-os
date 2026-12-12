import type { z } from "zod";
import type { AuthContext } from "@/core/auth/context";
import { requirePermission } from "@/core/auth/context";
import { hasPermission } from "@/core/auth/permissions";
import { logActivity } from "@/core/activity/activity-service";
import { writeAuditLog } from "@/core/audit/audit-service";
import { createAdminSupabaseClient, createServerSupabaseClient } from "@/core/db/server";
import type { ApprovalRequestRow } from "@/core/db/types";
import { NotFoundError, PermissionError } from "@/core/errors/app-error";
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

  // Notify managers / reporting manager if configured
  const adminDb = createAdminSupabaseClient();
  const { data: managers } = await adminDb
    .from("employees")
    .select(
      "id, employee_roles!inner(role:roles!inner(role_permissions!inner(permission:permissions!inner(module, action))))"
    )
    .eq("company_id", ctx.company.id)
    .eq("status", "active")
    .is("deleted_at", null);

  const approverIds = new Set<string>();
  for (const row of (managers ?? []) as unknown as Array<{
    id: string;
    employee_roles: Array<{
      role: {
        role_permissions: Array<{
          permission: { module: string; action: string };
        }>;
      };
    }>;
  }>) {
    const canApp = row.employee_roles?.some((er) =>
      er.role?.role_permissions?.some(
        (rp) =>
          rp.permission?.module === "admin" &&
          rp.permission?.action === "approve"
      )
    );
    if (canApp && row.id !== ctx.employee.id) {
      approverIds.add(row.id);
    }
  }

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
    .select("*")
    .single<ApprovalRequestRow>();

  if (error || !updated) {
    throw new Error(`Failed to update approval request: ${error?.message ?? "Unknown error"}`);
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

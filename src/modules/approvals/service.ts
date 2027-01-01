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
import { decideLeaveRequest } from "@/modules/attendance/service";
import type { createApprovalRequestSchema, decideApprovalSchema } from "./schemas";

const ATTENDANCE_APPROVAL_TYPES = [
  "leave_request",
  "attendance_regularization",
] as const;

function mapAttendanceRpcError(
  error: { message: string },
  fallback: string
): Error {
  const msg = error.message || fallback;
  const lower = msg.toLowerCase();
  if (
    lower.includes("permission denied") ||
    lower.includes("cannot approve or reject your own")
  ) {
    return new PermissionError("attendance", "approve");
  }
  if (lower.includes("not found")) {
    return new NotFoundError(fallback);
  }
  return new ValidationError(msg);
}

function buildLeaveFallbackLabel(
  payload: Record<string, unknown>,
  entityId: string
): string {
  const leaveType =
    typeof payload?.leave_type === "string"
      ? payload.leave_type.replace(/_/g, " ")
      : "Leave";
  const startDate =
    typeof payload?.start_date === "string" ? payload.start_date : null;
  const endDate =
    typeof payload?.end_date === "string" ? payload.end_date : null;
  const daysCount =
    typeof payload?.days_count === "number" ? payload.days_count : null;
  const range = startDate
    ? endDate && endDate !== startDate
      ? `${startDate} to ${endDate}`
      : startDate
    : null;
  if (!range && daysCount === null) {
    return `leave request · ${entityId.slice(0, 8)}`;
  }
  return [
    `${leaveType} leave`,
    range,
    daysCount !== null ? `(${daysCount}d)` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

function buildRegularizationLabel(
  payload: Record<string, unknown>,
  entityId: string
): string {
  const attendanceDate =
    typeof payload?.attendance_date === "string"
      ? payload.attendance_date
      : null;
  const requestedStatus =
    typeof payload?.status === "string"
      ? payload.status.replace(/_/g, " ")
      : null;
  if (attendanceDate && requestedStatus) {
    return `${attendanceDate} · ${requestedStatus}`;
  }
  if (attendanceDate) {
    return `Attendance · ${attendanceDate}`;
  }
  return `Attendance regularization · ${entityId.slice(0, 8)}`;
}

export interface ApprovalRequestView extends ApprovalRequestRow {
  requester: { id: string; full_name: string; designation: string } | null;
  approver: { id: string; full_name: string; designation: string } | null;
  entityLabel?: string;
  entityHref?: string | null;
}

export async function listApprovalRequests(
  ctx: AuthContext,
  statusFilter?: string
): Promise<ApprovalRequestView[]> {
  const supabase = await createServerSupabaseClient();
  const canApprove = hasPermission(ctx.permissions, "admin", "approve");
  const canViewAnalytics = hasPermission(ctx.permissions, "analytics", "view");
  const canApproveAttendance = hasPermission(
    ctx.permissions,
    "attendance",
    "approve"
  );
  const canViewAllAttendance =
    hasPermission(ctx.permissions, "attendance", "view_all") ||
    hasPermission(ctx.permissions, "attendance", "manage");
  const hasFullLegacyScope = canApprove || canViewAnalytics;
  const attendanceTypes = ATTENDANCE_APPROVAL_TYPES.join(",");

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

  if (hasFullLegacyScope && canViewAllAttendance) {
    // Full access to both legacy and attendance approval types
  } else if (
    !hasFullLegacyScope &&
    !canApproveAttendance &&
    !canViewAllAttendance
  ) {
    query = query.eq("requested_by", ctx.employee.id);
  } else {
    const orParts = [`requested_by.eq.${ctx.employee.id}`];

    if (hasFullLegacyScope) {
      orParts.push(`request_type.not.in.(${attendanceTypes})`);
    }

    if (canViewAllAttendance) {
      orParts.push(`request_type.in.(${attendanceTypes})`);
    } else if (canApproveAttendance) {
      const { data: teamRows, error: teamErr } = await supabase
        .from("employees")
        .select("id")
        .eq("company_id", ctx.company.id)
        .eq("reporting_manager_id", ctx.employee.id)
        .is("deleted_at", null);

      if (teamErr) {
        throw new Error(`Failed to load direct reports: ${teamErr.message}`);
      }
      const directReportIds = ((teamRows ?? []) as Array<{ id: string }>).map(
        (row) => row.id
      );
      if (directReportIds.length > 0) {
        orParts.push(
          `and(request_type.in.(${attendanceTypes}),requested_by.in.(${directReportIds.join(",")}))`
        );
      }
    }

    if (orParts.length === 1) {
      query = query.eq("requested_by", ctx.employee.id);
    } else {
      query = query.or(orParts.join(","));
    }
  }
  if (statusFilter && statusFilter !== "all") {
    query = query.eq("status", statusFilter);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Failed to load approval requests: ${error.message}`);
  }
  const rows = (data ?? []) as unknown as ApprovalRequestView[];
  if (rows.length === 0) return rows;

  const idsFor = (type: string) =>
    Array.from(
      new Set(rows.filter((r) => r.entity_type === type).map((r) => r.entity_id))
    );

  const ticketIds = idsFor("service_ticket");
  const eventIds = idsFor("calendar_event");
  const oppIds = idsFor("sales_opportunity");
  const custIds = idsFor("customer");
  const empIds = idsFor("employee");
  const leaveIds = idsFor("leave_request");

  const [ticketsRes, eventsRes, oppsRes, custsRes, empsRes, leavesRes] =
    await Promise.all([
      ticketIds.length > 0
        ? supabase
            .from("service_tickets")
            .select("id, ticket_number, problem_description")
            .eq("company_id", ctx.company.id)
            .in("id", ticketIds)
        : Promise.resolve({ data: [] }),
      eventIds.length > 0
        ? supabase
            .from("calendar_events")
            .select("id, title")
            .eq("company_id", ctx.company.id)
            .in("id", eventIds)
        : Promise.resolve({ data: [] }),
      oppIds.length > 0
        ? supabase
            .from("sales_opportunities")
            .select("id, opportunity_code, title")
            .eq("company_id", ctx.company.id)
            .in("id", oppIds)
        : Promise.resolve({ data: [] }),
      custIds.length > 0
        ? supabase
            .from("customers")
            .select("id, customer_code, business_name")
            .eq("company_id", ctx.company.id)
            .in("id", custIds)
        : Promise.resolve({ data: [] }),
      empIds.length > 0
        ? supabase
            .from("employees")
            .select("id, employee_code, full_name")
            .eq("company_id", ctx.company.id)
            .in("id", empIds)
        : Promise.resolve({ data: [] }),
      leaveIds.length > 0
        ? supabase
            .from("leave_requests")
            .select("id, leave_type, start_date, end_date, days_count")
            .eq("company_id", ctx.company.id)
            .in("id", leaveIds)
        : Promise.resolve({ data: [] }),
    ]);

  const ticketMap = new Map(
    (ticketsRes.data ?? []).map((t) => [
      t.id,
      {
        label: `${t.ticket_number} · ${t.problem_description.slice(0, 60)}`,
        href: `/service/tickets?ticket=${t.id}`,
      },
    ])
  );
  const eventMap = new Map(
    (eventsRes.data ?? []).map((e) => [
      e.id,
      { label: e.title, href: `/calendar?event=${e.id}` },
    ])
  );
  const oppMap = new Map(
    (oppsRes.data ?? []).map((o) => [
      o.id,
      {
        label: `${o.opportunity_code} · ${o.title}`,
        href: `/crm/pipeline`,
      },
    ])
  );
  const custMap = new Map(
    (custsRes.data ?? []).map((c) => [
      c.id,
      {
        label: `${c.customer_code} · ${c.business_name}`,
        href: `/customers/${c.id}`,
      },
    ])
  );
  const empMap = new Map(
    (empsRes.data ?? []).map((e) => [
      e.id,
      {
        label: `${e.employee_code} · ${e.full_name}`,
        href: `/admin/employees`,
      },
    ])
  );
  const leaveMap = new Map(
    (leavesRes.data ?? []).map((lr) => {
      const range =
        lr.end_date && lr.end_date !== lr.start_date
          ? `${lr.start_date} to ${lr.end_date}`
          : lr.start_date;
      return [
        lr.id,
        {
          label: `${lr.leave_type.replace(/_/g, " ")} leave · ${range} (${lr.days_count}d)`,
          href: `/admin/attendance?tab=approvals`,
        },
      ];
    })
  );

  return rows.map((row) => {
    let resolved: { label: string; href: string } | undefined;
    if (row.entity_type === "service_ticket") resolved = ticketMap.get(row.entity_id);
    else if (row.entity_type === "calendar_event") {
      resolved = eventMap.get(row.entity_id);
      if (!resolved && typeof row.payload?.title === "string") {
        resolved = { label: row.payload.title, href: "/calendar" };
      }
    } else if (row.entity_type === "sales_opportunity") resolved = oppMap.get(row.entity_id);
    else if (row.entity_type === "customer") resolved = custMap.get(row.entity_id);
    else if (row.entity_type === "employee") resolved = empMap.get(row.entity_id);
    else if (
      row.request_type === "leave_request" ||
      row.entity_type === "leave_request"
    ) {
      resolved = leaveMap.get(row.entity_id) ?? {
        label: buildLeaveFallbackLabel(row.payload, row.entity_id),
        href: "/admin/attendance?tab=approvals",
      };
    } else if (
      row.request_type === "attendance_regularization" ||
      row.entity_type === "attendance_day"
    ) {
      resolved = {
        label: buildRegularizationLabel(row.payload, row.entity_id),
        href: "/admin/attendance?tab=approvals",
      };
    }

    return {
      ...row,
      entityLabel:
        resolved?.label ?? `${row.entity_type.replace(/_/g, " ")} · ${row.entity_id.slice(0, 8)}`,
      entityHref: resolved?.href ?? null,
    };
  });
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
  const approverRes = await supabase.rpc("list_company_approver_ids", {
    p_request_type: input.requestType,
  });
  let rpcApprovers = approverRes.data;
  if (
    approverRes.error &&
    approverRes.error.message.includes("p_request_type")
  ) {
    const fallback = await supabase.rpc("list_company_approver_ids");
    rpcApprovers = fallback.data;
  }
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

  if (existing.request_type === "leave_request") {
    await decideLeaveRequest(ctx, {
      leaveRequestId: existing.entity_id,
      decision: input.decision,
      decisionNote: input.decisionNote,
    });

    const { data: updatedApproval, error: reloadErr } = await supabase
      .from("approval_requests")
      .select("*")
      .eq("company_id", ctx.company.id)
      .eq("id", existing.id)
      .single<ApprovalRequestRow>();

    if (reloadErr || !updatedApproval) {
      throw new Error(
        `Failed to reload approval request: ${reloadErr?.message ?? "Unknown error"}`
      );
    }

    await logActivity(ctx, {
      action: `approval_${input.decision}`,
      entityType: existing.entity_type,
      entityId: existing.entity_id,
      summary: `${input.decision} ${existing.request_type.replace(/_/g, " ")} request`,
    });

    return updatedApproval;
  }

  if (existing.request_type === "attendance_regularization") {
    if (existing.status !== "pending") {
      throw new ValidationError(
        `This approval request has already been ${existing.status}.`
      );
    }

    const { data: rpcUpdated, error: rpcError } = await supabase.rpc(
      "decide_attendance_regularization",
      {
        p_approval_request_id: existing.id,
        p_decision: input.decision,
        p_decision_note: input.decisionNote || null,
      }
    );

    if (rpcError || !rpcUpdated) {
      throw mapAttendanceRpcError(
        rpcError ?? { message: "Attendance regularization request not found" },
        "Attendance regularization request"
      );
    }

    const updated = rpcUpdated as ApprovalRequestRow;

    await Promise.all([
      existing.requested_by !== ctx.employee.id
        ? createNotification({
            companyId: ctx.company.id,
            recipientEmployeeId: existing.requested_by,
            type: `approval_${input.decision}`,
            title: `Attendance regularization ${input.decision}`,
            body: input.decisionNote || existing.reason,
            entityType: existing.entity_type,
            entityId: existing.entity_id,
            actionUrl: "/attendance",
          })
        : Promise.resolve(),
      logActivity(ctx, {
        action: `approval_${input.decision}`,
        entityType: existing.entity_type,
        entityId: existing.entity_id,
        summary: `${input.decision} ${existing.request_type.replace(/_/g, " ")} request`,
      }),
    ]);

    return updated;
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

import type { SupabaseClient } from "@supabase/supabase-js";
import type { AuthContext } from "@/core/auth/context";
import { hasPermission } from "@/core/auth/permissions";
import { logActivity } from "@/core/activity/activity-service";
import { createAdminSupabaseClient, createServerSupabaseClient } from "@/core/db/server";
import { dispatchWebPushForNotifications } from "@/core/notifications/push-service";
import type { AttendanceStatus, OverrideEffect } from "@/core/db/types";
import { PermissionError } from "@/core/errors/app-error";
import {
  evaluateAttendanceAlerts,
  MISSING_CHECKOUT_LOOKBACK_DAYS,
  type AlertAttendanceDayInput,
  type AlertEmployeeInput,
  type AlertPendingLeaveInput,
  type AlertPendingRegularizationInput,
} from "./alerts";
import { getCompanyLocalDate, type WorkingHoursMap } from "./calculations";
import { resolveEffectivePermissions } from "@/core/auth/permissions";

export interface RunAttendanceAlertsResult {
  evaluatedCandidates: number;
  notificationsCreated: number;
}

interface RawEmployeePermissionRow {
  id: string;
  full_name: string;
  employee_code: string;
  reporting_manager_id: string | null;
  working_hours_override: WorkingHoursMap | null;
  status: string;
  deleted_at: string | null;
  employee_roles: Array<{
    role: {
      role_permissions: Array<{
        permission: { module: string; action: string } | null;
      }> | null;
    } | null;
  }> | null;
  employee_permission_overrides: Array<{
    effect: OverrideEffect;
    permission: { module: string; action: string } | null;
  }> | null;
}

function shiftIsoDate(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

/**
 * Loads attendance, leave, and permission state for one company, evaluates
 * alert candidates, deduplicates against the last 24h of notifications, and inserts new alerts.
 */
export async function runAttendanceAlertsWithClient(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: SupabaseClient<any, "public", any>,
  companyId: string,
  now: Date = new Date()
): Promise<RunAttendanceAlertsResult> {
  const nowIso = now.toISOString();
  const dedupSinceIso = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();

  const { data: companyRow, error: companyErr } = await db
    .from("companies")
    .select("id, timezone, working_hours")
    .eq("id", companyId)
    .maybeSingle<{
      id: string;
      timezone: string | null;
      working_hours: WorkingHoursMap | null;
    }>();

  if (companyErr || !companyRow) {
    return { evaluatedCandidates: 0, notificationsCreated: 0 };
  }

  const timezone = companyRow.timezone?.trim() || "Asia/Kolkata";
  const todayLocal = getCompanyLocalDate(nowIso, timezone);
  const lookbackStartDate = shiftIsoDate(todayLocal, -MISSING_CHECKOUT_LOOKBACK_DAYS);

  const [
    policyRes,
    employeesRes,
    daysRes,
    leavesRes,
    regsRes,
    existingNotifsRes,
  ] = await Promise.all([
    db
      .from("attendance_policies")
      .select("rollout_date")
      .eq("company_id", companyId)
      .maybeSingle<{ rollout_date: string }>(),
    db
      .from("employees")
      .select(
        `
        id,
        full_name,
        employee_code,
        reporting_manager_id,
        working_hours_override,
        status,
        deleted_at,
        employee_roles (
          role:roles (
            role_permissions (
              permission:permissions (module, action)
            )
          )
        ),
        employee_permission_overrides (
          effect,
          permission:permissions (module, action)
        )
      `
      )
      .eq("company_id", companyId)
      .eq("status", "active")
      .is("deleted_at", null),
    db
      .from("attendance_days")
      .select(
        "id, employee_id, attendance_date, status, check_in_at, check_out_at, is_flagged, flags, is_manual_override"
      )
      .eq("company_id", companyId)
      .gte("attendance_date", lookbackStartDate)
      .lte("attendance_date", todayLocal),
    db
      .from("leave_requests")
      .select("id, employee_id, leave_type, start_date, end_date, days_count, created_at")
      .eq("company_id", companyId)
      .eq("status", "pending"),
    db
      .from("approval_requests")
      .select("id, requested_by, payload, reason, created_at")
      .eq("company_id", companyId)
      .eq("request_type", "attendance_regularization")
      .eq("status", "pending"),
    db
      .from("notifications")
      .select("recipient_employee_id, type, entity_id")
      .eq("company_id", companyId)
      .like("type", "attendance_%")
      .gte("created_at", dedupSinceIso),
  ]);

  const rolloutDate = policyRes.data?.rollout_date ?? todayLocal;
  const companyWorkingHours: WorkingHoursMap = companyRow.working_hours ?? {};

  const employees: AlertEmployeeInput[] = (
    (employeesRes.data ?? []) as unknown as RawEmployeePermissionRow[]
  ).map((emp) => {
    const roleGrants = (emp.employee_roles ?? []).flatMap((er) =>
      (er.role?.role_permissions ?? [])
        .map((rp) => rp.permission)
        .filter((p): p is { module: string; action: string } => Boolean(p))
    );
    const overrides = (emp.employee_permission_overrides ?? [])
      .filter((ov) => Boolean(ov.permission))
      .map((ov) => ({
        effect: ov.effect,
        module: ov.permission!.module,
        action: ov.permission!.action,
      }));

    return {
      id: emp.id,
      fullName: emp.full_name,
      employeeCode: emp.employee_code,
      reportingManagerId: emp.reporting_manager_id,
      workingHoursOverride: emp.working_hours_override,
      permissions: resolveEffectivePermissions({
        employeeStatus: emp.status,
        deletedAt: emp.deleted_at,
        roleGrants,
        overrides,
      }),
    };
  });

  if (employees.length === 0) {
    return { evaluatedCandidates: 0, notificationsCreated: 0 };
  }

  const attendanceDays: AlertAttendanceDayInput[] = (
    (daysRes.data ?? []) as Array<{
      id: string;
      employee_id: string;
      attendance_date: string;
      status: AttendanceStatus;
      check_in_at: string | null;
      check_out_at: string | null;
      is_flagged: boolean;
      flags: string[] | null;
      is_manual_override: boolean;
    }>
  ).map((d) => ({
    id: d.id,
    employeeId: d.employee_id,
    attendanceDate: d.attendance_date,
    status: d.status,
    checkInAt: d.check_in_at,
    checkOutAt: d.check_out_at,
    isFlagged: d.is_flagged,
    flags: d.flags ?? [],
    isManualOverride: d.is_manual_override,
  }));

  const pendingLeaves: AlertPendingLeaveInput[] = (
    (leavesRes.data ?? []) as Array<{
      id: string;
      employee_id: string;
      leave_type: string;
      start_date: string;
      end_date: string;
      days_count: number;
      created_at: string;
    }>
  ).map((l) => ({
    id: l.id,
    employeeId: l.employee_id,
    leaveType: l.leave_type,
    startDate: l.start_date,
    endDate: l.end_date,
    daysCount: Number(l.days_count),
    createdAt: l.created_at,
  }));

  const pendingRegularizations: AlertPendingRegularizationInput[] = (
    (regsRes.data ?? []) as Array<{
      id: string;
      requested_by: string;
      payload: Record<string, unknown> | null;
      reason: string;
      created_at: string;
    }>
  ).map((r) => ({
    id: r.id,
    requestedBy: r.requested_by,
    attendanceDate:
      typeof r.payload?.attendance_date === "string"
        ? r.payload.attendance_date
        : null,
    requestedStatus:
      typeof r.payload?.status === "string" ? r.payload.status : null,
    reason: r.reason,
    createdAt: r.created_at,
  }));

  const candidates = evaluateAttendanceAlerts({
    nowIso,
    timezone,
    rolloutDate,
    companyWorkingHours,
    employees,
    attendanceDays,
    pendingLeaves,
    pendingRegularizations,
  });

  if (candidates.length === 0) {
    return { evaluatedCandidates: 0, notificationsCreated: 0 };
  }

  const existingKeys = new Set(
    (
      (existingNotifsRes.data ?? []) as Array<{
        recipient_employee_id: string;
        type: string;
        entity_id: string | null;
      }>
    ).map((n) => `${n.recipient_employee_id}:${n.type}:${n.entity_id ?? ""}`)
  );

  const toInsert = candidates
    .filter(
      (c) =>
        !existingKeys.has(`${c.recipientEmployeeId}:${c.type}:${c.entityId}`)
    )
    .map((c) => ({
      company_id: companyId,
      recipient_employee_id: c.recipientEmployeeId,
      type: c.type,
      title: c.title,
      body: c.body,
      entity_type: c.entityType,
      entity_id: c.entityId,
      action_url: c.actionUrl,
    }));

  if (toInsert.length === 0) {
    return {
      evaluatedCandidates: candidates.length,
      notificationsCreated: 0,
    };
  }

  const { error: insertErr } = await db.from("notifications").insert(toInsert);
  if (insertErr) {
    throw new Error(`Failed to insert attendance alerts: ${insertErr.message}`);
  }

  await dispatchWebPushForNotifications(
    toInsert.map((n) => ({
      companyId: n.company_id,
      recipientEmployeeId: n.recipient_employee_id,
      type: n.type,
      title: n.title,
      body: n.body,
      entityId: n.entity_id,
      actionUrl: n.action_url,
    }))
  ).catch(() => {});

  return {
    evaluatedCandidates: candidates.length,
    notificationsCreated: toInsert.length,
  };
}

/**
 * Authorized manual trigger for attendance & leave alerts (Admin Attendance page
 * or Workflow Automation run). Uses admin client when available for accurate
 * cross-recipient deduplication, falling back to the user's server client.
 */
export async function runAttendanceAlertsNow(
  ctx: AuthContext
): Promise<RunAttendanceAlertsResult> {
  const canRun =
    hasPermission(ctx.permissions, "attendance", "manage") ||
    hasPermission(ctx.permissions, "attendance", "approve") ||
    hasPermission(ctx.permissions, "admin", "edit") ||
    hasPermission(ctx.permissions, "analytics", "export");

  if (!canRun) {
    throw new PermissionError("attendance", "manage");
  }

  let db;
  try {
    db = createAdminSupabaseClient();
  } catch {
    db = await createServerSupabaseClient();
  }

  const result = await runAttendanceAlertsWithClient(db, ctx.company.id);

  await logActivity(ctx, {
    action: "ran_attendance_alerts",
    entityType: "attendance_policy",
    entityId: ctx.company.id,
    summary: `Checked attendance & leave alerts: sent ${result.notificationsCreated} reminder(s)`,
  });

  return result;
}

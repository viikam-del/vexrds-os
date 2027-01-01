import { hasPermission, type PermissionKey } from "@/core/auth/permissions";
import type { AttendanceStatus } from "@/core/db/types";
import {
  getCompanyLocalDate,
  getCompanyLocalTimeHHMM,
  getLocalDayOfWeek,
  type WorkingHoursMap,
} from "./calculations";

export const SAME_DAY_CHECKOUT_GRACE_MINUTES = 30;
export const APPROVAL_SLA_HOURS = 24;
export const URGENT_LEAVE_LOOKAHEAD_DAYS = 2;
export const MISSING_CHECKOUT_LOOKBACK_DAYS = 7;
export const FLAGGED_REVIEW_LOOKBACK_DAYS = 3;

const REVIEW_WORTHY_FLAGS = new Set([
  "checkout_inside_home_radius",
  "checkout_outside_office_radius",
  "punched_on_leave",
  "punched_on_non_working_day",
  "low_gps_accuracy",
]);

const FLAG_LABELS: Record<string, string> = {
  checkout_inside_home_radius: "checked out near home",
  checkout_outside_office_radius: "checked out outside office radius",
  punched_on_leave: "punched on approved leave",
  punched_on_non_working_day: "punched on holiday/week off",
  low_gps_accuracy: "low GPS accuracy",
};

export interface AlertEmployeeInput {
  id: string;
  fullName: string;
  employeeCode: string;
  reportingManagerId: string | null;
  workingHoursOverride: WorkingHoursMap | null;
  permissions: ReadonlySet<PermissionKey>;
}

export interface AlertAttendanceDayInput {
  id: string;
  employeeId: string;
  attendanceDate: string;
  status: AttendanceStatus;
  checkInAt: string | null;
  checkOutAt: string | null;
  isFlagged: boolean;
  flags: string[];
  isManualOverride: boolean;
}

export interface AlertPendingLeaveInput {
  id: string;
  employeeId: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  daysCount: number;
  createdAt: string;
}

export interface AlertPendingRegularizationInput {
  id: string;
  requestedBy: string;
  attendanceDate: string | null;
  requestedStatus: string | null;
  reason: string;
  createdAt: string;
}

export interface EvaluateAttendanceAlertsInput {
  nowIso: string;
  timezone: string;
  rolloutDate: string;
  companyWorkingHours: WorkingHoursMap;
  employees: AlertEmployeeInput[];
  attendanceDays: AlertAttendanceDayInput[];
  pendingLeaves: AlertPendingLeaveInput[];
  pendingRegularizations: AlertPendingRegularizationInput[];
}

export interface AttendanceAlertCandidate {
  recipientEmployeeId: string;
  type:
    | "attendance_missing_checkout"
    | "attendance_flagged_review"
    | "attendance_leave_sla"
    | "attendance_regularization_sla";
  title: string;
  body: string;
  entityType: "attendance_day" | "leave_request" | "approval_request";
  entityId: string;
  actionUrl: string;
}

function addDaysIsoDate(dateStr: string, deltaDays: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return dateStr;
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + deltaDays)
  );
  return date.toISOString().slice(0, 10);
}

function maxIsoDate(a: string, b: string): string {
  return a >= b ? a : b;
}

function parseHHMMToMinutes(hhmm: string | null | undefined): number | null {
  if (!hhmm) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function buildReviewSummary(params: {
  isMissingCheckout: boolean;
  reviewFlags: string[];
}): string {
  const parts: string[] = [];
  if (params.isMissingCheckout) {
    parts.push("missing check-out");
  }
  for (const flag of params.reviewFlags) {
    parts.push(FLAG_LABELS[flag] ?? flag.replace(/_/g, " "));
  }
  return parts.join(", ");
}

/**
 * Pure attendance & leave alert evaluator.
 * Produces deduplicated, RBAC-scoped notification candidates without DB side effects.
 */
export function evaluateAttendanceAlerts(
  input: EvaluateAttendanceAlertsInput
): AttendanceAlertCandidate[] {
  const tz = input.timezone || "Asia/Kolkata";
  const todayLocal = getCompanyLocalDate(input.nowIso, tz);
  const nowHHMM = getCompanyLocalTimeHHMM(input.nowIso, tz);
  const nowMinutes = parseHHMMToMinutes(nowHHMM) ?? 0;
  const nowMs = Date.parse(input.nowIso);

  const missingLookbackStart = maxIsoDate(
    input.rolloutDate,
    addDaysIsoDate(todayLocal, -MISSING_CHECKOUT_LOOKBACK_DAYS)
  );
  const reviewLookbackStart = maxIsoDate(
    input.rolloutDate,
    addDaysIsoDate(todayLocal, -FLAGGED_REVIEW_LOOKBACK_DAYS)
  );
  const urgentLeaveCutoff = addDaysIsoDate(todayLocal, URGENT_LEAVE_LOOKAHEAD_DAYS);
  const slaThresholdMs = APPROVAL_SLA_HOURS * 60 * 60 * 1000;

  const employeeById = new Map<string, AlertEmployeeInput>();
  const companyReviewerIds: string[] = [];
  const companyApproverIds: string[] = [];

  for (const emp of input.employees) {
    employeeById.set(emp.id, emp);
    const hasCompanyScope =
      hasPermission(emp.permissions, "attendance", "view_all") ||
      hasPermission(emp.permissions, "attendance", "manage");
    if (hasCompanyScope) {
      companyReviewerIds.push(emp.id);
    }
    if (
      hasCompanyScope &&
      hasPermission(emp.permissions, "attendance", "approve")
    ) {
      companyApproverIds.push(emp.id);
    }
  }

  const candidates: AttendanceAlertCandidate[] = [];
  const seen = new Set<string>();

  function pushCandidate(candidate: AttendanceAlertCandidate) {
    const key = `${candidate.recipientEmployeeId}:${candidate.type}:${candidate.entityId}`;
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push(candidate);
  }

  function resolveScopedRecipients(
    targetEmployeeId: string,
    mode: "review" | "approve"
  ): string[] {
    const targetEmp = employeeById.get(targetEmployeeId);
    const recipients = new Set<string>(
      mode === "approve" ? companyApproverIds : companyReviewerIds
    );

    if (targetEmp?.reportingManagerId) {
      const manager = employeeById.get(targetEmp.reportingManagerId);
      if (manager) {
        const canReceive =
          mode === "approve"
            ? hasPermission(manager.permissions, "attendance", "approve")
            : hasPermission(manager.permissions, "attendance", "view_team") ||
              hasPermission(manager.permissions, "attendance", "approve");
        if (canReceive) {
          recipients.add(manager.id);
        }
      }
    }

    recipients.delete(targetEmployeeId);
    return Array.from(recipients);
  }

  for (const day of input.attendanceDays) {
    const emp = employeeById.get(day.employeeId);
    if (!emp) continue;
    if (day.attendanceDate < input.rolloutDate) continue;
    if (day.attendanceDate > todayLocal) continue;
    if (day.isManualOverride) continue;

    const hasOpenPunch = day.checkInAt !== null && day.checkOutAt === null;
    const isPriorMissingCheckout =
      hasOpenPunch &&
      day.attendanceDate < todayLocal &&
      day.attendanceDate >= missingLookbackStart;

    // 1a. Employee missed check-out from prior day(s)
    if (isPriorMissingCheckout) {
      pushCandidate({
        recipientEmployeeId: emp.id,
        type: "attendance_missing_checkout",
        title: `Missed check-out on ${day.attendanceDate}`,
        body: `You checked in on ${day.attendanceDate} without checking out. Submit a regularization request if your shift ended on time.`,
        entityType: "attendance_day",
        entityId: day.id,
        actionUrl: "/attendance",
      });
    } else if (hasOpenPunch && day.attendanceDate === todayLocal) {
      // 1b. Same-day post-shift check-out reminder
      const effectiveHours = emp.workingHoursOverride ?? input.companyWorkingHours;
      const weekday = getLocalDayOfWeek(todayLocal);
      const dayShift = effectiveHours[weekday];
      const shiftEnabled = dayShift ? dayShift.enabled : weekday !== "sunday";
      const shiftEndStr = dayShift?.end || "18:30";
      const shiftEndMin = parseHHMMToMinutes(shiftEndStr);

      if (
        shiftEnabled &&
        shiftEndMin !== null &&
        nowMinutes >= shiftEndMin + SAME_DAY_CHECKOUT_GRACE_MINUTES
      ) {
        pushCandidate({
          recipientEmployeeId: emp.id,
          type: "attendance_missing_checkout",
          title: `Reminder: Check out for ${todayLocal}`,
          body: `Your scheduled shift ended at ${shiftEndStr}. Tap Check Out before wrapping up your day.`,
          entityType: "attendance_day",
          entityId: day.id,
          actionUrl: "/attendance",
        });
      }
    }

    // 2. Manager / Admin review alerts for open prior check-outs or actionable punch flags
    if (day.attendanceDate >= reviewLookbackStart) {
      const reviewFlags = day.flags.filter((f) => REVIEW_WORTHY_FLAGS.has(f));
      if (isPriorMissingCheckout || reviewFlags.length > 0) {
        const summary = buildReviewSummary({
          isMissingCheckout: isPriorMissingCheckout,
          reviewFlags,
        });
        const recipients = resolveScopedRecipients(emp.id, "review");
        for (const recipientEmployeeId of recipients) {
          pushCandidate({
            recipientEmployeeId,
            type: "attendance_flagged_review",
            title: `Attendance review: ${emp.fullName} (${day.attendanceDate})`,
            body: `${emp.employeeCode} has ${summary}. Review in Attendance Muster Roll.`,
            entityType: "attendance_day",
            entityId: day.id,
            actionUrl: "/admin/attendance?tab=muster",
          });
        }
      }
    }
  }

  // 3. Pending leave SLA (> 24h) or urgent upcoming leave (starts within 2 days)
  for (const leave of input.pendingLeaves) {
    const emp = employeeById.get(leave.employeeId);
    if (!emp) continue;

    const createdMs = Date.parse(leave.createdAt);
    const ageHours =
      Number.isFinite(nowMs) && Number.isFinite(createdMs)
        ? Math.max(0, Math.floor((nowMs - createdMs) / 3600_000))
        : 0;
    const isOverdue =
      Number.isFinite(nowMs) &&
      Number.isFinite(createdMs) &&
      nowMs - createdMs >= slaThresholdMs;
    const isUrgentUpcoming =
      leave.startDate >= todayLocal && leave.startDate <= urgentLeaveCutoff;

    if (!isOverdue && !isUrgentUpcoming) continue;

    const rangeLabel =
      leave.startDate === leave.endDate
        ? leave.startDate
        : `${leave.startDate} to ${leave.endDate}`;
    const leaveLabel = leave.leaveType.replace(/_/g, " ");
    const urgencyLabel = isUrgentUpcoming
      ? `starts ${leave.startDate === todayLocal ? "today" : `on ${leave.startDate}`}`
      : `pending for ${ageHours}h`;

    const recipients = resolveScopedRecipients(leave.employeeId, "approve");
    for (const recipientEmployeeId of recipients) {
      pushCandidate({
        recipientEmployeeId,
        type: "attendance_leave_sla",
        title: `Leave awaiting approval: ${emp.fullName}`,
        body: `${emp.employeeCode} requested ${leave.daysCount}d ${leaveLabel} (${rangeLabel}) — ${urgencyLabel}.`,
        entityType: "leave_request",
        entityId: leave.id,
        actionUrl: "/admin/attendance?tab=approvals",
      });
    }
  }

  // 4. Pending attendance regularization SLA (> 24h)
  for (const reg of input.pendingRegularizations) {
    const emp = employeeById.get(reg.requestedBy);
    if (!emp) continue;

    const createdMs = Date.parse(reg.createdAt);
    const isOverdue =
      Number.isFinite(nowMs) &&
      Number.isFinite(createdMs) &&
      nowMs - createdMs >= slaThresholdMs;
    if (!isOverdue) continue;

    const ageHours = Math.max(0, Math.floor((nowMs - createdMs) / 3600_000));
    const dateLabel = reg.attendanceDate ?? "an attendance day";
    const statusLabel = reg.requestedStatus
      ? ` (${reg.requestedStatus.replace(/_/g, " ")})`
      : "";

    const recipients = resolveScopedRecipients(reg.requestedBy, "approve");
    for (const recipientEmployeeId of recipients) {
      pushCandidate({
        recipientEmployeeId,
        type: "attendance_regularization_sla",
        title: `Regularization awaiting review: ${emp.fullName}`,
        body: `${emp.employeeCode} requested correction for ${dateLabel}${statusLabel} — pending for ${ageHours}h.`,
        entityType: "approval_request",
        entityId: reg.id,
        actionUrl: "/admin/attendance?tab=approvals",
      });
    }
  }

  return candidates;
}

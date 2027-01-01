import { randomUUID } from "node:crypto";
import type { z } from "zod";
import type { AuthContext } from "@/core/auth/context";
import { requirePermission } from "@/core/auth/context";
import { hasPermission } from "@/core/auth/permissions";
import { writeAuditLog } from "@/core/audit/audit-service";
import { createAdminSupabaseClient, createServerSupabaseClient } from "@/core/db/server";
import { runGeminiSelfieVerification } from "./selfie-verification";
import type {
  ApprovalRequestRow,
  AttendanceDayRow,
  AttendanceMode,
  AttendancePolicyRow,
  AttendanceStatus,
  CheckpointType,
  CompanyHolidayRow,
  CustomerLocationRow,
  EmployeeAttendanceProfileRow,
  LeaveBalanceRow,
  LeaveRequestRow,
  LocationCheckpointRow,
} from "@/core/db/types";
import { getDayBoundsInTimeZone } from "@/lib/utils";
import {
  ConflictError,
  NotFoundError,
  PermissionError,
  ValidationError,
} from "@/core/errors/app-error";
import { createNotification } from "@/core/notifications/notification-service";
import {
  buildAttendanceCsv,
  computeCheckInMetrics,
  computeCheckOutMetrics,
  countWorkingLeaveDays,
  evaluateCompOffEligibility,
  getCalendarYear,
  getCompanyLocalDate,
  getLocalDayOfWeek,
  synthesizeMonthRegister,
  toAttendanceDayInput,
  type CompanyHolidayInput,
  type SynthesizedEmployeeDay,
  type WorkingHoursMap,
} from "./calculations";
import {
  evaluatePunchGeofence,
  type GeocodedCustomerLocation,
} from "./geofence";
import {
  buildDailyRouteSummary,
  type DailyRouteSummary,
  type RouteCheckpointInput,
  type ScheduledEventInput,
  type ScheduledVisitInput,
} from "./route-summary";
import type {
  adjustLeaveBalanceSchema,
  createHolidaySchema,
  createLeaveRequestSchema,
  createRegularizationSchema,
  decideCompOffSchema,
  decideLeaveSchema,
  manualOverrideSchema,
  pinCustomerLocationSchema,
  punchCheckpointSchema,
  updatePolicySchema,
  upsertEmployeeProfileSchema,
} from "./schemas";

/**
 * Exact 26 non-PII columns granted SELECT to `authenticated` on
 * `public.location_checkpoints` (migration 0019 revoked table-level SELECT).
 * NEVER use `.select("*")` or bare `.select()` on `location_checkpoints`.
 */
export const NON_PII_CHECKPOINT_COLUMNS = [
  "id",
  "company_id",
  "employee_id",
  "attendance_day_id",
  "attendance_date",
  "checkpoint_type",
  "source",
  "captured_at",
  "server_received_at",
  "lat",
  "lng",
  "accuracy_m",
  "distance_from_office_m",
  "matched_customer_id",
  "matched_customer_location_id",
  "matched_distance_m",
  "service_visit_id",
  "calendar_event_id",
  "label",
  "verification_status",
  "verification_score",
  "geofence_result",
  "flags",
  "client_sync_id",
  "notes",
  "created_at",
].join(", ");

const ATTENDANCE_SELFIE_BUCKET = "attendance-selfies";
const MAX_SELFIE_BYTES = 5 * 1024 * 1024;
const ALLOWED_SELFIE_MIME_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/webp": "webp",
};
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_FUTURE_CLOCK_SKEW_MS = 10 * 60 * 1000;
const MAX_PAST_PUNCH_AGE_MS = 12 * 60 * 60 * 1000;
const PROTECTED_SELF_STATUSES = new Set<AttendanceStatus>([
  "paid_leave",
  "unpaid_leave",
  "holiday",
  "week_off",
]);

type NonPiiCheckpointRow = Omit<
  LocationCheckpointRow,
  "distance_from_home_m" | "selfie_storage_path"
> & {
  distance_from_home_m?: number | null;
  selfie_storage_path?: string | null;
};

interface EmployeeDirectoryLite {
  id: string;
  employee_code: string;
  full_name: string;
  designation: string;
  reporting_manager_id: string | null;
  status: string;
}

export interface EmployeeAttendanceProfileView {
  employee: EmployeeDirectoryLite;
  profile: EmployeeAttendanceProfileRow | null;
}

export interface LeaveRequestView extends LeaveRequestRow {
  employee: {
    id: string;
    employee_code: string;
    full_name: string;
    designation: string;
  } | null;
  decider: { id: string; full_name: string } | null;
}

export interface MyAttendanceOverview {
  todayDate: string;
  year: number;
  month: number;
  policy: AttendancePolicyRow;
  hasHomeCoords: boolean;
  effectiveMode: AttendanceMode;
  todayDay: AttendanceDayRow | null;
  todayCheckpoints: LocationCheckpointRow[];
  monthRegister: SynthesizedEmployeeDay[];
  leaveBalances: LeaveBalanceRow[];
  leaveRequests: LeaveRequestView[];
  regularizations: ApprovalRequestRow[];
  holidays: CompanyHolidayRow[];
}

export interface PunchCheckpointResult {
  checkpoint: LocationCheckpointRow;
  day: AttendanceDayRow | null;
  blocked: boolean;
  blockReason: string | null;
  duplicate: boolean;
}

export interface UploadSelfieResult {
  storagePath: string;
  checkpointId: string;
  mimeType: string;
  sizeBytes: number;
}

export interface MusterRollEmployeeRow {
  employee: EmployeeDirectoryLite;
  days: SynthesizedEmployeeDay[];
}

export interface MonthMusterRoll {
  year: number;
  month: number;
  todayDate: string;
  rolloutDate: string;
  holidays: CompanyHolidayRow[];
  rows: MusterRollEmployeeRow[];
}

export interface TodayBoardRow {
  employee: EmployeeDirectoryLite;
  status: AttendanceStatus | "not_punched";
  day: AttendanceDayRow | null;
  latestCheckpoint: LocationCheckpointRow | null;
  checkpointCount: number;
}

export interface EmployeeRouteSummaryResult {
  employee: EmployeeDirectoryLite;
  date: string;
  day: AttendanceDayRow | null;
  checkpoints: LocationCheckpointRow[];
  summary: DailyRouteSummary;
}

/**
 * Pure PII redaction helper for `location_checkpoints` rows.
 * Sets `selfie_storage_path` and `distance_from_home_m` to `null` when
 * caller is neither the checkpoint owner nor a holder of `attendance.view_pii`.
 */
export function stripCheckpointPii<
  T extends {
    selfie_storage_path?: string | null;
    distance_from_home_m?: number | null;
  },
>(checkpoint: T, access: { isSelf: boolean; canViewPii: boolean }): T {
  if (access.isSelf || access.canViewPii) {
    return checkpoint;
  }
  return {
    ...checkpoint,
    selfie_storage_path: null,
    distance_from_home_m: null,
  };
}

function round2(value: number | null): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  return Math.round(value * 100) / 100;
}

function assertIsoDate(dateStr: string, fieldName = "date"): void {
  if (!ISO_DATE_RE.test(dateStr)) {
    throw new ValidationError(`Invalid ${fieldName}; expected YYYY-MM-DD.`);
  }
  const [y, m, d] = dateStr.split("-").map(Number);
  const probe = new Date(Date.UTC(y, m - 1, d));
  if (
    probe.getUTCFullYear() !== y ||
    probe.getUTCMonth() !== m - 1 ||
    probe.getUTCDate() !== d
  ) {
    throw new ValidationError(`Invalid calendar ${fieldName}: ${dateStr}.`);
  }
}

function assertMonthParams(year: number, month: number): void {
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    throw new ValidationError("Year must be an integer between 2000 and 2100.");
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new ValidationError("Month must be an integer between 1 and 12.");
  }
}

function getMonthBounds(
  year: number,
  month: number
): { startDate: string; endDate: string } {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const y = String(year).padStart(4, "0");
  const m = String(month).padStart(2, "0");
  return {
    startDate: `${y}-${m}-01`,
    endDate: `${y}-${m}-${String(daysInMonth).padStart(2, "0")}`,
  };
}

export function mergeWorkingHours(
  baseHours: WorkingHoursMap | null | undefined,
  override: Record<string, unknown> | null | undefined
): WorkingHoursMap {
  const base = baseHours ?? {};
  if (!override || typeof override !== "object") {
    return base;
  }

  const merged: WorkingHoursMap = { ...base };
  for (const [day, rawCfg] of Object.entries(override)) {
    if (rawCfg && typeof rawCfg === "object") {
      const cfg = rawCfg as Record<string, unknown>;
      if (typeof cfg.enabled === "boolean") {
        merged[day] = {
          enabled: cfg.enabled,
          start: typeof cfg.start === "string" ? cfg.start : null,
          end: typeof cfg.end === "string" ? cfg.end : null,
        };
      }
    }
  }
  return merged;
}

function resolveWorkingHours(ctx: AuthContext): WorkingHoursMap {
  return mergeWorkingHours(
    ctx.company.working_hours,
    ctx.employee.working_hours_override
  );
}

/**
 * Validates that a self-punch timestamp is not excessively in the future (>10 min)
 * and not backdated past the 12-hour retry/overnight-shift grace window.
 */
export function validatePunchCaptureWindow(params: {
  capturedAt: string;
  timezone: string;
  nowMs?: number;
}): { attendanceDate: string; capturedMs: number } {
  const capturedMs = Date.parse(params.capturedAt);
  if (Number.isNaN(capturedMs)) {
    throw new ValidationError("Invalid capture timestamp.");
  }
  const nowMs = params.nowMs ?? Date.now();
  if (capturedMs > nowMs + MAX_FUTURE_CLOCK_SKEW_MS) {
    throw new ValidationError(
      "Checkpoint timestamp cannot be more than 10 minutes in the future."
    );
  }
  if (capturedMs < nowMs - MAX_PAST_PUNCH_AGE_MS) {
    throw new ValidationError(
      "Punches older than 12 hours cannot be recorded directly. Submit an attendance regularization request for past dates."
    );
  }
  return {
    attendanceDate: getCompanyLocalDate(params.capturedAt, params.timezone),
    capturedMs,
  };
}

/**
 * Validates check-in / check-out state transitions against the existing day row
 * before uploading any selfie or writing checkpoint/attendance rows.
 */
export function validatePunchDayTransition(params: {
  checkpointType: z.infer<typeof punchCheckpointSchema>["checkpointType"];
  capturedAt: string;
  existingDay: Pick<
    AttendanceDayRow,
    "check_in_at" | "check_out_at" | "is_manual_override"
  > | null;
}): void {
  const { checkpointType, capturedAt, existingDay } = params;
  if (checkpointType === "check_in") {
    if (existingDay?.check_in_at) {
      throw new ValidationError("You have already checked in for this date.");
    }
    if (existingDay?.is_manual_override) {
      throw new ValidationError(
        "This attendance day has been manually overridden by a manager and cannot be modified."
      );
    }
  } else if (checkpointType === "check_out") {
    if (!existingDay?.check_in_at) {
      throw new ValidationError("You must check in before checking out.");
    }
    if (existingDay.check_out_at) {
      throw new ValidationError("You have already checked out for this date.");
    }
    if (existingDay.is_manual_override) {
      throw new ValidationError(
        "This attendance day has been manually overridden by a manager and cannot be modified."
      );
    }
    if (Date.parse(capturedAt) < Date.parse(existingDay.check_in_at)) {
      throw new ValidationError(
        "Check-out time cannot be earlier than check-in time."
      );
    }
  }
}

function isRealSelfiePathForEmployee(
  path: string,
  companyId: string,
  employeeId: string,
  expectedDate?: string
): boolean {
  if (!path || path.includes("..") || path.includes("\\")) return false;
  const parts = path.split("/");
  if (parts.length !== 4) return false;
  const [segCompany, segEmployee, segDate, segFile] = parts;
  if (segCompany !== companyId || segEmployee !== employeeId) return false;
  if (!ISO_DATE_RE.test(segDate)) return false;
  if (expectedDate && segDate !== expectedDate) return false;
  const fileMatch = /^([0-9a-f-]{36})\.(jpg|webp)$/i.exec(segFile);
  if (!fileMatch || !UUID_RE.test(fileMatch[1])) return false;
  return true;
}

function toHolidayInput(row: CompanyHolidayRow): CompanyHolidayInput {
  return {
    holidayDate: row.holiday_date,
    name: row.name,
    holidayType: row.holiday_type,
    isActive: row.is_active,
  };
}

function normalizeCheckpointRow(
  row: NonPiiCheckpointRow,
  pii?: {
    distance_from_home_m: number | null;
    selfie_storage_path: string | null;
  }
): LocationCheckpointRow {
  return {
    ...row,
    accuracy_m: row.accuracy_m != null ? Number(row.accuracy_m) : null,
    distance_from_office_m:
      row.distance_from_office_m != null
        ? Number(row.distance_from_office_m)
        : null,
    matched_distance_m:
      row.matched_distance_m != null ? Number(row.matched_distance_m) : null,
    verification_score:
      row.verification_score != null ? Number(row.verification_score) : null,
    distance_from_home_m:
      pii?.distance_from_home_m != null
        ? Number(pii.distance_from_home_m)
        : null,
    selfie_storage_path: pii?.selfie_storage_path ?? null,
    flags: Array.isArray(row.flags) ? row.flags : [],
  };
}

async function attachAuthorizedCheckpointPii(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  ctx: AuthContext,
  rows: NonPiiCheckpointRow[]
): Promise<LocationCheckpointRow[]> {
  if (rows.length === 0) return [];

  const canViewPii = hasPermission(ctx.permissions, "attendance", "view_pii");
  const eligibleIds = rows
    .filter((row) => row.employee_id === ctx.employee.id || canViewPii)
    .map((row) => row.id);

  const piiMap = new Map<
    string,
    { distance_from_home_m: number | null; selfie_storage_path: string | null }
  >();

  if (eligibleIds.length > 0) {
    const { data, error } = await supabase.rpc("get_checkpoint_pii", {
      p_checkpoint_ids: eligibleIds,
    });
    if (error) {
      throw new Error(`Failed to load checkpoint PII fields: ${error.message}`);
    }
    const piiRows = (data ?? []) as Array<{
      id: string;
      distance_from_home_m: number | string | null;
      selfie_storage_path: string | null;
    }>;
    for (const item of piiRows) {
      piiMap.set(item.id, {
        distance_from_home_m:
          item.distance_from_home_m != null
            ? Number(item.distance_from_home_m)
            : null,
        selfie_storage_path: item.selfie_storage_path ?? null,
      });
    }
  }

  return rows.map((row) => {
    const isSelf = row.employee_id === ctx.employee.id;
    const normalized = normalizeCheckpointRow(row, piiMap.get(row.id));
    return stripCheckpointPii(normalized, { isSelf, canViewPii });
  });
}

async function loadGeocodedCustomerLocations(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  companyId: string
): Promise<GeocodedCustomerLocation[]> {
  const { data, error } = await supabase
    .from("customer_locations")
    .select(
      `
      id,
      customer_id,
      location_name,
      lat,
      lng,
      geofence_radius_m,
      customer:customers!customer_locations_customer_id_fkey (business_name)
    `
    )
    .eq("company_id", companyId)
    .is("deleted_at", null)
    .not("lat", "is", null)
    .not("lng", "is", null);

  if (error) {
    throw new Error(
      `Failed to load geocoded customer locations: ${error.message}`
    );
  }

  type JoinedLoc = {
    id: string;
    customer_id: string;
    location_name: string;
    lat: number;
    lng: number;
    geofence_radius_m: number | null;
    customer: { business_name: string } | Array<{ business_name: string }> | null;
  };

  return ((data ?? []) as unknown as JoinedLoc[]).map((loc) => {
    const customer = Array.isArray(loc.customer)
      ? (loc.customer[0] ?? null)
      : loc.customer;
    return {
      id: loc.id,
      customerId: loc.customer_id,
      customerName: customer?.business_name ?? "Customer",
      locationName: loc.location_name,
      lat: Number(loc.lat),
      lng: Number(loc.lng),
      geofenceRadiusM: Number(loc.geofence_radius_m ?? 150),
    };
  });
}

function buildDefaultPolicy(ctx: AuthContext): AttendancePolicyRow {
  const nowIso = new Date().toISOString();
  const rolloutDate = getCompanyLocalDate(nowIso, ctx.company.timezone);
  return {
    id: "",
    company_id: ctx.company.id,
    rollout_date: rolloutDate,
    office_name: null,
    office_address: null,
    office_lat: null,
    office_lng: null,
    office_radius_m: 200,
    default_home_exclusion_radius_m: 300,
    default_attendance_mode: "home_exclusion_only",
    shift_grace_minutes: 15,
    half_day_threshold_minutes: 240,
    full_day_threshold_minutes: 420,
    unknown_stop_threshold_minutes: 15,
    max_gps_accuracy_m: 250,
    require_selfie_on_punch: true,
    default_annual_leave_quota: { casual: 12, sick: 6, earned: 12 },
    updated_by: null,
    created_at: nowIso,
    updated_at: nowIso,
  };
}

function mapRpcError(error: { message: string }, fallback: string): Error {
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
  if (lower.includes("already pinned")) {
    return new ConflictError(msg);
  }
  return new ValidationError(msg);
}

async function notifyAttendanceApprovers(params: {
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>;
  ctx: AuthContext;
  requestType: "leave_request" | "attendance_regularization";
  notificationType: string;
  title: string;
  body: string;
  entityType: string;
  entityId: string;
  actionUrl: string;
}): Promise<void> {
  const { data: approverIds } = await params.supabase.rpc(
    "list_company_approver_ids",
    { p_request_type: params.requestType }
  );
  const recipients = Array.from(
    new Set(
      ((approverIds ?? []) as string[]).filter(
        (id) => id !== params.ctx.employee.id
      )
    )
  );
  await Promise.all(
    recipients.map((recipientEmployeeId) =>
      createNotification({
        companyId: params.ctx.company.id,
        recipientEmployeeId,
        type: params.notificationType,
        title: params.title,
        body: params.body,
        entityType: params.entityType,
        entityId: params.entityId,
        actionUrl: params.actionUrl,
      })
    )
  );
}

async function assertEmployeeInCompany(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  companyId: string,
  employeeId: string
): Promise<EmployeeDirectoryLite> {
  const { data, error } = await supabase
    .from("employees")
    .select(
      "id, employee_code, full_name, designation, reporting_manager_id, status"
    )
    .eq("company_id", companyId)
    .eq("id", employeeId)
    .is("deleted_at", null)
    .maybeSingle<EmployeeDirectoryLite>();

  if (error) {
    throw new Error(`Failed to verify employee: ${error.message}`);
  }
  if (!data) {
    throw new NotFoundError("Employee");
  }
  return data;
}

export async function getAttendancePolicy(
  ctx: AuthContext
): Promise<AttendancePolicyRow> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("attendance_policies")
    .select("*")
    .eq("company_id", ctx.company.id)
    .maybeSingle<AttendancePolicyRow>();

  if (error) {
    throw new Error(`Failed to load attendance policy: ${error.message}`);
  }
  return data ?? buildDefaultPolicy(ctx);
}

export async function upsertAttendancePolicy(
  ctx: AuthContext,
  input: z.infer<typeof updatePolicySchema>
): Promise<AttendancePolicyRow> {
  requirePermission(ctx, "attendance", "manage");
  const supabase = await createServerSupabaseClient();

  const { data, error } = await supabase
    .from("attendance_policies")
    .upsert(
      {
        company_id: ctx.company.id,
        rollout_date: input.rolloutDate,
        office_name: input.officeName || null,
        office_address: input.officeAddress || null,
        office_lat: input.officeLat ?? null,
        office_lng: input.officeLng ?? null,
        office_radius_m: input.officeRadiusM,
        default_home_exclusion_radius_m: input.defaultHomeExclusionRadiusM,
        default_attendance_mode: input.defaultAttendanceMode,
        shift_grace_minutes: input.shiftGraceMinutes,
        half_day_threshold_minutes: input.halfDayThresholdMinutes,
        full_day_threshold_minutes: input.fullDayThresholdMinutes,
        unknown_stop_threshold_minutes: input.unknownStopThresholdMinutes,
        max_gps_accuracy_m: input.maxGpsAccuracyM,
        require_selfie_on_punch: input.requireSelfieOnPunch,
        default_annual_leave_quota: input.defaultAnnualLeaveQuota,
        updated_by: ctx.employee.id,
      },
      { onConflict: "company_id" }
    )
    .select("*")
    .single<AttendancePolicyRow>();

  if (error || !data) {
    throw new Error(
      `Failed to save attendance policy: ${error?.message ?? "Unknown error"}`
    );
  }

  await writeAuditLog(ctx, {
    action: "attendance_policy.updated",
    entityType: "attendance_policy",
    entityId: data.id,
    newValues: {
      rollout_date: data.rollout_date,
      office_radius_m: data.office_radius_m,
      default_home_exclusion_radius_m: data.default_home_exclusion_radius_m,
      default_attendance_mode: data.default_attendance_mode,
      shift_grace_minutes: data.shift_grace_minutes,
      half_day_threshold_minutes: data.half_day_threshold_minutes,
      full_day_threshold_minutes: data.full_day_threshold_minutes,
      require_selfie_on_punch: data.require_selfie_on_punch,
    },
  });

  return data;
}

export async function getOwnAttendanceProfile(
  ctx: AuthContext
): Promise<EmployeeAttendanceProfileRow | null> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("employee_attendance_profiles")
    .select("*")
    .eq("company_id", ctx.company.id)
    .eq("employee_id", ctx.employee.id)
    .maybeSingle<EmployeeAttendanceProfileRow>();

  if (error) {
    throw new Error(
      `Failed to load employee attendance profile: ${error.message}`
    );
  }
  return data;
}

export async function listEmployeeAttendanceProfiles(
  ctx: AuthContext
): Promise<EmployeeAttendanceProfileView[]> {
  if (
    !hasPermission(ctx.permissions, "attendance", "view_pii") &&
    !hasPermission(ctx.permissions, "attendance", "manage")
  ) {
    throw new PermissionError("attendance", "view_pii");
  }

  const supabase = await createServerSupabaseClient();
  const [empRes, profRes] = await Promise.all([
    supabase
      .from("employees")
      .select(
        "id, employee_code, full_name, designation, reporting_manager_id, status"
      )
      .eq("company_id", ctx.company.id)
      .eq("status", "active")
      .is("deleted_at", null)
      .order("full_name", { ascending: true }),
    supabase
      .from("employee_attendance_profiles")
      .select("*")
      .eq("company_id", ctx.company.id),
  ]);

  if (empRes.error) {
    throw new Error(`Failed to load employees: ${empRes.error.message}`);
  }
  if (profRes.error) {
    throw new Error(
      `Failed to load attendance profiles: ${profRes.error.message}`
    );
  }

  const profileByEmpId = new Map<string, EmployeeAttendanceProfileRow>();
  for (const row of (profRes.data ?? []) as EmployeeAttendanceProfileRow[]) {
    profileByEmpId.set(row.employee_id, row);
  }

  return ((empRes.data ?? []) as EmployeeDirectoryLite[]).map((employee) => ({
    employee,
    profile: profileByEmpId.get(employee.id) ?? null,
  }));
}

export async function upsertEmployeeAttendanceProfile(
  ctx: AuthContext,
  input: z.infer<typeof upsertEmployeeProfileSchema>
): Promise<EmployeeAttendanceProfileRow> {
  requirePermission(ctx, "attendance", "manage");
  const supabase = await createServerSupabaseClient();
  await assertEmployeeInCompany(supabase, ctx.company.id, input.employeeId);

  const { data, error } = await supabase
    .from("employee_attendance_profiles")
    .upsert(
      {
        employee_id: input.employeeId,
        company_id: ctx.company.id,
        joining_date: input.joiningDate ?? null,
        home_address: input.homeAddress || null,
        home_lat: input.homeLat ?? null,
        home_lng: input.homeLng ?? null,
        home_exclusion_radius_m: input.homeExclusionRadiusM ?? null,
        attendance_mode: input.attendanceMode ?? null,
        updated_by: ctx.employee.id,
      },
      { onConflict: "employee_id" }
    )
    .select("*")
    .single<EmployeeAttendanceProfileRow>();

  if (error || !data) {
    throw new Error(
      `Failed to save employee attendance profile: ${error?.message ?? "Unknown error"}`
    );
  }

  await writeAuditLog(ctx, {
    action: "employee_attendance_profile.updated",
    entityType: "employee_attendance_profile",
    entityId: data.employee_id,
    newValues: {
      joining_date: data.joining_date,
      has_home_coords: data.home_lat != null && data.home_lng != null,
      home_exclusion_radius_m: data.home_exclusion_radius_m,
      attendance_mode: data.attendance_mode,
    },
  });

  return data;
}

export async function uploadAttendanceSelfie(
  ctx: AuthContext,
  params: {
    blob: Blob;
    mimeType?: string;
    checkpointDate: string;
    checkpointId?: string;
  }
): Promise<UploadSelfieResult> {
  requirePermission(ctx, "attendance", "punch");
  assertIsoDate(params.checkpointDate, "checkpointDate");

  const rawMime = (params.mimeType || params.blob.type || "")
    .trim()
    .toLowerCase();
  const ext = ALLOWED_SELFIE_MIME_EXT[rawMime];
  if (!ext) {
    throw new ValidationError(
      "Selfie must be a JPEG (image/jpeg) or WebP (image/webp) image."
    );
  }

  if (params.blob.size <= 0 || params.blob.size > MAX_SELFIE_BYTES) {
    throw new ValidationError("Selfie image must be between 1 byte and 5 MB.");
  }

  const checkpointId =
    params.checkpointId && UUID_RE.test(params.checkpointId)
      ? params.checkpointId
      : randomUUID();

  // Always build the storage path strictly on the server from auth context
  const storagePath = `${ctx.company.id}/${ctx.employee.id}/${params.checkpointDate}/${checkpointId}.${ext}`;
  const bytes = Buffer.from(await params.blob.arrayBuffer());

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.storage
    .from(ATTENDANCE_SELFIE_BUCKET)
    .upload(storagePath, bytes, {
      contentType: rawMime,
      upsert: false,
    });

  if (error) {
    throw new Error(`Failed to upload attendance selfie: ${error.message}`);
  }

  return {
    storagePath,
    checkpointId,
    mimeType: rawMime,
    sizeBytes: params.blob.size,
  };
}

export async function getSignedSelfieUrl(
  ctx: AuthContext,
  checkpointId: string
): Promise<string | null> {
  if (!UUID_RE.test(checkpointId)) {
    throw new ValidationError("Invalid checkpoint id.");
  }

  const supabase = await createServerSupabaseClient();
  const { data: checkpoint, error } = await supabase
    .from("location_checkpoints")
    .select("id, employee_id")
    .eq("company_id", ctx.company.id)
    .eq("id", checkpointId)
    .maybeSingle<{ id: string; employee_id: string }>();

  if (error) {
    throw new Error(`Failed to fetch checkpoint: ${error.message}`);
  }
  if (!checkpoint) {
    throw new NotFoundError("Checkpoint");
  }

  const isSelf = checkpoint.employee_id === ctx.employee.id;
  const canViewPii = hasPermission(ctx.permissions, "attendance", "view_pii");
  if (!isSelf && !canViewPii) {
    throw new PermissionError("attendance", "view_pii");
  }

  const { data: piiRows, error: piiError } = await supabase.rpc(
    "get_checkpoint_pii",
    { p_checkpoint_ids: [checkpoint.id] }
  );
  if (piiError) {
    throw new Error(`Failed to read selfie metadata: ${piiError.message}`);
  }

  const selfiePath =
    (
      (piiRows ?? []) as Array<{
        id: string;
        selfie_storage_path: string | null;
      }>
    )[0]?.selfie_storage_path ?? null;

  if (!selfiePath) {
    return null;
  }

  if (
    !selfiePath.startsWith(`${ctx.company.id}/`) ||
    selfiePath.includes("..")
  ) {
    throw new ValidationError("Invalid stored selfie path.");
  }

  const { data: signed, error: signError } = await supabase.storage
    .from(ATTENDANCE_SELFIE_BUCKET)
    .createSignedUrl(selfiePath, 300);

  if (signError || !signed?.signedUrl) {
    throw new Error(
      `Failed to generate signed selfie URL: ${signError?.message ?? "Unknown error"}`
    );
  }

  return signed.signedUrl;
}

export async function uploadEmployeeReferenceSelfie(
  ctx: AuthContext,
  params: {
    employeeId: string;
    blob: Blob;
    mimeType?: string;
  }
): Promise<{ storagePath: string }> {
  requirePermission(ctx, "attendance", "manage");
  if (!UUID_RE.test(params.employeeId)) {
    throw new ValidationError("Invalid employee id.");
  }

  const rawMime = (params.mimeType || params.blob.type || "")
    .trim()
    .toLowerCase();
  const ext = ALLOWED_SELFIE_MIME_EXT[rawMime];
  if (!ext) {
    throw new ValidationError(
      "Reference photo must be a JPEG (image/jpeg) or WebP (image/webp) image."
    );
  }
  if (params.blob.size <= 0 || params.blob.size > MAX_SELFIE_BYTES) {
    throw new ValidationError("Reference photo must be between 1 byte and 5 MB.");
  }

  const supabase = await createServerSupabaseClient();
  await assertEmployeeInCompany(supabase, ctx.company.id, params.employeeId);

  const { data: existingProfile } = await supabase
    .from("employee_attendance_profiles")
    .select("reference_selfie_path")
    .eq("company_id", ctx.company.id)
    .eq("employee_id", params.employeeId)
    .maybeSingle<{ reference_selfie_path: string | null }>();

  const storagePath = `${ctx.company.id}/${params.employeeId}/reference/ref-${randomUUID()}.${ext}`;
  const bytes = Buffer.from(await params.blob.arrayBuffer());

  // Storage RLS restricts authenticated INSERTs to folder[2] = self;
  // attendance.manage uses server-verified admin client to set another employee's reference photo.
  const admin = createAdminSupabaseClient();
  const { error: uploadErr } = await admin.storage
    .from(ATTENDANCE_SELFIE_BUCKET)
    .upload(storagePath, bytes, {
      contentType: rawMime,
      upsert: false,
    });

  if (uploadErr) {
    throw new Error(`Failed to upload reference photo: ${uploadErr.message}`);
  }

  const { error: upsertErr } = await supabase
    .from("employee_attendance_profiles")
    .upsert(
      {
        employee_id: params.employeeId,
        company_id: ctx.company.id,
        reference_selfie_path: storagePath,
        updated_by: ctx.employee.id,
      },
      { onConflict: "employee_id" }
    );

  if (upsertErr) {
    await admin.storage.from(ATTENDANCE_SELFIE_BUCKET).remove([storagePath]);
    throw new Error(
      `Failed to link reference photo to profile: ${upsertErr.message}`
    );
  }

  const oldPath = existingProfile?.reference_selfie_path;
  if (
    oldPath &&
    oldPath !== storagePath &&
    oldPath.startsWith(`${ctx.company.id}/${params.employeeId}/reference/`)
  ) {
    await admin.storage
      .from(ATTENDANCE_SELFIE_BUCKET)
      .remove([oldPath])
      .catch(() => {});
  }

  await writeAuditLog(ctx, {
    action: "employee_reference_selfie.updated",
    entityType: "employee_attendance_profile",
    entityId: params.employeeId,
    newValues: { has_reference_selfie: true },
  });

  return { storagePath };
}

export async function getEmployeeReferenceSelfieUrl(
  ctx: AuthContext,
  employeeId: string
): Promise<string | null> {
  if (!UUID_RE.test(employeeId)) {
    throw new ValidationError("Invalid employee id.");
  }

  const isSelf = employeeId === ctx.employee.id;
  const canViewPii =
    hasPermission(ctx.permissions, "attendance", "view_pii") ||
    hasPermission(ctx.permissions, "attendance", "manage");
  if (!isSelf && !canViewPii) {
    throw new PermissionError("attendance", "view_pii");
  }

  const supabase = await createServerSupabaseClient();
  const { data: profile, error } = await supabase
    .from("employee_attendance_profiles")
    .select("reference_selfie_path")
    .eq("company_id", ctx.company.id)
    .eq("employee_id", employeeId)
    .maybeSingle<{ reference_selfie_path: string | null }>();

  if (error) {
    throw new Error(`Failed to fetch attendance profile: ${error.message}`);
  }

  const refPath = profile?.reference_selfie_path ?? null;
  if (!refPath) return null;

  if (!refPath.startsWith(`${ctx.company.id}/`) || refPath.includes("..")) {
    throw new ValidationError("Invalid reference selfie path.");
  }

  const { data: signed, error: signErr } = await supabase.storage
    .from(ATTENDANCE_SELFIE_BUCKET)
    .createSignedUrl(refPath, 300);

  if (signErr || !signed?.signedUrl) {
    throw new Error(
      `Failed to sign reference selfie URL: ${signErr?.message ?? "Unknown error"}`
    );
  }

  return signed.signedUrl;
}

export async function getMyAttendanceOverview(
  ctx: AuthContext,
  options?: { year?: number; month?: number }
): Promise<MyAttendanceOverview> {
  requirePermission(ctx, "attendance", "view_own");
  const supabase = await createServerSupabaseClient();

  const todayDate = getCompanyLocalDate(
    new Date().toISOString(),
    ctx.company.timezone
  );
  const year = options?.year ?? getCalendarYear(todayDate);
  const month = options?.month ?? Number(todayDate.slice(5, 7));
  assertMonthParams(year, month);
  const { startDate, endDate } = getMonthBounds(year, month);
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;

  const [
    policy,
    profile,
    monthDaysRes,
    todayCheckpointsRes,
    holidaysRes,
    balancesRes,
    leaveRequestsRes,
    regularizationsRes,
  ] = await Promise.all([
    getAttendancePolicy(ctx),
    getOwnAttendanceProfile(ctx),
    supabase
      .from("attendance_days")
      .select("*")
      .eq("company_id", ctx.company.id)
      .eq("employee_id", ctx.employee.id)
      .gte("attendance_date", startDate)
      .lte("attendance_date", endDate)
      .order("attendance_date", { ascending: true }),
    supabase
      .from("location_checkpoints")
      .select(NON_PII_CHECKPOINT_COLUMNS)
      .eq("company_id", ctx.company.id)
      .eq("employee_id", ctx.employee.id)
      .eq("attendance_date", todayDate)
      .order("captured_at", { ascending: true }),
    supabase
      .from("company_holidays")
      .select("*")
      .eq("company_id", ctx.company.id)
      .gte("holiday_date", yearStart)
      .lte("holiday_date", yearEnd)
      .order("holiday_date", { ascending: true }),
    supabase
      .from("leave_balances")
      .select("*")
      .eq("company_id", ctx.company.id)
      .eq("employee_id", ctx.employee.id)
      .eq("year", year),
    supabase
      .from("leave_requests")
      .select(
        `
        *,
        employee:employees!leave_requests_employee_id_fkey (id, employee_code, full_name, designation),
        decider:employees!leave_requests_decided_by_fkey (id, full_name)
      `
      )
      .eq("company_id", ctx.company.id)
      .eq("employee_id", ctx.employee.id)
      .order("created_at", { ascending: false })
      .limit(30),
    supabase
      .from("approval_requests")
      .select("*")
      .eq("company_id", ctx.company.id)
      .eq("request_type", "attendance_regularization")
      .eq("requested_by", ctx.employee.id)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  if (monthDaysRes.error) {
    throw new Error(
      `Failed to load attendance history: ${monthDaysRes.error.message}`
    );
  }
  if (todayCheckpointsRes.error) {
    throw new Error(
      `Failed to load today's checkpoints: ${todayCheckpointsRes.error.message}`
    );
  }
  if (holidaysRes.error) {
    throw new Error(
      `Failed to load company holidays: ${holidaysRes.error.message}`
    );
  }
  if (balancesRes.error) {
    throw new Error(
      `Failed to load leave balances: ${balancesRes.error.message}`
    );
  }
  if (leaveRequestsRes.error) {
    throw new Error(
      `Failed to load leave requests: ${leaveRequestsRes.error.message}`
    );
  }
  if (regularizationsRes.error) {
    throw new Error(
      `Failed to load regularization requests: ${regularizationsRes.error.message}`
    );
  }

  const monthDays = (monthDaysRes.data ?? []) as AttendanceDayRow[];
  const holidays = (holidaysRes.data ?? []) as CompanyHolidayRow[];
  const todayDay =
    monthDays.find((d) => d.attendance_date === todayDate) ??
    (await supabase
      .from("attendance_days")
      .select("*")
      .eq("company_id", ctx.company.id)
      .eq("employee_id", ctx.employee.id)
      .eq("attendance_date", todayDate)
      .maybeSingle<AttendanceDayRow>()).data ??
    null;

  const todayCheckpoints = await attachAuthorizedCheckpointPii(
    supabase,
    ctx,
    (todayCheckpointsRes.data ?? []) as unknown as NonPiiCheckpointRow[]
  );

  const monthRegister = synthesizeMonthRegister({
    year,
    month,
    todayDate,
    rolloutDate: policy.rollout_date,
    joiningDate: profile?.joining_date ?? null,
    workingHours: resolveWorkingHours(ctx),
    holidays: holidays.map(toHolidayInput),
    recordedDays: monthDays.map(toAttendanceDayInput),
  });

  return {
    todayDate,
    year,
    month,
    policy,
    hasHomeCoords: profile?.home_lat != null && profile?.home_lng != null,
    effectiveMode: profile?.attendance_mode ?? policy.default_attendance_mode,
    todayDay,
    todayCheckpoints,
    monthRegister,
    leaveBalances: (balancesRes.data ?? []) as LeaveBalanceRow[],
    leaveRequests: (leaveRequestsRes.data ?? []) as unknown as LeaveRequestView[],
    regularizations: (regularizationsRes.data ?? []) as ApprovalRequestRow[],
    holidays,
  };
}

async function recoverDuplicateCheckpoint(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  ctx: AuthContext,
  clientSyncId: string,
  requireFound: boolean
): Promise<PunchCheckpointResult | null> {
  const { data: existingSync, error: fetchErr } = await supabase
    .from("location_checkpoints")
    .select(NON_PII_CHECKPOINT_COLUMNS)
    .eq("company_id", ctx.company.id)
    .eq("client_sync_id", clientSyncId)
    .maybeSingle<NonPiiCheckpointRow>();

  if (fetchErr) {
    throw new Error(
      `Failed to resolve duplicate checkpoint: ${fetchErr.message}`
    );
  }
  if (!existingSync) {
    if (requireFound) {
      // RLS hides other employees' checkpoints; surface 409 rather than 500
      throw new ConflictError("Duplicate client sync identifier.");
    }
    return null;
  }
  if (existingSync.employee_id !== ctx.employee.id) {
    throw new ConflictError("Duplicate client sync identifier.");
  }

  const [enriched] = await attachAuthorizedCheckpointPii(supabase, ctx, [
    existingSync,
  ]);
  const dayRes = existingSync.attendance_day_id
    ? await supabase
        .from("attendance_days")
        .select("*")
        .eq("company_id", ctx.company.id)
        .eq("id", existingSync.attendance_day_id)
        .maybeSingle<AttendanceDayRow>()
    : await supabase
        .from("attendance_days")
        .select("*")
        .eq("company_id", ctx.company.id)
        .eq("employee_id", ctx.employee.id)
        .eq("attendance_date", existingSync.attendance_date)
        .maybeSingle<AttendanceDayRow>();

  return {
    checkpoint: enriched,
    day: (dayRes.data ?? null) as AttendanceDayRow | null,
    blocked: existingSync.geofence_result === "blocked_override",
    blockReason: null,
    duplicate: true,
  };
}

export async function recordPunchCheckpoint(
  ctx: AuthContext,
  input: z.infer<typeof punchCheckpointSchema>,
  options?: {
    selfieFile?: { blob: Blob; mimeType?: string } | null;
    selfieStoragePath?: string | null;
  }
): Promise<PunchCheckpointResult> {
  requirePermission(ctx, "attendance", "punch");
  const supabase = await createServerSupabaseClient();

  const clientSyncId = input.clientSyncId?.trim() || null;
  if (clientSyncId) {
    const duplicateResult = await recoverDuplicateCheckpoint(
      supabase,
      ctx,
      clientSyncId,
      false
    );
    if (duplicateResult) {
      return duplicateResult;
    }
  }

  const capturedAt = input.capturedAt ?? new Date().toISOString();
  const { attendanceDate } = validatePunchCaptureWindow({
    capturedAt,
    timezone: ctx.company.timezone,
  });

  const [policy, profile, customerLocations, existingDayRes, holidayRes] =
    await Promise.all([
      getAttendancePolicy(ctx),
      getOwnAttendanceProfile(ctx),
      loadGeocodedCustomerLocations(supabase, ctx.company.id),
      supabase
        .from("attendance_days")
        .select("*")
        .eq("company_id", ctx.company.id)
        .eq("employee_id", ctx.employee.id)
        .eq("attendance_date", attendanceDate)
        .maybeSingle<AttendanceDayRow>(),
      supabase
        .from("company_holidays")
        .select("*")
        .eq("company_id", ctx.company.id)
        .eq("holiday_date", attendanceDate)
        .eq("is_active", true)
        .maybeSingle<CompanyHolidayRow>(),
    ]);

  if (existingDayRes.error) {
    throw new Error(
      `Failed to load attendance day: ${existingDayRes.error.message}`
    );
  }
  if (holidayRes.error) {
    throw new Error(`Failed to check holiday status: ${holidayRes.error.message}`);
  }

  const existingDay = existingDayRes.data ?? null;
  const effectiveMode =
    profile?.attendance_mode ?? policy.default_attendance_mode;
  const home =
    profile?.home_lat != null && profile?.home_lng != null
      ? {
          lat: Number(profile.home_lat),
          lng: Number(profile.home_lng),
          exclusionRadiusM:
            profile.home_exclusion_radius_m ??
            policy.default_home_exclusion_radius_m,
        }
      : null;
  const office =
    policy.office_lat != null && policy.office_lng != null
      ? {
          lat: Number(policy.office_lat),
          lng: Number(policy.office_lng),
          radiusM: policy.office_radius_m,
        }
      : null;

  // Always compute distances, customer match, geofence result, and flags server-side
  const evaluation = evaluatePunchGeofence({
    checkpointType: input.checkpointType,
    attendanceMode: effectiveMode,
    point: { lat: input.lat, lng: input.lng },
    accuracyM: input.accuracyM ?? null,
    home,
    office,
    customerLocations,
    maxGpsAccuracyM: policy.max_gps_accuracy_m,
  });

  if (!evaluation.allowed) {
    const { data: blockedRaw, error: blockedErr } = await supabase
      .from("location_checkpoints")
      .insert({
        company_id: ctx.company.id,
        employee_id: ctx.employee.id,
        attendance_day_id: existingDay?.id ?? null,
        attendance_date: attendanceDate,
        checkpoint_type: input.checkpointType,
        source: input.source,
        captured_at: capturedAt,
        lat: input.lat,
        lng: input.lng,
        accuracy_m: round2(input.accuracyM ?? null),
        distance_from_home_m: round2(evaluation.distanceFromHomeM),
        distance_from_office_m: round2(evaluation.distanceFromOfficeM),
        matched_customer_id: evaluation.customerMatch?.customerId ?? null,
        matched_customer_location_id:
          evaluation.customerMatch?.customerLocationId ?? null,
        matched_distance_m: round2(evaluation.customerMatch?.distanceM ?? null),
        service_visit_id: input.serviceVisitId ?? null,
        calendar_event_id: input.calendarEventId ?? null,
        label: input.label || null,
        selfie_storage_path: null,
        verification_status: "not_checked",
        verification_score: null,
        geofence_result: "blocked_override",
        flags: evaluation.flags,
        client_sync_id: clientSyncId,
        notes: input.notes || null,
      })
      .select(NON_PII_CHECKPOINT_COLUMNS)
      .single<NonPiiCheckpointRow>();

    if (blockedErr || !blockedRaw) {
      if (blockedErr?.code === "23505") {
        if (clientSyncId) {
          const recovered = await recoverDuplicateCheckpoint(
            supabase,
            ctx,
            clientSyncId,
            true
          );
          if (recovered) return recovered;
        }
        throw new ConflictError("Duplicate client sync identifier.");
      }
      throw new Error(
        `Failed to record blocked checkpoint: ${blockedErr?.message ?? "Unknown error"}`
      );
    }

    const [enriched] = await attachAuthorizedCheckpointPii(supabase, ctx, [
      blockedRaw,
    ]);
    return {
      checkpoint: enriched,
      day: existingDay,
      blocked: true,
      blockReason: evaluation.blockReason,
      duplicate: false,
    };
  }

  // Validate punch state transitions (including check_out >= check_in) before uploading any selfie
  validatePunchDayTransition({
    checkpointType: input.checkpointType,
    capturedAt,
    existingDay,
  });

  const isPunchDayTransition =
    input.checkpointType === "check_in" ||
    input.checkpointType === "check_out";
  if (options?.selfieStoragePath && !options.selfieFile) {
    if (
      !isRealSelfiePathForEmployee(
        options.selfieStoragePath,
        ctx.company.id,
        ctx.employee.id,
        attendanceDate
      )
    ) {
      throw new ValidationError("Invalid selfie storage path.");
    }
  }
  if (
    policy.require_selfie_on_punch &&
    isPunchDayTransition &&
    !options?.selfieFile &&
    !options?.selfieStoragePath
  ) {
    throw new ValidationError("A selfie is required to check in or check out.");
  }

  let selfieStoragePath: string | null = options?.selfieStoragePath ?? null;
  if (options?.selfieFile) {
    const uploaded = await uploadAttendanceSelfie(ctx, {
      blob: options.selfieFile.blob,
      mimeType: options.selfieFile.mimeType,
      checkpointDate: attendanceDate,
    });
    selfieStoragePath = uploaded.storagePath;
  }

  // Insert location_checkpoints BEFORE mutating attendance_days so a losing
  // concurrent client_sync_id request never overwrites attendance_days.
  const { data: insertedCp, error: cpErr } = await supabase
    .from("location_checkpoints")
    .insert({
      company_id: ctx.company.id,
      employee_id: ctx.employee.id,
      attendance_day_id: existingDay?.id ?? null,
      attendance_date: attendanceDate,
      checkpoint_type: input.checkpointType,
      source: input.source,
      captured_at: capturedAt,
      lat: input.lat,
      lng: input.lng,
      accuracy_m: round2(input.accuracyM ?? null),
      distance_from_home_m: round2(evaluation.distanceFromHomeM),
      distance_from_office_m: round2(evaluation.distanceFromOfficeM),
      matched_customer_id: evaluation.customerMatch?.customerId ?? null,
      matched_customer_location_id:
        evaluation.customerMatch?.customerLocationId ?? null,
      matched_distance_m: round2(evaluation.customerMatch?.distanceM ?? null),
      service_visit_id: input.serviceVisitId ?? null,
      calendar_event_id: input.calendarEventId ?? null,
      label: input.label || null,
      selfie_storage_path: selfieStoragePath,
      verification_status: "not_checked",
      verification_score: null,
      geofence_result: evaluation.geofenceResult,
      flags: evaluation.flags,
      client_sync_id: clientSyncId,
      notes: input.notes || null,
    })
    .select(NON_PII_CHECKPOINT_COLUMNS)
    .single<NonPiiCheckpointRow>();

  if (cpErr || !insertedCp) {
    if (cpErr?.code === "23505") {
      if (clientSyncId) {
        const recovered = await recoverDuplicateCheckpoint(
          supabase,
          ctx,
          clientSyncId,
          true
        );
        if (recovered) return recovered;
      }
      throw new ConflictError("Duplicate client sync identifier.");
    }
    throw new Error(
      `Failed to record location checkpoint: ${cpErr?.message ?? "Unknown error"}`
    );
  }

  const workingHours = resolveWorkingHours(ctx);
  const weekday = getLocalDayOfWeek(attendanceDate);
  const isDisabledWeekday = workingHours[weekday]
    ? !workingHours[weekday].enabled
    : weekday === "sunday";
  const holiday = holidayRes.data as CompanyHolidayRow | null;
  const isHolidayOrWeekOff =
    isDisabledWeekday ||
    Boolean(
      holiday &&
        (holiday.holiday_type === "public" || holiday.holiday_type === "company")
    );
  const isManager = hasPermission(ctx.permissions, "attendance", "manage");

  let resultingDay: AttendanceDayRow | null = existingDay;

  if (input.checkpointType === "check_in") {
    const outsideOffice = office
      ? evaluation.distanceFromOfficeM === null ||
        evaluation.distanceFromOfficeM > office.radiusM
      : evaluation.customerMatch !== null;
    const metrics = computeCheckInMetrics({
      capturedAt,
      timezone: ctx.company.timezone,
      workingHours,
      shiftGraceMinutes: policy.shift_grace_minutes,
      existingDay: existingDay ? toAttendanceDayInput(existingDay) : null,
      isHolidayOrWeekOff,
      outsideOffice,
    });
    const mergedFlags = Array.from(
      new Set([...metrics.flags, ...evaluation.flags])
    );
    const isFlagged = metrics.isFlagged || evaluation.flags.length > 0;

    if (existingDay) {
      // Preserve leave/holiday/week_off status on self updates (guard trigger blocks transitions)
      const keepStatus =
        !isManager && PROTECTED_SELF_STATUSES.has(existingDay.status);
      const updatePayload: Record<string, unknown> = {
        check_in_at: capturedAt,
        is_late: metrics.isLate,
        late_minutes: metrics.lateMinutes,
        is_field_duty: metrics.isFieldDuty,
        is_flagged: isFlagged,
        flags: mergedFlags,
      };
      if (!keepStatus) {
        updatePayload.status = metrics.status;
      }

      const { data: updatedDay, error: dayErr } = await supabase
        .from("attendance_days")
        .update(updatePayload)
        .eq("company_id", ctx.company.id)
        .eq("id", existingDay.id)
        .is("check_in_at", null)
        .select("*")
        .maybeSingle<AttendanceDayRow>();

      if (dayErr) {
        throw new Error(
          `Failed to update attendance day on check-in: ${dayErr.message}`
        );
      }
      if (!updatedDay) {
        throw new ValidationError("You have already checked in for this date.");
      }
      resultingDay = updatedDay;
    } else {
      const { data: insertedDay, error: dayErr } = await supabase
        .from("attendance_days")
        .insert({
          company_id: ctx.company.id,
          employee_id: ctx.employee.id,
          attendance_date: attendanceDate,
          status: metrics.status,
          computed_status: metrics.status,
          is_late: metrics.isLate,
          is_field_duty: metrics.isFieldDuty,
          leave_portion: "none",
          leave_pay_type: null,
          check_in_at: capturedAt,
          check_out_at: null,
          worked_minutes: 0,
          late_minutes: metrics.lateMinutes,
          is_flagged: isFlagged,
          flags: mergedFlags,
          is_manual_override: false,
          override_reason: null,
          overridden_by: null,
          overridden_at: null,
          source_leave_request_id: null,
        })
        .select("*")
        .single<AttendanceDayRow>();

      if (dayErr || !insertedDay) {
        if (dayErr?.code === "23505") {
          throw new ValidationError(
            "You have already checked in for this date."
          );
        }
        throw new Error(
          `Failed to create attendance day on check-in: ${dayErr?.message ?? "Unknown error"}`
        );
      }
      resultingDay = insertedDay;
    }
  } else if (input.checkpointType === "check_out" && existingDay?.check_in_at) {
    const metrics = computeCheckOutMetrics({
      checkInAt: existingDay.check_in_at,
      checkOutAt: capturedAt,
      halfDayThresholdMinutes: policy.half_day_threshold_minutes,
      fullDayThresholdMinutes: policy.full_day_threshold_minutes,
      existingDay: toAttendanceDayInput(existingDay),
    });
    const compOff = evaluateCompOffEligibility({
      isHolidayOrWeekOff,
      workedMinutes: metrics.workedMinutes,
      halfDayThresholdMinutes: policy.half_day_threshold_minutes,
      fullDayThresholdMinutes: policy.full_day_threshold_minutes,
    });
    const flagSet = new Set([...metrics.flags, ...evaluation.flags]);
    const hasSettledCompOff =
      flagSet.has("comp_off_credited") || flagSet.has("comp_off_dismissed");
    const shouldProposeCompOff = compOff.eligible && !hasSettledCompOff;
    if (shouldProposeCompOff) {
      flagSet.add("comp_off_eligible");
    }
    const mergedFlags = Array.from(flagSet);
    const isFlagged = metrics.isFlagged || evaluation.flags.length > 0 || shouldProposeCompOff;

    // Never send computed_status or leave/override fields during self check-out
    const keepStatus =
      !isManager && PROTECTED_SELF_STATUSES.has(existingDay.status);
    const updatePayload: Record<string, unknown> = {
      check_out_at: capturedAt,
      worked_minutes: metrics.workedMinutes,
      is_flagged: isFlagged,
      flags: mergedFlags,
    };
    if (!keepStatus) {
      updatePayload.status = metrics.status;
    }

    const { data: updatedDay, error: dayErr } = await supabase
      .from("attendance_days")
      .update(updatePayload)
      .eq("company_id", ctx.company.id)
      .eq("id", existingDay.id)
      .is("check_out_at", null)
      .select("*")
      .maybeSingle<AttendanceDayRow>();

    if (dayErr) {
      throw new Error(
        `Failed to update attendance day on check-out: ${dayErr.message}`
      );
    }
    if (!updatedDay) {
      throw new ValidationError("You have already checked out for this date.");
    }
    resultingDay = updatedDay;

    if (shouldProposeCompOff) {
      try {
        const hrs = Math.floor(metrics.workedMinutes / 60);
        const mins = metrics.workedMinutes % 60;
        const holidayDesc = holiday?.name
          ? `${holiday.name} (${attendanceDate})`
          : `week-off (${attendanceDate})`;
        await notifyAttendanceApprovers({
          supabase,
          ctx,
          requestType: "leave_request",
          notificationType: "attendance_comp_off_proposal",
          title: `Comp-Off eligible: ${ctx.employee.full_name} (+${compOff.creditDays}d)`,
          body: `Worked ${hrs}h ${mins}m on ${holidayDesc}. Review to credit +${compOff.creditDays} comp-off day(s).`,
          entityType: "attendance_day",
          entityId: updatedDay.id,
          actionUrl: "/admin/attendance?tab=approvals",
        });
      } catch {
        // Best-effort alert: day remains queued in comp-off proposals view.
      }
    }
  }

  let verificationStatus = insertedCp.verification_status;
  let verificationScore = insertedCp.verification_score;

  if (
    selfieStoragePath &&
    profile?.reference_selfie_path &&
    process.env.GEMINI_API_KEY
  ) {
    const verifyRes = await runGeminiSelfieVerification({
      companyId: ctx.company.id,
      employeeId: ctx.employee.id,
      employeeName: ctx.employee.full_name,
      checkpointId: insertedCp.id,
      selfieStoragePath,
      referenceSelfiePath: profile.reference_selfie_path,
    });
    verificationStatus = verifyRes.status;
    verificationScore = verifyRes.score;
  }

  const [enriched] = await attachAuthorizedCheckpointPii(supabase, ctx, [
    {
      ...insertedCp,
      verification_status: verificationStatus,
      verification_score: verificationScore,
    },
  ]);
  return {
    checkpoint: enriched,
    day: resultingDay,
    blocked: false,
    blockReason: null,
    duplicate: false,
  };
}

export async function applyManualOverride(
  ctx: AuthContext,
  input: z.infer<typeof manualOverrideSchema>
): Promise<AttendanceDayRow> {
  requirePermission(ctx, "attendance", "manage");
  const supabase = await createServerSupabaseClient();
  await assertEmployeeInCompany(supabase, ctx.company.id, input.employeeId);

  const { data: existing, error: fetchErr } = await supabase
    .from("attendance_days")
    .select("*")
    .eq("company_id", ctx.company.id)
    .eq("employee_id", input.employeeId)
    .eq("attendance_date", input.attendanceDate)
    .maybeSingle<AttendanceDayRow>();

  if (fetchErr) {
    throw new Error(`Failed to load attendance day: ${fetchErr.message}`);
  }

  const checkInAt =
    input.checkInAt !== undefined
      ? input.checkInAt
      : (existing?.check_in_at ?? null);
  const checkOutAt =
    input.checkOutAt !== undefined
      ? input.checkOutAt
      : (existing?.check_out_at ?? null);

  let workedMinutes = existing?.worked_minutes ?? 0;
  if (checkInAt && checkOutAt) {
    const startMs = Date.parse(checkInAt);
    const endMs = Date.parse(checkOutAt);
    if (endMs < startMs) {
      throw new ValidationError(
        "Check-out time cannot be earlier than check-in time."
      );
    }
    workedMinutes = Math.max(0, Math.floor((endMs - startMs) / 60000));
  }

  const flagSet = new Set<string>(existing?.flags ?? []);
  flagSet.add("manual_override");
  const nowIso = new Date().toISOString();

  const { data: saved, error: saveErr } = await supabase
    .from("attendance_days")
    .upsert(
      {
        company_id: ctx.company.id,
        employee_id: input.employeeId,
        attendance_date: input.attendanceDate,
        status: input.status,
        computed_status:
          existing?.computed_status ?? existing?.status ?? "absent",
        is_late: input.isLate ?? existing?.is_late ?? false,
        is_field_duty: input.isFieldDuty ?? existing?.is_field_duty ?? false,
        leave_portion: input.leavePortion ?? existing?.leave_portion ?? "none",
        leave_pay_type:
          input.leavePayType !== undefined
            ? input.leavePayType
            : (existing?.leave_pay_type ?? null),
        check_in_at: checkInAt,
        check_out_at: checkOutAt,
        worked_minutes: workedMinutes,
        flags: Array.from(flagSet),
        is_manual_override: true,
        override_reason: input.overrideReason,
        overridden_by: ctx.employee.id,
        overridden_at: nowIso,
        notes:
          input.notes !== undefined ? input.notes : (existing?.notes ?? null),
      },
      { onConflict: "company_id,employee_id,attendance_date" }
    )
    .select("*")
    .single<AttendanceDayRow>();

  if (saveErr || !saved) {
    throw new Error(
      `Failed to apply manual override: ${saveErr?.message ?? "Unknown error"}`
    );
  }

  await Promise.all([
    writeAuditLog(ctx, {
      action: "attendance_day.manual_override",
      entityType: "attendance_day",
      entityId: saved.id,
      previousValues: existing
        ? {
            status: existing.status,
            is_late: existing.is_late,
            is_field_duty: existing.is_field_duty,
            leave_portion: existing.leave_portion,
            leave_pay_type: existing.leave_pay_type,
          }
        : null,
      newValues: {
        status: saved.status,
        is_late: saved.is_late,
        is_field_duty: saved.is_field_duty,
        leave_portion: saved.leave_portion,
        leave_pay_type: saved.leave_pay_type,
        override_reason: saved.override_reason,
      },
      metadata: {
        employee_id: input.employeeId,
        attendance_date: input.attendanceDate,
      },
    }),
    input.employeeId !== ctx.employee.id
      ? createNotification({
          companyId: ctx.company.id,
          recipientEmployeeId: input.employeeId,
          type: "attendance_override",
          title: `Attendance updated for ${input.attendanceDate}`,
          body: `${ctx.employee.full_name} updated your status to ${input.status.replace(/_/g, " ")}.`,
          entityType: "attendance_day",
          entityId: saved.id,
          actionUrl: "/attendance",
        })
      : Promise.resolve(),
  ]);

  return saved;
}

async function buildMonthMusterRollInternal(
  ctx: AuthContext,
  params: { year: number; month: number; scopeAll: boolean }
): Promise<MonthMusterRoll> {
  assertMonthParams(params.year, params.month);
  const supabase = await createServerSupabaseClient();
  const { startDate, endDate } = getMonthBounds(params.year, params.month);
  const todayDate = getCompanyLocalDate(
    new Date().toISOString(),
    ctx.company.timezone
  );

  let empQuery = supabase
    .from("employees")
    .select(
      "id, employee_code, full_name, designation, reporting_manager_id, status, working_hours_override"
    )
    .eq("company_id", ctx.company.id)
    .eq("status", "active")
    .is("deleted_at", null)
    .order("full_name", { ascending: true });

  if (!params.scopeAll) {
    empQuery = empQuery.eq("reporting_manager_id", ctx.employee.id);
  }

  const canReadJoiningDate =
    hasPermission(ctx.permissions, "attendance", "view_pii") ||
    hasPermission(ctx.permissions, "attendance", "manage");

  const [policy, empRes, holidaysRes, daysRes, profilesRes] = await Promise.all([
    getAttendancePolicy(ctx),
    empQuery,
    supabase
      .from("company_holidays")
      .select("*")
      .eq("company_id", ctx.company.id)
      .gte("holiday_date", startDate)
      .lte("holiday_date", endDate)
      .order("holiday_date", { ascending: true }),
    supabase
      .from("attendance_days")
      .select("*")
      .eq("company_id", ctx.company.id)
      .gte("attendance_date", startDate)
      .lte("attendance_date", endDate),
    canReadJoiningDate
      ? supabase
          .from("employee_attendance_profiles")
          .select("employee_id, joining_date")
          .eq("company_id", ctx.company.id)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (empRes.error) {
    throw new Error(`Failed to load employees: ${empRes.error.message}`);
  }
  if (holidaysRes.error) {
    throw new Error(`Failed to load holidays: ${holidaysRes.error.message}`);
  }
  if (daysRes.error) {
    throw new Error(
      `Failed to load attendance days: ${daysRes.error.message}`
    );
  }
  if (profilesRes.error) {
    throw new Error(
      `Failed to load employee attendance profiles: ${profilesRes.error.message}`
    );
  }

  type EmployeeWithHoursLite = EmployeeDirectoryLite & {
    working_hours_override: Record<string, unknown> | null;
  };
  const employees = (empRes.data ?? []) as EmployeeWithHoursLite[];
  const holidays = (holidaysRes.data ?? []) as CompanyHolidayRow[];
  const holidayInputs = holidays.map(toHolidayInput);

  const joiningByEmp = new Map<string, string | null>();
  for (const row of (profilesRes.data ?? []) as Array<{
    employee_id: string;
    joining_date: string | null;
  }>) {
    joiningByEmp.set(row.employee_id, row.joining_date);
  }

  const daysByEmp = new Map<string, AttendanceDayRow[]>();
  for (const day of (daysRes.data ?? []) as AttendanceDayRow[]) {
    const list = daysByEmp.get(day.employee_id);
    if (list) {
      list.push(day);
    } else {
      daysByEmp.set(day.employee_id, [day]);
    }
  }

  const rows: MusterRollEmployeeRow[] = employees.map(
    ({ working_hours_override, ...employee }) => ({
      employee,
      days: synthesizeMonthRegister({
        year: params.year,
        month: params.month,
        todayDate,
        rolloutDate: policy.rollout_date,
        joiningDate: joiningByEmp.get(employee.id) ?? null,
        workingHours: mergeWorkingHours(
          ctx.company.working_hours,
          working_hours_override
        ),
        holidays: holidayInputs,
        recordedDays: (daysByEmp.get(employee.id) ?? []).map(
          toAttendanceDayInput
        ),
      }),
    })
  );

  return {
    year: params.year,
    month: params.month,
    todayDate,
    rolloutDate: policy.rollout_date,
    holidays,
    rows,
  };
}

export async function listMonthMusterRoll(
  ctx: AuthContext,
  params: { year: number; month: number }
): Promise<MonthMusterRoll> {
  const canViewAll =
    hasPermission(ctx.permissions, "attendance", "view_all") ||
    hasPermission(ctx.permissions, "attendance", "manage");
  const canViewTeam = hasPermission(ctx.permissions, "attendance", "view_team");
  if (!canViewAll && !canViewTeam) {
    throw new PermissionError("attendance", "view_team");
  }

  return buildMonthMusterRollInternal(ctx, {
    year: params.year,
    month: params.month,
    scopeAll: canViewAll,
  });
}

export async function listTodayBoard(
  ctx: AuthContext
): Promise<{ todayDate: string; rows: TodayBoardRow[] }> {
  const canViewAll =
    hasPermission(ctx.permissions, "attendance", "view_all") ||
    hasPermission(ctx.permissions, "attendance", "manage");
  const canViewTeam = hasPermission(ctx.permissions, "attendance", "view_team");
  if (!canViewAll && !canViewTeam) {
    throw new PermissionError("attendance", "view_team");
  }

  const supabase = await createServerSupabaseClient();
  const todayDate = getCompanyLocalDate(
    new Date().toISOString(),
    ctx.company.timezone
  );

  let empQuery = supabase
    .from("employees")
    .select(
      "id, employee_code, full_name, designation, reporting_manager_id, status"
    )
    .eq("company_id", ctx.company.id)
    .eq("status", "active")
    .is("deleted_at", null)
    .order("full_name", { ascending: true });

  if (!canViewAll) {
    empQuery = empQuery.eq("reporting_manager_id", ctx.employee.id);
  }

  const [empRes, daysRes, checkpointsRes] = await Promise.all([
    empQuery,
    supabase
      .from("attendance_days")
      .select("*")
      .eq("company_id", ctx.company.id)
      .eq("attendance_date", todayDate),
    supabase
      .from("location_checkpoints")
      .select(NON_PII_CHECKPOINT_COLUMNS)
      .eq("company_id", ctx.company.id)
      .eq("attendance_date", todayDate)
      .order("captured_at", { ascending: false }),
  ]);

  if (empRes.error) {
    throw new Error(`Failed to load employees: ${empRes.error.message}`);
  }
  if (daysRes.error) {
    throw new Error(`Failed to load today's attendance: ${daysRes.error.message}`);
  }
  if (checkpointsRes.error) {
    throw new Error(
      `Failed to load today's checkpoints: ${checkpointsRes.error.message}`
    );
  }

  const dayByEmp = new Map<string, AttendanceDayRow>();
  for (const day of (daysRes.data ?? []) as AttendanceDayRow[]) {
    dayByEmp.set(day.employee_id, day);
  }

  const latestByEmp = new Map<string, LocationCheckpointRow>();
  const countByEmp = new Map<string, number>();
  for (const cp of (checkpointsRes.data ?? []) as unknown as NonPiiCheckpointRow[]) {
    countByEmp.set(cp.employee_id, (countByEmp.get(cp.employee_id) ?? 0) + 1);
    if (!latestByEmp.has(cp.employee_id)) {
      latestByEmp.set(
        cp.employee_id,
        stripCheckpointPii(normalizeCheckpointRow(cp), {
          isSelf: false,
          canViewPii: false,
        })
      );
    }
  }

  const rows: TodayBoardRow[] = ((empRes.data ?? []) as EmployeeDirectoryLite[]).map(
    (employee) => {
      const day = dayByEmp.get(employee.id) ?? null;
      return {
        employee,
        status: day?.status ?? "not_punched",
        day,
        latestCheckpoint: latestByEmp.get(employee.id) ?? null,
        checkpointCount: countByEmp.get(employee.id) ?? 0,
      };
    }
  );

  return { todayDate, rows };
}

export async function getEmployeeRouteSummary(
  ctx: AuthContext,
  params: { employeeId: string; date: string }
): Promise<EmployeeRouteSummaryResult> {
  if (!UUID_RE.test(params.employeeId)) {
    throw new ValidationError("Invalid employee id.");
  }
  assertIsoDate(params.date, "date");

  const supabase = await createServerSupabaseClient();
  const employee = await assertEmployeeInCompany(
    supabase,
    ctx.company.id,
    params.employeeId
  );

  const isSelf = employee.id === ctx.employee.id;
  const canViewAll =
    hasPermission(ctx.permissions, "attendance", "view_all") ||
    hasPermission(ctx.permissions, "attendance", "manage");
  const canViewTeam = hasPermission(ctx.permissions, "attendance", "view_team");

  if (!isSelf && !canViewAll) {
    if (!canViewTeam || employee.reporting_manager_id !== ctx.employee.id) {
      throw new PermissionError("attendance", "view_all");
    }
  }

  const anchorMs = Date.parse(`${params.date}T00:00:00Z`);
  const windowStart = new Date(anchorMs - 24 * 60 * 60 * 1000).toISOString();
  const windowEnd = new Date(anchorMs + 48 * 60 * 60 * 1000).toISOString();

  const [policy, dayRes, checkpointsRes, customerLocations, eventsRes, visitsRes] =
    await Promise.all([
      getAttendancePolicy(ctx),
      supabase
        .from("attendance_days")
        .select("*")
        .eq("company_id", ctx.company.id)
        .eq("employee_id", employee.id)
        .eq("attendance_date", params.date)
        .maybeSingle<AttendanceDayRow>(),
      supabase
        .from("location_checkpoints")
        .select(NON_PII_CHECKPOINT_COLUMNS)
        .eq("company_id", ctx.company.id)
        .eq("employee_id", employee.id)
        .eq("attendance_date", params.date)
        .order("captured_at", { ascending: true }),
      loadGeocodedCustomerLocations(supabase, ctx.company.id),
      supabase
        .from("calendar_events")
        .select(
          `
          id,
          title,
          start_at,
          end_at,
          customer_id,
          customer:customers!calendar_events_customer_id_fkey (business_name)
        `
        )
        .eq("company_id", ctx.company.id)
        .eq("primary_employee_id", employee.id)
        .is("deleted_at", null)
        .neq("status", "cancelled")
        .gte("start_at", windowStart)
        .lte("start_at", windowEnd),
      supabase
        .from("service_visits")
        .select(
          `
          id,
          scheduled_start_at,
          visit_status,
          ticket:service_tickets!service_visits_ticket_id_fkey (
            ticket_number,
            customer_id,
            customer:customers!service_tickets_customer_id_fkey (business_name)
          )
        `
        )
        .eq("company_id", ctx.company.id)
        .eq("lead_engineer_id", employee.id)
        .gte("scheduled_start_at", windowStart)
        .lte("scheduled_start_at", windowEnd),
    ]);

  if (dayRes.error) {
    throw new Error(`Failed to load attendance day: ${dayRes.error.message}`);
  }
  if (checkpointsRes.error) {
    throw new Error(
      `Failed to load route checkpoints: ${checkpointsRes.error.message}`
    );
  }
  if (eventsRes.error) {
    throw new Error(
      `Failed to load scheduled events: ${eventsRes.error.message}`
    );
  }
  if (visitsRes.error) {
    throw new Error(
      `Failed to load scheduled visits: ${visitsRes.error.message}`
    );
  }

  const checkpoints = await attachAuthorizedCheckpointPii(
    supabase,
    ctx,
    (checkpointsRes.data ?? []) as unknown as NonPiiCheckpointRow[]
  );

  const routeCheckpoints: RouteCheckpointInput[] = checkpoints.map((cp) => ({
    id: cp.id,
    checkpointType: cp.checkpoint_type,
    source: cp.source,
    capturedAt: cp.captured_at,
    lat: cp.lat,
    lng: cp.lng,
    matchedCustomerId: cp.matched_customer_id,
    matchedCustomerLocationId: cp.matched_customer_location_id,
    serviceVisitId: cp.service_visit_id,
    calendarEventId: cp.calendar_event_id,
    label: cp.label,
    geofenceResult: cp.geofence_result,
    flags: cp.flags,
  }));

  type JoinedEvent = {
    id: string;
    title: string;
    start_at: string;
    end_at: string;
    customer_id: string | null;
    customer: { business_name: string } | Array<{ business_name: string }> | null;
  };
  const scheduledEvents: ScheduledEventInput[] = (
    (eventsRes.data ?? []) as unknown as JoinedEvent[]
  )
    .filter(
      (evt) =>
        getCompanyLocalDate(evt.start_at, ctx.company.timezone) === params.date
    )
    .map((evt) => {
      const cust = Array.isArray(evt.customer)
        ? (evt.customer[0] ?? null)
        : evt.customer;
      return {
        id: evt.id,
        title: evt.title,
        startAt: evt.start_at,
        endAt: evt.end_at,
        customerId: evt.customer_id,
        customerName: cust?.business_name ?? null,
      };
    });

  type JoinedVisit = {
    id: string;
    scheduled_start_at: string | null;
    visit_status: string;
    ticket:
      | {
          ticket_number: string;
          customer_id: string | null;
          customer:
            | { business_name: string }
            | Array<{ business_name: string }>
            | null;
        }
      | Array<{
          ticket_number: string;
          customer_id: string | null;
          customer:
            | { business_name: string }
            | Array<{ business_name: string }>
            | null;
        }>
      | null;
  };
  const scheduledVisits: ScheduledVisitInput[] = (
    (visitsRes.data ?? []) as unknown as JoinedVisit[]
  )
    .filter(
      (v) =>
        v.scheduled_start_at !== null &&
        getCompanyLocalDate(v.scheduled_start_at, ctx.company.timezone) ===
          params.date
    )
    .map((v) => {
      const ticket = Array.isArray(v.ticket) ? (v.ticket[0] ?? null) : v.ticket;
      const cust = ticket?.customer
        ? Array.isArray(ticket.customer)
          ? (ticket.customer[0] ?? null)
          : ticket.customer
        : null;
      return {
        id: v.id,
        ticketNumber: ticket?.ticket_number ?? "Visit",
        scheduledStartAt: v.scheduled_start_at,
        customerId: ticket?.customer_id ?? null,
        customerName: cust?.business_name ?? null,
        status: v.visit_status,
      };
    });

  const officeLocation =
    policy.office_lat != null && policy.office_lng != null
      ? {
          name: policy.office_name ?? "Office",
          lat: Number(policy.office_lat),
          lng: Number(policy.office_lng),
          radiusM: policy.office_radius_m,
        }
      : null;

  const summary = buildDailyRouteSummary({
    checkpoints: routeCheckpoints,
    customerLocations,
    officeLocation,
    scheduledEvents,
    scheduledVisits,
    unknownStopThresholdMinutes: policy.unknown_stop_threshold_minutes,
  });

  return {
    employee,
    date: params.date,
    day: (dayRes.data ?? null) as AttendanceDayRow | null,
    checkpoints,
    summary,
  };
}

export async function listCompanyHolidays(
  ctx: AuthContext,
  params?: { year?: number }
): Promise<CompanyHolidayRow[]> {
  const supabase = await createServerSupabaseClient();
  let query = supabase
    .from("company_holidays")
    .select("*")
    .eq("company_id", ctx.company.id)
    .order("holiday_date", { ascending: true });

  if (params?.year !== undefined) {
    if (!Number.isInteger(params.year) || params.year < 2000 || params.year > 2100) {
      throw new ValidationError("Year must be between 2000 and 2100.");
    }
    query = query
      .gte("holiday_date", `${params.year}-01-01`)
      .lte("holiday_date", `${params.year}-12-31`);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Failed to load company holidays: ${error.message}`);
  }
  return (data ?? []) as CompanyHolidayRow[];
}

export async function upsertCompanyHoliday(
  ctx: AuthContext,
  input: z.infer<typeof createHolidaySchema>
): Promise<CompanyHolidayRow> {
  requirePermission(ctx, "attendance", "manage");
  const supabase = await createServerSupabaseClient();

  const { data, error } = await supabase
    .from("company_holidays")
    .upsert(
      {
        company_id: ctx.company.id,
        holiday_date: input.holidayDate,
        name: input.name,
        holiday_type: input.holidayType,
        is_active: input.isActive,
        created_by: ctx.employee.id,
      },
      { onConflict: "company_id,holiday_date" }
    )
    .select("*")
    .single<CompanyHolidayRow>();

  if (error || !data) {
    throw new Error(
      `Failed to save company holiday: ${error?.message ?? "Unknown error"}`
    );
  }

  await writeAuditLog(ctx, {
    action: "company_holiday.upserted",
    entityType: "company_holiday",
    entityId: data.id,
    newValues: {
      holiday_date: data.holiday_date,
      name: data.name,
      holiday_type: data.holiday_type,
      is_active: data.is_active,
    },
  });

  return data;
}

export async function deleteCompanyHoliday(
  ctx: AuthContext,
  holidayId: string
): Promise<void> {
  requirePermission(ctx, "attendance", "manage");
  if (!UUID_RE.test(holidayId)) {
    throw new ValidationError("Invalid holiday id.");
  }

  const supabase = await createServerSupabaseClient();
  const { data: existing } = await supabase
    .from("company_holidays")
    .select("*")
    .eq("company_id", ctx.company.id)
    .eq("id", holidayId)
    .maybeSingle<CompanyHolidayRow>();

  if (!existing) {
    throw new NotFoundError("Company holiday");
  }

  const { error } = await supabase
    .from("company_holidays")
    .delete()
    .eq("company_id", ctx.company.id)
    .eq("id", holidayId);

  if (error) {
    throw new Error(`Failed to delete company holiday: ${error.message}`);
  }

  await writeAuditLog(ctx, {
    action: "company_holiday.deleted",
    entityType: "company_holiday",
    entityId: holidayId,
    previousValues: {
      holiday_date: existing.holiday_date,
      name: existing.name,
      holiday_type: existing.holiday_type,
    },
  });
}

export async function listLeaveBalances(
  ctx: AuthContext,
  params?: { employeeId?: string; year?: number }
): Promise<LeaveBalanceRow[]> {
  const supabase = await createServerSupabaseClient();
  const year =
    params?.year ??
    getCalendarYear(
      getCompanyLocalDate(new Date().toISOString(), ctx.company.timezone)
    );
  const targetEmployeeId = params?.employeeId ?? ctx.employee.id;

  const canViewAll =
    hasPermission(ctx.permissions, "attendance", "view_all") ||
    hasPermission(ctx.permissions, "attendance", "manage");
  const canViewTeam =
    hasPermission(ctx.permissions, "attendance", "view_team") ||
    hasPermission(ctx.permissions, "attendance", "approve");

  if (targetEmployeeId !== ctx.employee.id && !canViewAll) {
    if (!canViewTeam) {
      throw new PermissionError("attendance", "view_team");
    }
    const target = await assertEmployeeInCompany(
      supabase,
      ctx.company.id,
      targetEmployeeId
    );
    if (target.reporting_manager_id !== ctx.employee.id) {
      throw new PermissionError("attendance", "view_all");
    }
  }

  const { data, error } = await supabase
    .from("leave_balances")
    .select("*")
    .eq("company_id", ctx.company.id)
    .eq("employee_id", targetEmployeeId)
    .eq("year", year)
    .order("leave_type", { ascending: true });

  if (error) {
    throw new Error(`Failed to load leave balances: ${error.message}`);
  }
  return (data ?? []) as LeaveBalanceRow[];
}

export async function adjustLeaveBalance(
  ctx: AuthContext,
  input: z.infer<typeof adjustLeaveBalanceSchema>
): Promise<LeaveBalanceRow> {
  requirePermission(ctx, "attendance", "manage");
  const supabase = await createServerSupabaseClient();
  await assertEmployeeInCompany(supabase, ctx.company.id, input.employeeId);

  const { data: existing } = await supabase
    .from("leave_balances")
    .select("*")
    .eq("company_id", ctx.company.id)
    .eq("employee_id", input.employeeId)
    .eq("year", input.year)
    .eq("leave_type", input.leaveType)
    .maybeSingle<LeaveBalanceRow>();

  const { data, error } = await supabase
    .from("leave_balances")
    .upsert(
      {
        company_id: ctx.company.id,
        employee_id: input.employeeId,
        year: input.year,
        leave_type: input.leaveType,
        allocated_days: input.allocatedDays,
        carried_forward_days: input.carriedForwardDays,
        used_days: input.usedDays ?? existing?.used_days ?? 0,
      },
      { onConflict: "company_id,employee_id,year,leave_type" }
    )
    .select("*")
    .single<LeaveBalanceRow>();

  if (error || !data) {
    throw new Error(
      `Failed to adjust leave balance: ${error?.message ?? "Unknown error"}`
    );
  }

  await writeAuditLog(ctx, {
    action: "leave_balance.adjusted",
    entityType: "leave_balance",
    entityId: data.id,
    previousValues: existing
      ? {
          allocated_days: existing.allocated_days,
          carried_forward_days: existing.carried_forward_days,
          used_days: existing.used_days,
        }
      : null,
    newValues: {
      allocated_days: data.allocated_days,
      carried_forward_days: data.carried_forward_days,
      used_days: data.used_days,
    },
    metadata: {
      employee_id: input.employeeId,
      year: input.year,
      leave_type: input.leaveType,
    },
  });

  return data;
}

export async function submitLeaveRequest(
  ctx: AuthContext,
  input: z.infer<typeof createLeaveRequestSchema>
): Promise<LeaveRequestRow> {
  const supabase = await createServerSupabaseClient();

  const [holidaysRes, overlapsRes] = await Promise.all([
    supabase
      .from("company_holidays")
      .select("*")
      .eq("company_id", ctx.company.id)
      .gte("holiday_date", input.startDate)
      .lte("holiday_date", input.endDate),
    supabase
      .from("leave_requests")
      .select("id, start_date, end_date, is_half_day, half_day_period, status")
      .eq("company_id", ctx.company.id)
      .eq("employee_id", ctx.employee.id)
      .in("status", ["pending", "approved"])
      .lte("start_date", input.endDate)
      .gte("end_date", input.startDate),
  ]);

  if (holidaysRes.error) {
    throw new Error(
      `Failed to load holidays for leave dates: ${holidaysRes.error.message}`
    );
  }
  if (overlapsRes.error) {
    throw new Error(
      `Failed to check overlapping leave requests: ${overlapsRes.error.message}`
    );
  }

  const daysCount = countWorkingLeaveDays({
    startDate: input.startDate,
    endDate: input.endDate,
    isHalfDay: input.isHalfDay,
    workingHours: resolveWorkingHours(ctx),
    holidays: ((holidaysRes.data ?? []) as CompanyHolidayRow[]).map(
      toHolidayInput
    ),
  });

  if (daysCount <= 0) {
    throw new ValidationError(
      "Selected date range contains no working days after excluding week-offs and holidays."
    );
  }

  const overlaps = (overlapsRes.data ?? []) as Array<{
    id: string;
    start_date: string;
    is_half_day: boolean;
    half_day_period: string | null;
  }>;
  const hasConflict = overlaps.some(
    (existing) =>
      !(
        input.isHalfDay &&
        existing.is_half_day &&
        existing.start_date === input.startDate &&
        existing.half_day_period !== input.halfDayPeriod
      )
  );
  if (hasConflict) {
    throw new ValidationError(
      "You already have a pending or approved leave request overlapping these dates."
    );
  }

  // Step 1: Insert leave_requests with approval_request_id = null (required by RLS)
  const { data: leaveRequest, error: lrError } = await supabase
    .from("leave_requests")
    .insert({
      company_id: ctx.company.id,
      employee_id: ctx.employee.id,
      leave_type: input.leaveType,
      start_date: input.startDate,
      end_date: input.endDate,
      is_half_day: input.isHalfDay,
      half_day_period: input.isHalfDay ? (input.halfDayPeriod ?? null) : null,
      days_count: daysCount,
      reason: input.reason,
      status: "pending",
      approval_request_id: null,
      unavailability_id: null,
      decided_by: null,
      decided_at: null,
    })
    .select("*")
    .single<LeaveRequestRow>();

  if (lrError || !leaveRequest) {
    throw new Error(
      `Failed to submit leave request: ${lrError?.message ?? "Unknown error"}`
    );
  }

  // Step 2: Insert matching pending approval_requests row
  const { data: approvalRequest, error: arError } = await supabase
    .from("approval_requests")
    .insert({
      company_id: ctx.company.id,
      request_type: "leave_request",
      entity_type: "leave_request",
      entity_id: leaveRequest.id,
      requested_by: ctx.employee.id,
      status: "pending",
      reason: input.reason,
      payload: {
        leave_type: input.leaveType,
        start_date: input.startDate,
        end_date: input.endDate,
        is_half_day: input.isHalfDay,
        half_day_period: input.isHalfDay ? (input.halfDayPeriod ?? null) : null,
        days_count: daysCount,
      },
    })
    .select("id")
    .single<{ id: string }>();

  if (arError || !approvalRequest) {
    // Roll back orphan pending leave request by cancelling it
    await supabase
      .from("leave_requests")
      .update({ status: "cancelled" })
      .eq("id", leaveRequest.id)
      .eq("company_id", ctx.company.id)
      .eq("status", "pending");
    throw new Error(
      `Failed to create leave approval request: ${arError?.message ?? "Unknown error"}`
    );
  }

  // Step 3: Verified one-time link of approval_request_id on leave_requests
  const { data: linked, error: linkError } = await supabase
    .from("leave_requests")
    .update({ approval_request_id: approvalRequest.id })
    .eq("id", leaveRequest.id)
    .eq("company_id", ctx.company.id)
    .is("approval_request_id", null)
    .select("*")
    .single<LeaveRequestRow>();

  if (linkError || !linked) {
    // Best-effort cleanup of both pending rows so neither stays stuck unlinked
    await Promise.allSettled([
      supabase
        .from("leave_requests")
        .update({ status: "cancelled" })
        .eq("id", leaveRequest.id)
        .eq("company_id", ctx.company.id)
        .eq("status", "pending"),
      supabase
        .from("approval_requests")
        .update({ status: "cancelled" })
        .eq("id", approvalRequest.id)
        .eq("company_id", ctx.company.id)
        .eq("status", "pending"),
    ]);
    throw new Error(
      `Failed to link approval request to leave request: ${linkError?.message ?? "Unknown error"}`
    );
  }

  await Promise.all([
    notifyAttendanceApprovers({
      supabase,
      ctx,
      requestType: "leave_request",
      notificationType: "leave_requested",
      title: `Leave Request: ${ctx.employee.full_name}`,
      body: `${input.leaveType} leave (${daysCount} day${daysCount === 1 ? "" : "s"}, ${input.startDate} to ${input.endDate}): ${input.reason}`,
      entityType: "leave_request",
      entityId: linked.id,
      actionUrl: "/management/approvals",
    }),
    writeAuditLog(ctx, {
      action: "leave_request.submitted",
      entityType: "leave_request",
      entityId: linked.id,
      newValues: {
        leave_type: linked.leave_type,
        start_date: linked.start_date,
        end_date: linked.end_date,
        is_half_day: linked.is_half_day,
        half_day_period: linked.half_day_period,
        days_count: linked.days_count,
        approval_request_id: approvalRequest.id,
      },
    }),
  ]);

  return linked;
}

export async function listLeaveRequests(
  ctx: AuthContext,
  filters?: { scope?: "own" | "team" | "all"; status?: string; employeeId?: string }
): Promise<LeaveRequestView[]> {
  const scope = filters?.scope ?? "own";
  const canViewAll =
    hasPermission(ctx.permissions, "attendance", "view_all") ||
    hasPermission(ctx.permissions, "attendance", "manage");
  const canViewTeam =
    hasPermission(ctx.permissions, "attendance", "view_team") ||
    hasPermission(ctx.permissions, "attendance", "approve");

  if (scope === "all" && !canViewAll) {
    throw new PermissionError("attendance", "view_all");
  }
  if (scope === "team" && !canViewAll && !canViewTeam) {
    throw new PermissionError("attendance", "view_team");
  }

  const supabase = await createServerSupabaseClient();
  let teamIds: string[] | null = null;
  if (scope === "team") {
    const { data: teamRows, error: teamErr } = await supabase
      .from("employees")
      .select("id")
      .eq("company_id", ctx.company.id)
      .eq("reporting_manager_id", ctx.employee.id)
      .is("deleted_at", null);

    if (teamErr) {
      throw new Error(`Failed to load direct reports: ${teamErr.message}`);
    }
    teamIds = ((teamRows ?? []) as Array<{ id: string }>).map((row) => row.id);
    if (teamIds.length === 0) {
      return [];
    }
  }

  let query = supabase
    .from("leave_requests")
    .select(
      `
      *,
      employee:employees!leave_requests_employee_id_fkey (id, employee_code, full_name, designation),
      decider:employees!leave_requests_decided_by_fkey (id, full_name)
    `
    )
    .eq("company_id", ctx.company.id)
    .order("created_at", { ascending: false });

  if (scope === "own") {
    query = query.eq("employee_id", ctx.employee.id);
  } else if (teamIds !== null) {
    query = query.in("employee_id", teamIds);
  }
  if (filters?.employeeId && filters.employeeId !== "all") {
    query = query.eq("employee_id", filters.employeeId);
  }
  if (filters?.status && filters.status !== "all") {
    query = query.eq("status", filters.status);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Failed to load leave requests: ${error.message}`);
  }
  return (data ?? []) as unknown as LeaveRequestView[];
}

export async function decideLeaveRequest(
  ctx: AuthContext,
  input: z.infer<typeof decideLeaveSchema>
): Promise<LeaveRequestRow> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc("decide_leave_request", {
    p_leave_request_id: input.leaveRequestId,
    p_decision: input.decision,
    p_decision_note: input.decisionNote || null,
  });

  if (error || !data) {
    throw mapRpcError(error ?? { message: "Leave request not found" }, "Leave request");
  }

  const updated = data as LeaveRequestRow;
  if (updated.employee_id !== ctx.employee.id) {
    await createNotification({
      companyId: ctx.company.id,
      recipientEmployeeId: updated.employee_id,
      type: `leave_${input.decision}`,
      title: `Leave ${input.decision}: ${updated.start_date} to ${updated.end_date}`,
      body: input.decisionNote || updated.reason,
      entityType: "leave_request",
      entityId: updated.id,
      actionUrl: "/attendance",
    });
  }

  return updated;
}

export async function submitRegularizationRequest(
  ctx: AuthContext,
  input: z.infer<typeof createRegularizationSchema>
): Promise<ApprovalRequestRow> {
  const supabase = await createServerSupabaseClient();
  const { data: existingDay } = await supabase
    .from("attendance_days")
    .select("id")
    .eq("company_id", ctx.company.id)
    .eq("employee_id", ctx.employee.id)
    .eq("attendance_date", input.attendanceDate)
    .maybeSingle<{ id: string }>();

  const payload: Record<string, unknown> = {
    employee_id: ctx.employee.id,
    attendance_date: input.attendanceDate,
    status: input.requestedStatus,
  };
  if (input.isLate !== undefined) payload.is_late = input.isLate;
  if (input.isFieldDuty !== undefined) payload.is_field_duty = input.isFieldDuty;
  if (input.leavePortion !== undefined) payload.leave_portion = input.leavePortion;
  if (input.leavePayType !== undefined) payload.leave_pay_type = input.leavePayType;
  if (input.checkInAt !== undefined) payload.check_in_at = input.checkInAt;
  if (input.checkOutAt !== undefined) payload.check_out_at = input.checkOutAt;
  if (input.notes !== undefined) payload.notes = input.notes;

  const { data, error } = await supabase
    .from("approval_requests")
    .insert({
      company_id: ctx.company.id,
      request_type: "attendance_regularization",
      entity_type: "attendance_day",
      entity_id: existingDay?.id ?? randomUUID(),
      requested_by: ctx.employee.id,
      status: "pending",
      reason: input.reason,
      payload,
    })
    .select("*")
    .single<ApprovalRequestRow>();

  if (error || !data) {
    throw new Error(
      `Failed to submit regularization request: ${error?.message ?? "Unknown error"}`
    );
  }

  await Promise.all([
    notifyAttendanceApprovers({
      supabase,
      ctx,
      requestType: "attendance_regularization",
      notificationType: "attendance_regularization_requested",
      title: `Attendance Regularization: ${ctx.employee.full_name}`,
      body: `${input.attendanceDate} (${input.requestedStatus.replace(/_/g, " ")}): ${input.reason}`,
      entityType: "approval_request",
      entityId: data.id,
      actionUrl: "/management/approvals",
    }),
    writeAuditLog(ctx, {
      action: "attendance_regularization.submitted",
      entityType: "approval_request",
      entityId: data.id,
      newValues: {
        attendance_date: input.attendanceDate,
        requested_status: input.requestedStatus,
        reason: input.reason,
      },
    }),
  ]);

  return data;
}

export async function pinCustomerLocationCoords(
  ctx: AuthContext,
  input: z.infer<typeof pinCustomerLocationSchema>
): Promise<CustomerLocationRow> {
  requirePermission(ctx, "customers", "view");
  requirePermission(ctx, "attendance", "punch");
  const supabase = await createServerSupabaseClient();

  const { data, error } = await supabase.rpc("pin_customer_location_coords", {
    p_location_id: input.locationId,
    p_lat: input.lat,
    p_lng: input.lng,
    p_geo_source: input.geoSource,
  });

  if (error || !data) {
    throw mapRpcError(
      error ?? { message: "Customer location not found" },
      "Customer location"
    );
  }

  return data as CustomerLocationRow;
}

export async function buildMonthlyExportCsv(
  ctx: AuthContext,
  params: { year: number; month: number }
): Promise<{ filename: string; csv: string }> {
  requirePermission(ctx, "attendance", "export");
  const muster = await buildMonthMusterRollInternal(ctx, {
    year: params.year,
    month: params.month,
    scopeAll: true,
  });

  const csv = buildAttendanceCsv(
    muster.rows.map((row) => ({
      employeeCode: row.employee.employee_code,
      fullName: row.employee.full_name,
      designation: row.employee.designation,
      days: row.days,
    }))
  );

  await writeAuditLog(ctx, {
    action: "attendance_export.csv",
    entityType: "attendance_export",
    metadata: {
      year: params.year,
      month: params.month,
      row_count: muster.rows.length,
    },
  });

  const monthStr = String(params.month).padStart(2, "0");
  return {
    filename: `attendance-${params.year}-${monthStr}.csv`,
    csv,
  };
}

export type DispatchAttendanceState =
  | "checked_in"
  | "checked_out"
  | "on_leave"
  | "half_day"
  | "not_punched";

export interface DispatchCheckpointSnapshot {
  checkpointType: CheckpointType;
  capturedAt: string;
  lat: number;
  lng: number;
  locationLabel: string | null;
}

export interface DispatchAttendanceSnapshot {
  employeeId: string;
  state: DispatchAttendanceState;
  isFieldDuty: boolean;
  isLate: boolean;
  checkInAt: string | null;
  checkOutAt: string | null;
  latestCheckpoint: DispatchCheckpointSnapshot | null;
}

/**
 * Returns today's live attendance & latest non-PII field checkpoint keyed by employeeId
 * for Engineering Dispatch. Strictly respects RLS and never reads home PII or selfies.
 */
export async function listDispatchAttendanceSnapshots(
  ctx: AuthContext
): Promise<{
  todayDate: string;
  snapshotsByEmployee: Record<string, DispatchAttendanceSnapshot>;
}> {
  const canView =
    hasPermission(ctx.permissions, "service", "assign") ||
    hasPermission(ctx.permissions, "service", "view") ||
    hasPermission(ctx.permissions, "attendance", "view_team") ||
    hasPermission(ctx.permissions, "attendance", "view_all") ||
    hasPermission(ctx.permissions, "attendance", "manage");

  if (!canView) {
    throw new PermissionError("service", "view");
  }

  const supabase = await createServerSupabaseClient();
  const now = new Date();
  const todayDate = getCompanyLocalDate(now.toISOString(), ctx.company.timezone);
  const { dayStartIso, dayEndIso } = getDayBoundsInTimeZone(
    ctx.company.timezone,
    now
  );

  const [daysRes, checkpointsRes, leaveUnavailRes] = await Promise.all([
    supabase
      .from("attendance_days")
      .select(
        "employee_id, status, is_field_duty, is_late, check_in_at, check_out_at"
      )
      .eq("company_id", ctx.company.id)
      .eq("attendance_date", todayDate),
    supabase
      .from("location_checkpoints")
      .select(NON_PII_CHECKPOINT_COLUMNS)
      .eq("company_id", ctx.company.id)
      .eq("attendance_date", todayDate)
      .order("captured_at", { ascending: false }),
    supabase
      .from("employee_unavailability")
      .select("employee_id, type, start_at, end_at")
      .eq("company_id", ctx.company.id)
      .eq("type", "leave")
      .lte("start_at", dayEndIso)
      .gte("end_at", dayStartIso),
  ]);

  if (daysRes.error) {
    throw new Error(
      `Failed to load dispatch attendance: ${daysRes.error.message}`
    );
  }
  if (checkpointsRes.error) {
    throw new Error(
      `Failed to load dispatch checkpoints: ${checkpointsRes.error.message}`
    );
  }

  const latestCpByEmp = new Map<string, NonPiiCheckpointRow>();
  const customerIds = new Set<string>();
  const locationIds = new Set<string>();

  for (const cp of (checkpointsRes.data ?? []) as unknown as NonPiiCheckpointRow[]) {
    if (!latestCpByEmp.has(cp.employee_id)) {
      latestCpByEmp.set(cp.employee_id, cp);
      if (cp.matched_customer_id) customerIds.add(cp.matched_customer_id);
      if (cp.matched_customer_location_id) {
        locationIds.add(cp.matched_customer_location_id);
      }
    }
  }

  const [custRes, locRes] = await Promise.all([
    customerIds.size > 0
      ? supabase
          .from("customers")
          .select("id, business_name")
          .eq("company_id", ctx.company.id)
          .in("id", Array.from(customerIds))
      : Promise.resolve({ data: [] }),
    locationIds.size > 0
      ? supabase
          .from("customer_locations")
          .select("id, location_name")
          .eq("company_id", ctx.company.id)
          .in("id", Array.from(locationIds))
      : Promise.resolve({ data: [] }),
  ]);

  const customerNames = new Map<string, string>();
  for (const c of (custRes.data ?? []) as Array<{
    id: string;
    business_name: string;
  }>) {
    customerNames.set(c.id, c.business_name);
  }
  const locationNames = new Map<string, string>();
  for (const l of (locRes.data ?? []) as Array<{
    id: string;
    location_name: string;
  }>) {
    locationNames.set(l.id, l.location_name);
  }

  const onLeaveIds = new Set<string>(
    ((leaveUnavailRes.data ?? []) as Array<{ employee_id: string }>).map(
      (u) => u.employee_id
    )
  );

  const dayByEmp = new Map<
    string,
    {
      employee_id: string;
      status: AttendanceStatus;
      is_field_duty: boolean;
      is_late: boolean;
      check_in_at: string | null;
      check_out_at: string | null;
    }
  >();
  for (const d of (daysRes.data ?? []) as Array<{
    employee_id: string;
    status: AttendanceStatus;
    is_field_duty: boolean;
    is_late: boolean;
    check_in_at: string | null;
    check_out_at: string | null;
  }>) {
    dayByEmp.set(d.employee_id, d);
  }

  const allIds = new Set<string>([
    ...dayByEmp.keys(),
    ...latestCpByEmp.keys(),
    ...onLeaveIds,
  ]);

  const snapshotsByEmployee: Record<string, DispatchAttendanceSnapshot> = {};
  for (const employeeId of allIds) {
    const day = dayByEmp.get(employeeId) ?? null;
    const cp = latestCpByEmp.get(employeeId) ?? null;

    let state: DispatchAttendanceState = "not_punched";
    if (day) {
      if (day.check_in_at && !day.check_out_at) {
        state = "checked_in";
      } else if (day.check_in_at && day.check_out_at) {
        state = "checked_out";
      } else if (day.status === "paid_leave" || day.status === "unpaid_leave") {
        state = "on_leave";
      } else if (day.status === "half_day") {
        state = "half_day";
      }
    } else if (onLeaveIds.has(employeeId)) {
      state = "on_leave";
    }

    let latestCheckpoint: DispatchCheckpointSnapshot | null = null;
    if (cp) {
      const custName = cp.matched_customer_id
        ? customerNames.get(cp.matched_customer_id) ?? null
        : null;
      const locName = cp.matched_customer_location_id
        ? locationNames.get(cp.matched_customer_location_id) ?? null
        : null;
      const matchedLabel =
        custName && locName
          ? `${custName} · ${locName}`
          : custName ?? locName ?? null;
      const fallbackLabel =
        cp.label?.trim() ||
        (cp.distance_from_office_m !== null && cp.distance_from_office_m <= 300
          ? "Office"
          : null);

      latestCheckpoint = {
        checkpointType: cp.checkpoint_type,
        capturedAt: cp.captured_at,
        lat: cp.lat,
        lng: cp.lng,
        locationLabel: matchedLabel ?? fallbackLabel,
      };
    }

    snapshotsByEmployee[employeeId] = {
      employeeId,
      state,
      isFieldDuty: Boolean(day?.is_field_duty),
      isLate: Boolean(day?.is_late),
      checkInAt: day?.check_in_at ?? null,
      checkOutAt: day?.check_out_at ?? null,
      latestCheckpoint,
    };
  }

  return { todayDate, snapshotsByEmployee };
}

export interface CompOffProposalView {
  attendanceDayId: string;
  employee: {
    id: string;
    employee_code: string;
    full_name: string;
    designation: string;
  };
  attendanceDate: string;
  holidayName: string | null;
  workedMinutes: number;
  suggestedDays: 0.5 | 1;
}

export async function listPendingCompOffProposals(
  ctx: AuthContext
): Promise<CompOffProposalView[]> {
  requirePermission(ctx, "attendance", "manage");
  const supabase = await createServerSupabaseClient();

  const [policy, daysRes, employeesRes, holidaysRes] = await Promise.all([
    getAttendancePolicy(ctx),
    supabase
      .from("attendance_days")
      .select("*")
      .eq("company_id", ctx.company.id)
      .contains("flags", ["comp_off_eligible"])
      .order("attendance_date", { ascending: false })
      .limit(50),
    supabase
      .from("employees")
      .select("id, employee_code, full_name, designation")
      .eq("company_id", ctx.company.id)
      .is("deleted_at", null),
    supabase
      .from("company_holidays")
      .select("holiday_date, name, holiday_type, is_active")
      .eq("company_id", ctx.company.id)
      .eq("is_active", true),
  ]);

  if (daysRes.error) {
    throw new Error(
      `Failed to load comp-off proposals: ${daysRes.error.message}`
    );
  }

  const empMap = new Map<string, EmployeeDirectoryLite>();
  for (const emp of (employeesRes.data ?? []) as Array<{
    id: string;
    employee_code: string;
    full_name: string;
    designation: string;
  }>) {
    empMap.set(emp.id, { ...emp, reporting_manager_id: null, status: "active" });
  }

  const holidayMap = new Map<string, string>();
  for (const h of (holidaysRes.data ?? []) as Array<{
    holiday_date: string;
    name: string;
    holiday_type: string;
    is_active: boolean;
  }>) {
    if (h.holiday_type === "public" || h.holiday_type === "company") {
      holidayMap.set(h.holiday_date, h.name);
    }
  }

  const proposals: CompOffProposalView[] = [];
  for (const day of (daysRes.data ?? []) as AttendanceDayRow[]) {
    if (
      day.flags.includes("comp_off_credited") ||
      day.flags.includes("comp_off_dismissed")
    ) {
      continue;
    }
    const emp = empMap.get(day.employee_id);
    if (!emp) continue;

    const eligibility = evaluateCompOffEligibility({
      isHolidayOrWeekOff: true,
      workedMinutes: day.worked_minutes,
      halfDayThresholdMinutes: policy.half_day_threshold_minutes,
      fullDayThresholdMinutes: policy.full_day_threshold_minutes,
    });
    if (!eligibility.eligible || eligibility.creditDays === 0) continue;

    proposals.push({
      attendanceDayId: day.id,
      employee: {
        id: emp.id,
        employee_code: emp.employee_code,
        full_name: emp.full_name,
        designation: emp.designation,
      },
      attendanceDate: day.attendance_date,
      holidayName: holidayMap.get(day.attendance_date) ?? null,
      workedMinutes: day.worked_minutes,
      suggestedDays: eligibility.creditDays,
    });
  }

  return proposals;
}

export async function decideCompOffProposal(
  ctx: AuthContext,
  input: z.infer<typeof decideCompOffSchema>
): Promise<{ attendanceDayId: string; status: "credited" | "dismissed"; creditDays: number }> {
  requirePermission(ctx, "attendance", "manage");
  const supabase = await createServerSupabaseClient();

  const [{ data: day, error: dayErr }, policy] = await Promise.all([
    supabase
      .from("attendance_days")
      .select("*")
      .eq("company_id", ctx.company.id)
      .eq("id", input.attendanceDayId)
      .maybeSingle<AttendanceDayRow>(),
    getAttendancePolicy(ctx),
  ]);

  if (dayErr) {
    throw new Error(`Failed to fetch attendance day: ${dayErr.message}`);
  }
  if (!day) {
    throw new NotFoundError("Attendance day");
  }
  if (day.flags.includes("comp_off_credited")) {
    throw new ConflictError("Comp-off has already been credited for this day.");
  }
  if (day.flags.includes("comp_off_dismissed")) {
    throw new ConflictError("Comp-off proposal has already been dismissed.");
  }

  const nextBaseFlags = day.flags.filter((f) => f !== "comp_off_eligible");

  if (input.decision === "dismiss") {
    const nextFlags = Array.from(
      new Set([...nextBaseFlags, "comp_off_dismissed"])
    );
    const { error: updateErr } = await supabase
      .from("attendance_days")
      .update({ flags: nextFlags })
      .eq("company_id", ctx.company.id)
      .eq("id", day.id);

    if (updateErr) {
      throw new Error(
        `Failed to dismiss comp-off proposal: ${updateErr.message}`
      );
    }

    await writeAuditLog(ctx, {
      action: "comp_off.dismissed",
      entityType: "attendance_day",
      entityId: day.id,
      previousValues: { flags: day.flags },
      newValues: { flags: nextFlags },
      metadata: {
        employee_id: day.employee_id,
        attendance_date: day.attendance_date,
        note: input.note ?? null,
      },
    });

    return { attendanceDayId: day.id, status: "dismissed", creditDays: 0 };
  }

  const computed = evaluateCompOffEligibility({
    isHolidayOrWeekOff: true,
    workedMinutes: day.worked_minutes,
    halfDayThresholdMinutes: policy.half_day_threshold_minutes,
    fullDayThresholdMinutes: policy.full_day_threshold_minutes,
  });
  const creditDays =
    input.creditDays ?? (computed.creditDays > 0 ? computed.creditDays : 0.5);
  const year = getCalendarYear(day.attendance_date);

  const { data: existingBalance } = await supabase
    .from("leave_balances")
    .select("*")
    .eq("company_id", ctx.company.id)
    .eq("employee_id", day.employee_id)
    .eq("year", year)
    .eq("leave_type", "comp_off")
    .maybeSingle<LeaveBalanceRow>();

  const nextAllocated =
    Number(existingBalance?.allocated_days ?? 0) + creditDays;

  const { error: balErr } = await supabase.from("leave_balances").upsert(
    {
      company_id: ctx.company.id,
      employee_id: day.employee_id,
      year,
      leave_type: "comp_off",
      allocated_days: nextAllocated,
      carried_forward_days: existingBalance?.carried_forward_days ?? 0,
      used_days: existingBalance?.used_days ?? 0,
    },
    { onConflict: "company_id,employee_id,year,leave_type" }
  );

  if (balErr) {
    throw new Error(`Failed to credit comp-off balance: ${balErr.message}`);
  }

  const nextFlags = Array.from(
    new Set([...nextBaseFlags, "comp_off_credited"])
  );
  const { error: dayUpdateErr } = await supabase
    .from("attendance_days")
    .update({ flags: nextFlags })
    .eq("company_id", ctx.company.id)
    .eq("id", day.id);

  if (dayUpdateErr) {
    throw new Error(
      `Failed to finalize comp-off flag on attendance day: ${dayUpdateErr.message}`
    );
  }

  await Promise.all([
    writeAuditLog(ctx, {
      action: "comp_off.credited",
      entityType: "attendance_day",
      entityId: day.id,
      previousValues: {
        allocated_days: existingBalance?.allocated_days ?? 0,
        flags: day.flags,
      },
      newValues: {
        allocated_days: nextAllocated,
        credit_days: creditDays,
        flags: nextFlags,
      },
      metadata: {
        employee_id: day.employee_id,
        attendance_date: day.attendance_date,
        year,
        note: input.note ?? null,
      },
    }),
    day.employee_id !== ctx.employee.id
      ? createNotification({
          companyId: ctx.company.id,
          recipientEmployeeId: day.employee_id,
          type: "comp_off_credited",
          title: `+${creditDays} Comp-Off credited (${day.attendance_date})`,
          body: `${ctx.employee.full_name} approved +${creditDays} comp-off day(s) for working on ${day.attendance_date}.`,
          entityType: "attendance_day",
          entityId: day.id,
          actionUrl: "/attendance",
        })
      : Promise.resolve(),
  ]);

  return { attendanceDayId: day.id, status: "credited", creditDays };
}

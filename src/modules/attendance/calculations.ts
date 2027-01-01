import type {
  AttendanceDayRow,
  AttendanceStatus,
  HolidayType,
  LeavePayType,
  LeavePortion,
} from "@/core/db/types";

export type WorkingHoursMap = Record<
  string,
  { enabled: boolean; start: string | null; end: string | null }
>;

export interface CompanyHolidayInput {
  holidayDate: string;
  name: string;
  holidayType: HolidayType;
  isActive: boolean;
}

export interface AttendanceDayInput {
  attendanceDate: string;
  status: AttendanceStatus;
  isLate: boolean;
  isFieldDuty: boolean;
  leavePortion: LeavePortion;
  leavePayType: LeavePayType | null;
  checkInAt: string | null;
  checkOutAt: string | null;
  workedMinutes: number;
  lateMinutes: number;
  isFlagged: boolean;
  flags: string[];
  isManualOverride: boolean;
}

export interface CheckInMetrics {
  attendanceDate: string;
  status: AttendanceStatus;
  isLate: boolean;
  lateMinutes: number;
  isFieldDuty: boolean;
  isFlagged: boolean;
  flags: string[];
}

export interface CheckOutMetrics {
  status: AttendanceStatus;
  workedMinutes: number;
  isFlagged: boolean;
  flags: string[];
  leavePortion: LeavePortion;
  leavePayType: LeavePayType | null;
}

export type SynthesizedDayStatus =
  | AttendanceStatus
  | "not_punched"
  | "not_applicable";

export interface SynthesizedEmployeeDay {
  attendanceDate: string;
  status: SynthesizedDayStatus;
  day: AttendanceDayInput | null;
  holidayName: string | null;
  isMissingCheckout: boolean;
}

export interface MonthlyCsvSummaryInput {
  employeeCode: string;
  fullName: string;
  designation: string;
  days: SynthesizedEmployeeDay[];
}

const WEEKDAY_NAMES = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
] as const;

const CSV_HEADERS = [
  "Employee Code",
  "Name",
  "Designation",
  "Full Days Worked",
  "Half Days Worked",
  "Paid Leave Days",
  "Unpaid Leave Days",
  "Holidays",
  "Week Offs",
  "Absent",
  "Late Days",
  "Field Duty Days",
  "Short Hours Days",
  "Missing Checkouts",
  "Flagged Punches",
  "Manual Overrides",
  "Total Worked Hours",
] as const;

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;
const CSV_QUOTE_RE = /[,"\n\r]/;

/** Maps a database attendance_days row into the pure calculation input shape. */
export function toAttendanceDayInput(
  row: AttendanceDayRow
): AttendanceDayInput {
  return {
    attendanceDate: row.attendance_date,
    status: row.status,
    isLate: row.is_late,
    isFieldDuty: row.is_field_duty,
    leavePortion: row.leave_portion,
    leavePayType: row.leave_pay_type,
    checkInAt: row.check_in_at,
    checkOutAt: row.check_out_at,
    workedMinutes: row.worked_minutes,
    lateMinutes: row.late_minutes,
    isFlagged: row.is_flagged,
    flags: [...row.flags],
    isManualOverride: row.is_manual_override,
  };
}

function parseIsoDateParts(dateStr: string): {
  year: number;
  month: number;
  day: number;
} {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) {
    throw new Error(`Invalid YYYY-MM-DD date string: "${dateStr}"`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    throw new Error(`Non-existent calendar date: "${dateStr}"`);
  }
  return { year, month, day };
}

function formatUtcDateParts(date: Date): string {
  const year = String(date.getUTCFullYear()).padStart(4, "0");
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseTimeMinutes(hhmm: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) {
    throw new Error(`Invalid HH:MM time string: "${hhmm}"`);
  }
  return Number(match[1]) * 60 + Number(match[2]);
}

function isMandatoryHoliday(holiday: CompanyHolidayInput): boolean {
  return (
    holiday.isActive &&
    (holiday.holidayType === "public" || holiday.holidayType === "company")
  );
}

function isWorkingWeekday(
  dateStr: string,
  workingHours: WorkingHoursMap
): boolean {
  const weekday = getLocalDayOfWeek(dateStr);
  const config = workingHours[weekday];
  return config ? config.enabled : weekday !== "sunday";
}

function parseTimestamp(isoTimestamp: string): Date {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid ISO timestamp: "${isoTimestamp}"`);
  }
  return date;
}

/** Formats an ISO timestamp as YYYY-MM-DD in the company's configured IANA timezone. */
export function getCompanyLocalDate(
  isoTimestamp: string,
  timezone: string
): string {
  const date = parseTimestamp(isoTimestamp);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;
  if (!year || !month || !day) {
    throw new Error(`Failed to format local date for timezone "${timezone}"`);
  }
  return `${year}-${month}-${day}`;
}

/** Formats an ISO timestamp as 24-hour HH:MM in the company's configured IANA timezone. */
export function getCompanyLocalTimeHHMM(
  isoTimestamp: string,
  timezone: string
): string {
  const date = parseTimestamp(isoTimestamp);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    hourCycle: "h23",
  }).formatToParts(date);

  const rawHour = parts.find((p) => p.type === "hour")?.value;
  const minute = parts.find((p) => p.type === "minute")?.value;
  if (!rawHour || !minute) {
    throw new Error(`Failed to format local time for timezone "${timezone}"`);
  }
  const hour = rawHour === "24" ? "00" : rawHour.padStart(2, "0");
  return `${hour}:${minute.padStart(2, "0")}`;
}

/** Extracts the calendar year directly from a YYYY-MM-DD date string without timezone drift. */
export function getCalendarYear(dateStr: string): number {
  return parseIsoDateParts(dateStr).year;
}

/** Returns the lowercase English weekday name (matching WorkingHoursMap keys) for a YYYY-MM-DD date. */
export function getLocalDayOfWeek(dateStr: string): string {
  const { year, month, day } = parseIsoDateParts(dateStr);
  const utcDay = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return WEEKDAY_NAMES[utcDay];
}

/**
 * Counts working leave days across [startDate, endDate], skipping disabled weekdays and
 * active public/company holidays (optional and inactive holidays are NOT skipped).
 */
export function countWorkingLeaveDays(params: {
  startDate: string;
  endDate: string;
  isHalfDay: boolean;
  workingHours: WorkingHoursMap;
  holidays: CompanyHolidayInput[];
}): number {
  if (params.isHalfDay) {
    return 0.5;
  }
  if (params.endDate < params.startDate) {
    return 0;
  }

  const holidayDates = new Set(
    params.holidays.filter(isMandatoryHoliday).map((h) => h.holidayDate)
  );

  const start = parseIsoDateParts(params.startDate);
  const end = parseIsoDateParts(params.endDate);
  const cursor = new Date(Date.UTC(start.year, start.month - 1, start.day));
  const endMs = Date.UTC(end.year, end.month - 1, end.day);

  let count = 0;
  while (cursor.getTime() <= endMs) {
    const dateStr = formatUtcDateParts(cursor);
    if (
      isWorkingWeekday(dateStr, params.workingHours) &&
      !holidayDates.has(dateStr)
    ) {
      count += 1;
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return count;
}

/** Computes attendance status, lateness, field-duty flag, and warning flags on check-in. */
export function computeCheckInMetrics(params: {
  capturedAt: string;
  timezone: string;
  workingHours: WorkingHoursMap;
  shiftGraceMinutes: number;
  existingDay: AttendanceDayInput | null;
  isHolidayOrWeekOff: boolean;
  outsideOffice: boolean;
}): CheckInMetrics {
  const attendanceDate = getCompanyLocalDate(params.capturedAt, params.timezone);
  const weekday = getLocalDayOfWeek(attendanceDate);
  const shiftConfig = params.workingHours[weekday];

  let lateMinutes = 0;
  if (!params.isHolidayOrWeekOff && shiftConfig?.enabled && shiftConfig.start) {
    const actualMinutes = parseTimeMinutes(
      getCompanyLocalTimeHHMM(params.capturedAt, params.timezone)
    );
    const shiftStartMinutes = parseTimeMinutes(shiftConfig.start);
    lateMinutes = Math.max(
      0,
      actualMinutes - (shiftStartMinutes + params.shiftGraceMinutes)
    );
  }

  const flagSet = new Set<string>(params.existingDay?.flags ?? []);
  if (params.isHolidayOrWeekOff) {
    flagSet.add("punched_on_non_working_day");
  }
  if (params.existingDay?.leavePortion === "full") {
    flagSet.add("punched_on_leave");
  }

  const flags = Array.from(flagSet);
  const status: AttendanceStatus = params.existingDay?.isManualOverride
    ? params.existingDay.status
    : "present";

  return {
    attendanceDate,
    status,
    isLate: lateMinutes > 0,
    lateMinutes,
    isFieldDuty: Boolean(params.outsideOffice),
    isFlagged: Boolean(params.existingDay?.isFlagged) || flags.length > 0,
    flags,
  };
}

/** Computes worked duration, threshold-based status, and short-hours flag on check-out. */
export function computeCheckOutMetrics(params: {
  checkInAt: string;
  checkOutAt: string;
  halfDayThresholdMinutes: number;
  fullDayThresholdMinutes: number;
  existingDay: AttendanceDayInput;
}): CheckOutMetrics {
  const checkInMs = Date.parse(params.checkInAt);
  const checkOutMs = Date.parse(params.checkOutAt);
  if (Number.isNaN(checkInMs) || Number.isNaN(checkOutMs)) {
    throw new Error("Invalid checkInAt or checkOutAt timestamp");
  }

  const workedMinutes = Math.max(0, Math.floor((checkOutMs - checkInMs) / 60000));
  const { leavePortion, leavePayType } = params.existingDay;

  if (params.existingDay.isManualOverride) {
    return {
      status: params.existingDay.status,
      workedMinutes,
      isFlagged: params.existingDay.isFlagged,
      flags: [...params.existingDay.flags],
      leavePortion,
      leavePayType,
    };
  }

  const hadShortHours = params.existingDay.flags.includes("short_hours");
  const flagSet = new Set(
    params.existingDay.flags.filter((flag) => flag !== "short_hours")
  );

  let status: AttendanceStatus;
  if (workedMinutes < params.halfDayThresholdMinutes) {
    status = "half_day";
  } else if (workedMinutes < params.fullDayThresholdMinutes) {
    status = "present";
    flagSet.add("short_hours");
  } else {
    status = "present";
  }

  const flags = Array.from(flagSet);
  const isFlagged =
    flags.length > 0 || (params.existingDay.isFlagged && !hadShortHours);

  return {
    status,
    workedMinutes,
    isFlagged,
    flags,
    leavePortion,
    leavePayType,
  };
}

/** Synthesizes a complete calendar-month register, filling unpunched past days deterministically. */
export function synthesizeMonthRegister(params: {
  year: number;
  month: number;
  todayDate: string;
  rolloutDate: string;
  joiningDate: string | null;
  workingHours: WorkingHoursMap;
  holidays: CompanyHolidayInput[];
  recordedDays: AttendanceDayInput[];
}): SynthesizedEmployeeDay[] {
  const daysInMonth = new Date(
    Date.UTC(params.year, params.month, 0)
  ).getUTCDate();
  const cutoff =
    params.joiningDate && params.joiningDate > params.rolloutDate
      ? params.joiningDate
      : params.rolloutDate;

  const holidayByDate = new Map<string, CompanyHolidayInput>();
  for (const holiday of params.holidays) {
    if (isMandatoryHoliday(holiday)) {
      holidayByDate.set(holiday.holidayDate, holiday);
    }
  }

  const recordedByDate = new Map<string, AttendanceDayInput>();
  for (const day of params.recordedDays) {
    recordedByDate.set(day.attendanceDate, day);
  }

  const yearStr = String(params.year).padStart(4, "0");
  const monthStr = String(params.month).padStart(2, "0");
  const result: SynthesizedEmployeeDay[] = [];

  for (let dayNum = 1; dayNum <= daysInMonth; dayNum += 1) {
    const dateStr = `${yearStr}-${monthStr}-${String(dayNum).padStart(2, "0")}`;
    const recorded = recordedByDate.get(dateStr) ?? null;
    const holiday = holidayByDate.get(dateStr) ?? null;

    if (dateStr < cutoff) {
      result.push({
        attendanceDate: dateStr,
        status: "not_applicable",
        day: null,
        holidayName: null,
        isMissingCheckout: false,
      });
      continue;
    }

    if (recorded) {
      result.push({
        attendanceDate: dateStr,
        status: recorded.status,
        day: recorded,
        holidayName: holiday?.name ?? null,
        isMissingCheckout:
          recorded.checkInAt !== null &&
          recorded.checkOutAt === null &&
          dateStr < params.todayDate,
      });
      continue;
    }

    if (dateStr === params.todayDate) {
      result.push({
        attendanceDate: dateStr,
        status: "not_punched",
        day: null,
        holidayName: holiday?.name ?? null,
        isMissingCheckout: false,
      });
      continue;
    }

    if (dateStr > params.todayDate) {
      result.push({
        attendanceDate: dateStr,
        status: "not_applicable",
        day: null,
        holidayName: holiday?.name ?? null,
        isMissingCheckout: false,
      });
      continue;
    }

    let status: SynthesizedDayStatus;
    if (holiday) {
      status = "holiday";
    } else if (!isWorkingWeekday(dateStr, params.workingHours)) {
      status = "week_off";
    } else {
      status = "absent";
    }

    result.push({
      attendanceDate: dateStr,
      status,
      day: null,
      holidayName: holiday?.name ?? null,
      isMissingCheckout: false,
    });
  }

  return result;
}

/** Escapes a CSV cell value, neutralizing spreadsheet formula prefixes and quoting special characters. */
export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = FORMULA_PREFIX_RE.test(raw) ? `'${raw}` : raw;
  if (CSV_QUOTE_RE.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export interface MonthlyAttendanceTotals {
  fullDaysWorked: number;
  halfDaysWorked: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  holidays: number;
  weekOffs: number;
  absent: number;
  lateDays: number;
  fieldDutyDays: number;
  shortHoursDays: number;
  missingCheckouts: number;
  flaggedPunches: number;
  manualOverrides: number;
  totalWorkedMinutes: number;
  totalWorkedHours: number;
}

/** Computes mutually exclusive monthly attendance buckets and orthogonal flags shared by UI views and CSV exports. */
export function computeMonthlyAttendanceTotals(
  days: SynthesizedEmployeeDay[]
): MonthlyAttendanceTotals {
  let fullDaysWorked = 0;
  let halfDaysWorked = 0;
  let paidLeaveDays = 0;
  let unpaidLeaveDays = 0;
  let holidays = 0;
  let weekOffs = 0;
  let absent = 0;
  let lateDays = 0;
  let fieldDutyDays = 0;
  let shortHoursDays = 0;
  let missingCheckouts = 0;
  let flaggedPunches = 0;
  let manualOverrides = 0;
  let totalWorkedMinutes = 0;

  for (const entry of days) {
    if (
      entry.status === "not_applicable" ||
      entry.status === "not_punched"
    ) {
      continue;
    }

    const day = entry.day;

    if (day) {
      if (day.isLate) lateDays += 1;
      if (day.isFieldDuty) fieldDutyDays += 1;
      if (day.flags.includes("short_hours")) shortHoursDays += 1;
      if (day.isFlagged) flaggedPunches += 1;
      if (day.isManualOverride) manualOverrides += 1;
      totalWorkedMinutes += day.workedMinutes;
    }
    if (entry.isMissingCheckout) {
      missingCheckouts += 1;
    }

    const isHalfLeave =
      day?.leavePortion === "first_half" || day?.leavePortion === "second_half";

    if (isHalfLeave) {
      if (day.leavePayType === "unpaid") {
        unpaidLeaveDays += 0.5;
      } else {
        paidLeaveDays += 0.5;
      }

      if (entry.status === "present") {
        fullDaysWorked += 0.5;
      } else if (entry.status === "half_day") {
        halfDaysWorked += 0.5;
      } else if (entry.status === "holiday") {
        holidays += 0.5;
      } else if (entry.status === "week_off") {
        weekOffs += 0.5;
      } else if (
        (entry.status === "paid_leave" || entry.status === "unpaid_leave") &&
        day.checkInAt !== null
      ) {
        halfDaysWorked += 0.5;
      } else {
        absent += 0.5;
      }
      continue;
    }

    switch (entry.status) {
      case "present":
        fullDaysWorked += 1;
        break;
      case "half_day":
        halfDaysWorked += 1;
        break;
      case "paid_leave":
        paidLeaveDays += 1;
        break;
      case "unpaid_leave":
        unpaidLeaveDays += 1;
        break;
      case "holiday":
        holidays += 1;
        break;
      case "week_off":
        weekOffs += 1;
        break;
      case "absent":
        absent += 1;
        break;
    }
  }

  return {
    fullDaysWorked,
    halfDaysWorked,
    paidLeaveDays,
    unpaidLeaveDays,
    holidays,
    weekOffs,
    absent,
    lateDays,
    fieldDutyDays,
    shortHoursDays,
    missingCheckouts,
    flaggedPunches,
    manualOverrides,
    totalWorkedMinutes,
    totalWorkedHours: Number((totalWorkedMinutes / 60).toFixed(2)),
  };
}

function summarizeEmployeeMonth(row: MonthlyCsvSummaryInput): string[] {
  const totals = computeMonthlyAttendanceTotals(row.days);

  return [
    row.employeeCode,
    row.fullName,
    row.designation,
    totals.fullDaysWorked,
    totals.halfDaysWorked,
    totals.paidLeaveDays,
    totals.unpaidLeaveDays,
    totals.holidays,
    totals.weekOffs,
    totals.absent,
    totals.lateDays,
    totals.fieldDutyDays,
    totals.shortHoursDays,
    totals.missingCheckouts,
    totals.flaggedPunches,
    totals.manualOverrides,
    totals.totalWorkedHours,
  ].map(escapeCsvCell);
}

/** Builds a monthly payroll/attendance CSV with mutually exclusive primary buckets and orthogonal flags. */
export function buildAttendanceCsv(rows: MonthlyCsvSummaryInput[]): string {
  const headerLine = CSV_HEADERS.map(escapeCsvCell).join(",");
  const bodyLines = rows.map((row) => summarizeEmployeeMonth(row).join(","));
  return [headerLine, ...bodyLines].join("\n");
}

export interface CompOffEligibilityResult {
  eligible: boolean;
  creditDays: 0 | 0.5 | 1;
  reasonLabel: string;
}

/**
 * Evaluates whether working on a mandatory holiday or disabled week-off earns
 * a half-day (0.5) or full-day (1.0) compensatory off credit based on worked minutes.
 */
export function evaluateCompOffEligibility(params: {
  isHolidayOrWeekOff: boolean;
  workedMinutes: number;
  halfDayThresholdMinutes: number;
  fullDayThresholdMinutes: number;
}): CompOffEligibilityResult {
  if (
    !params.isHolidayOrWeekOff ||
    params.workedMinutes < params.halfDayThresholdMinutes
  ) {
    return { eligible: false, creditDays: 0, reasonLabel: "" };
  }

  if (params.workedMinutes >= params.fullDayThresholdMinutes) {
    return {
      eligible: true,
      creditDays: 1,
      reasonLabel: "full shift on holiday/week-off",
    };
  }

  return {
    eligible: true,
    creditDays: 0.5,
    reasonLabel: "half shift on holiday/week-off",
  };
}

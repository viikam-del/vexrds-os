"use client";

import * as React from "react";
import {
  AlertTriangle,
  Calculator,
  Camera,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Loader2,
  MapPin,
  Search,
  ShieldCheck,
  Table2,
  X,
} from "lucide-react";
import {
  buildPayrollPreviewCsv,
  computeMonthlyPayrollPreview,
  DEFAULT_PAYROLL_RULES,
  getCalendarDaysInMonth,
} from "@/modules/attendance/payroll";
import { formatNumber } from "@/lib/utils";
import type {
  AttendanceDayRow,
  AttendanceStatus,
  CheckpointSource,
  CheckpointType,
  CompanyHolidayRow,
  GeofenceResult,
  LeavePayType,
  LeavePortion,
  VerificationStatus,
} from "@/core/db/types";
import {
  applyManualOverrideAction,
  verifyCheckpointSelfieAction,
} from "@/modules/attendance/actions";
import {
  computeMonthlyAttendanceTotals,
  type SynthesizedDayStatus,
  type SynthesizedEmployeeDay,
} from "@/modules/attendance/calculations";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import {
  FormAlert,
  FormField,
  FormFooter,
} from "@/components/ui/form-layout";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { EmptyState } from "@/components/shared/empty-state";

export interface AdminEmployeeLite {
  id: string;
  employee_code: string;
  full_name: string;
  designation: string;
  reporting_manager_id: string | null;
  status: string;
}

export interface AdminCheckpointView {
  id: string;
  checkpoint_type: CheckpointType;
  source: CheckpointSource;
  captured_at: string;
  lat: number;
  lng: number;
  accuracy_m: number | null;
  distance_from_office_m: number | null;
  matched_customer_id: string | null;
  matched_customer_location_id: string | null;
  matched_distance_m: number | null;
  label: string | null;
  geofence_result: GeofenceResult;
  flags: string[];
  notes: string | null;
  /** Only included when server-computed `canViewPii` is true. Raw storage paths are never sent. */
  hasSelfie?: boolean;
  /** Only included when server-computed `canViewPii` is true. */
  distanceFromHomeM?: number | null;
  /** Only included when server-computed `canViewPii` is true. */
  verificationStatus?: VerificationStatus;
  /** Only included when server-computed `canViewPii` is true. */
  verificationScore?: number | null;
}

export interface AdminCellDetailView {
  employee: AdminEmployeeLite;
  date: string;
  day: AttendanceDayRow | null;
  checkpoints: AdminCheckpointView[];
}

export interface AdminMusterRollView {
  year: number;
  month: number;
  todayDate: string;
  rolloutDate: string;
  holidays: CompanyHolidayRow[];
  rows: Array<{
    employee: AdminEmployeeLite;
    days: SynthesizedEmployeeDay[];
  }>;
}

interface MusterRollGridProps {
  musterRoll: AdminMusterRollView;
  companyTimezone: string;
  canViewPii: boolean;
  canManage: boolean;
  canExport: boolean;
  isLoading: boolean;
  selectedCell: { employeeId: string; date: string } | null;
  cellDetail: AdminCellDetailView | null;
  isCellLoading: boolean;
  onMonthChange: (yearMonth: string) => void;
  onSelectCell: (employeeId: string, date: string) => void;
  onCloseCell: () => void;
  onOverrideSaved: () => void;
}

const CELL_STATUS_META: Record<
  SynthesizedDayStatus,
  {
    code: string;
    label: string;
    tone: BadgeTone;
    cellClass: string;
  }
> = {
  present: {
    code: "P",
    label: "Present",
    tone: "emerald",
    cellClass:
      "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-900",
  },
  half_day: {
    code: "H",
    label: "Half Day",
    tone: "amber",
    cellClass:
      "bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-900",
  },
  absent: {
    code: "A",
    label: "Absent",
    tone: "rose",
    cellClass:
      "bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100 dark:bg-rose-950/50 dark:text-rose-200 dark:border-rose-900",
  },
  paid_leave: {
    code: "PL",
    label: "Paid Leave",
    tone: "sky",
    cellClass:
      "bg-sky-50 text-sky-800 border-sky-200 hover:bg-sky-100 dark:bg-sky-950/50 dark:text-sky-200 dark:border-sky-900",
  },
  unpaid_leave: {
    code: "UL",
    label: "Unpaid Leave",
    tone: "orange",
    cellClass:
      "bg-orange-50 text-orange-800 border-orange-200 hover:bg-orange-100 dark:bg-orange-950/50 dark:text-orange-200 dark:border-orange-900",
  },
  holiday: {
    code: "HO",
    label: "Holiday",
    tone: "indigo",
    cellClass:
      "bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100 dark:bg-indigo-950/50 dark:text-indigo-200 dark:border-indigo-900",
  },
  week_off: {
    code: "WO",
    label: "Week Off",
    tone: "slate",
    cellClass:
      "bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200 dark:bg-slate-800/70 dark:text-slate-300 dark:border-slate-700",
  },
  not_punched: {
    code: "·",
    label: "Not Punched",
    tone: "slate",
    cellClass:
      "bg-surface text-text-muted border-dashed border-border-default hover:bg-subtle",
  },
  not_applicable: {
    code: "—",
    label: "Not Applicable",
    tone: "slate",
    cellClass:
      "bg-canvas text-text-muted/60 border-border-default/60 hover:bg-subtle",
  },
};

const ATTENDANCE_STATUS_OPTIONS: Array<{ value: AttendanceStatus; label: string }> = [
  { value: "present", label: "Present" },
  { value: "half_day", label: "Half Day" },
  { value: "absent", label: "Absent" },
  { value: "paid_leave", label: "Paid Leave" },
  { value: "unpaid_leave", label: "Unpaid Leave" },
  { value: "holiday", label: "Holiday" },
  { value: "week_off", label: "Week Off" },
];

const CHECKPOINT_TYPE_LABELS: Record<CheckpointType, string> = {
  check_in: "Check In",
  travel_start: "Travel Start",
  stop_arrive: "Stop Arrive",
  stop_leave: "Stop Leave",
  check_out: "Check Out",
  manual_ping: "Ping",
};

const GEOFENCE_BADGE_META: Record<
  GeofenceResult,
  { label: string; tone: BadgeTone }
> = {
  allowed: { label: "Allowed", tone: "emerald" },
  flagged: { label: "Flagged", tone: "amber" },
  blocked_override: { label: "Blocked", tone: "rose" },
};

function formatMonthParam(year: number, month: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
}

function shiftMonth(year: number, month: number, delta: number): string {
  const probe = new Date(Date.UTC(year, month - 1 + delta, 1));
  return formatMonthParam(probe.getUTCFullYear(), probe.getUTCMonth() + 1);
}

function formatMonthHeading(year: number, month: number): string {
  const date = new Date(Date.UTC(year, month - 1, 1));
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(date);
}

function formatDateHeading(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  );
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

function formatTime(iso: string | null, timeZone: string): string {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return "—";
  }
}

function formatDuration(minutes: number): string {
  if (!minutes || minutes <= 0) return "—";
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

function formatDistance(meters: number | null | undefined): string {
  if (meters == null || !Number.isFinite(meters)) return "—";
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`;
  return `${Math.round(meters)} m`;
}

function weekdayLetter(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return "";
  const day = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  ).getUTCDay();
  return ["S", "M", "T", "W", "T", "F", "S"][day] ?? "";
}

function isSafeHttpUrl(url: string): boolean {
  return url.startsWith("https://") || url.startsWith("http://");
}

function isSafeMapsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps?q=${encodeURIComponent(`${lat},${lng}`)}`;
}

function computeRowTotals(days: SynthesizedEmployeeDay[]) {
  const totals = computeMonthlyAttendanceTotals(days);
  let flagged = 0;

  for (const entry of days) {
    if (entry.day?.isFlagged || entry.isMissingCheckout) flagged += 1;
  }

  return {
    present: totals.fullDaysWorked,
    halfDay: totals.halfDaysWorked,
    paidLeave: totals.paidLeaveDays,
    unpaidLeave: totals.unpaidLeaveDays,
    absent: totals.absent,
    late: totals.lateDays,
    flagged,
  };
}

function ManualOverrideForm({
  employeeId,
  attendanceDate,
  existingDay,
  synthesizedStatus,
  onSaved,
  onCancel,
}: {
  employeeId: string;
  attendanceDate: string;
  existingDay: AttendanceDayRow | null;
  synthesizedStatus: SynthesizedDayStatus | null;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const { toast } = useToast();
  const initialStatus: AttendanceStatus =
    existingDay?.status ??
    (synthesizedStatus &&
    synthesizedStatus !== "not_punched" &&
    synthesizedStatus !== "not_applicable"
      ? synthesizedStatus
      : "present");

  const [status, setStatus] = React.useState<AttendanceStatus>(initialStatus);
  const [isLate, setIsLate] = React.useState<boolean>(
    existingDay?.is_late ?? false
  );
  const [isFieldDuty, setIsFieldDuty] = React.useState<boolean>(
    existingDay?.is_field_duty ?? false
  );
  const [leavePortion, setLeavePortion] = React.useState<LeavePortion>(
    existingDay?.leave_portion ?? "none"
  );
  const [leavePayType, setLeavePayType] = React.useState<LeavePayType | "">(
    existingDay?.leave_pay_type ?? ""
  );
  const [overrideReason, setOverrideReason] = React.useState<string>("");
  const [notes, setNotes] = React.useState<string>(existingDay?.notes ?? "");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmedReason = overrideReason.trim();
    if (trimmedReason.length < 5) {
      setError("Override reason must be at least 5 characters.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const res = await applyManualOverrideAction({
        employeeId,
        attendanceDate,
        status,
        isLate,
        isFieldDuty,
        leavePortion,
        leavePayType: leavePayType === "" ? null : leavePayType,
        overrideReason: trimmedReason,
        notes: notes.trim() ? notes.trim() : null,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast({
        tone: "success",
        title: "Attendance override saved",
        description: `Updated ${attendanceDate} to ${status.replace(/_/g, " ")}.`,
      });
      onSaved();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to apply manual override."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="space-y-3 rounded-lg border border-border-default bg-canvas/60 p-3.5"
    >
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
        <h4 className="text-xs font-semibold text-text-primary">
          Manual Attendance Override
        </h4>
      </div>

      <FormAlert message={error} />

      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label="Primary Status" required>
          <Select
            value={status}
            onChange={(e) => setStatus(e.target.value as AttendanceStatus)}
          >
            {ATTENDANCE_STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </Select>
        </FormField>

        <FormField label="Leave Portion">
          <Select
            value={leavePortion}
            onChange={(e) => setLeavePortion(e.target.value as LeavePortion)}
          >
            <option value="none">None</option>
            <option value="first_half">First Half</option>
            <option value="second_half">Second Half</option>
            <option value="full">Full Day</option>
          </Select>
        </FormField>

        <FormField label="Leave Pay Type">
          <Select
            value={leavePayType}
            onChange={(e) =>
              setLeavePayType(e.target.value as LeavePayType | "")
            }
          >
            <option value="">Not specified</option>
            <option value="paid">Paid</option>
            <option value="unpaid">Unpaid (LOP)</option>
          </Select>
        </FormField>

        <div className="flex flex-col justify-end gap-2 pb-1">
          <label className="flex items-center gap-2 text-xs text-text-primary cursor-pointer">
            <input
              type="checkbox"
              checked={isLate}
              onChange={(e) => setIsLate(e.target.checked)}
              className="h-4 w-4 rounded border-border-default accent-brand-accent"
            />
            Mark as Late (L)
          </label>
          <label className="flex items-center gap-2 text-xs text-text-primary cursor-pointer">
            <input
              type="checkbox"
              checked={isFieldDuty}
              onChange={(e) => setIsFieldDuty(e.target.checked)}
              className="h-4 w-4 rounded border-border-default accent-brand-accent"
            />
            Mark as Field Duty (F)
          </label>
        </div>
      </div>

      <FormField
        label="Override Reason"
        required
        hint="Minimum 5 characters. Recorded in the audit log and visible to the employee."
      >
        <Textarea
          rows={2}
          value={overrideReason}
          onChange={(e) => setOverrideReason(e.target.value)}
          placeholder="Explain why this day's status is being overridden..."
          required
          minLength={5}
        />
      </FormField>

      <FormField label="Internal Notes (optional)">
        <Input
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Optional reference note"
        />
      </FormField>

      <FormFooter
        onCancel={onCancel}
        submitLabel="Save Override"
        savingLabel="Saving..."
        saving={saving}
      />
    </form>
  );
}

export function MusterRollGrid({
  musterRoll,
  companyTimezone,
  canViewPii,
  canManage,
  canExport,
  isLoading,
  selectedCell,
  cellDetail,
  isCellLoading,
  onMonthChange,
  onSelectCell,
  onCloseCell,
  onOverrideSaved,
}: MusterRollGridProps) {
  const { toast } = useToast();
  const [search, setSearch] = React.useState("");
  const [verifyingCheckpointId, setVerifyingCheckpointId] = React.useState<
    string | null
  >(null);
  const [viewMode, setViewMode] = React.useState<"muster" | "payroll">("muster");
  const [latesPerDeductionDay, setLatesPerDeductionDay] = React.useState(
    DEFAULT_PAYROLL_RULES.latesPerDeductionDay
  );
  const [deductionDaysPerStep, setDeductionDaysPerStep] = React.useState(
    DEFAULT_PAYROLL_RULES.deductionDaysPerStep
  );
  const [salaryByEmployee, setSalaryByEmployee] = React.useState<
    Record<string, string>
  >({});
  const [selfiePreview, setSelfiePreview] = React.useState<{
    checkpointId: string;
    url: string;
  } | null>(null);
  const [selfieLoadingId, setSelfieLoadingId] = React.useState<string | null>(
    null
  );
  const [selfieError, setSelfieError] = React.useState<string | null>(null);
  const selfieRequestSeqRef = React.useRef(0);
  const selfieAbortRef = React.useRef<AbortController | null>(null);

  React.useEffect(() => {
    const initTimer = window.setTimeout(() => {
      try {
        const raw = window.localStorage.getItem("vexrds_payroll_salaries_v1");
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === "object") {
            setSalaryByEmployee(parsed as Record<string, string>);
          }
        }
      } catch {
        // ignore localStorage read failures
      }
    }, 0);
    return () => {
      window.clearTimeout(initTimer);
      selfieRequestSeqRef.current += 1;
      selfieAbortRef.current?.abort();
      selfieAbortRef.current = null;
    };
  }, []);

  function updateEmployeeSalary(employeeId: string, rawValue: string) {
    setSalaryByEmployee((prev) => {
      const next = { ...prev, [employeeId]: rawValue };
      try {
        window.localStorage.setItem(
          "vexrds_payroll_salaries_v1",
          JSON.stringify(next)
        );
      } catch {
        // ignore storage quota failures
      }
      return next;
    });
  }

  function invalidateSelfieRequest() {
    selfieRequestSeqRef.current += 1;
    selfieAbortRef.current?.abort();
    selfieAbortRef.current = null;
    setSelfieLoadingId(null);
    setSelfiePreview(null);
    setSelfieError(null);
  }

  const monthValue = formatMonthParam(musterRoll.year, musterRoll.month);
  const dayNumbers = React.useMemo(() => {
    const firstRow = musterRoll.rows[0];
    if (firstRow) return firstRow.days.map((d) => d.attendanceDate);
    const totalDays = new Date(
      Date.UTC(musterRoll.year, musterRoll.month, 0)
    ).getUTCDate();
    return Array.from({ length: totalDays }, (_, idx) => {
      return `${monthValue}-${String(idx + 1).padStart(2, "0")}`;
    });
  }, [musterRoll.rows, musterRoll.year, musterRoll.month, monthValue]);

  const filteredRows = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return musterRoll.rows;
    return musterRoll.rows.filter(
      (r) =>
        r.employee.full_name.toLowerCase().includes(q) ||
        r.employee.employee_code.toLowerCase().includes(q) ||
        r.employee.designation.toLowerCase().includes(q)
    );
  }, [musterRoll.rows, search]);

  const canUsePayrollPreview = canExport || canManage;
  const activeViewMode = canUsePayrollPreview ? viewMode : "muster";

  const payrollRows = React.useMemo(() => {
    return computeMonthlyPayrollPreview({
      year: musterRoll.year,
      month: musterRoll.month,
      rules: {
        latesPerDeductionDay,
        deductionDaysPerStep,
      },
      rows: filteredRows.map((r) => {
        const parsed = Number(salaryByEmployee[r.employee.id]);
        return {
          employeeId: r.employee.id,
          employeeCode: r.employee.employee_code,
          fullName: r.employee.full_name,
          designation: r.employee.designation,
          days: r.days,
          monthlySalary: Number.isFinite(parsed) && parsed > 0 ? parsed : null,
        };
      }),
    });
  }, [
    musterRoll.year,
    musterRoll.month,
    latesPerDeductionDay,
    deductionDaysPerStep,
    filteredRows,
    salaryByEmployee,
  ]);

  const payrollTotals = React.useMemo(() => {
    let payableDays = 0;
    let unpaidDays = 0;
    let penaltyDays = 0;
    let estimatedPayroll = 0;
    let salariesConfigured = 0;
    for (const row of payrollRows) {
      payableDays += row.netPayableDays;
      unpaidDays += row.unpaidDays;
      penaltyDays += row.latePenaltyDays;
      if (row.estimatedPayable !== null) {
        estimatedPayroll += row.estimatedPayable;
        salariesConfigured += 1;
      }
    }
    return {
      payableDays: Number(payableDays.toFixed(1)),
      unpaidDays: Number(unpaidDays.toFixed(1)),
      penaltyDays: Number(penaltyDays.toFixed(1)),
      estimatedPayroll,
      salariesConfigured,
    };
  }, [payrollRows]);

  function handleDownloadPayrollCsv() {
    const csv = buildPayrollPreviewCsv(payrollRows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `payroll-preview-${monthValue}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  const selectedEntry = React.useMemo(() => {
    if (!selectedCell) return null;
    const row = musterRoll.rows.find(
      (r) => r.employee.id === selectedCell.employeeId
    );
    const entry =
      row?.days.find((d) => d.attendanceDate === selectedCell.date) ?? null;
    return { employee: row?.employee ?? null, entry };
  }, [musterRoll.rows, selectedCell]);

  function handleCloseDialog() {
    invalidateSelfieRequest();
    onCloseCell();
  }

  async function handleVerifySelfie(checkpointId: string) {
    if (!canViewPii || !canManage) return;
    setVerifyingCheckpointId(checkpointId);
    try {
      const res = await verifyCheckpointSelfieAction({ checkpointId });
      if (!res.ok) {
        toast({
          tone: "error",
          title: "AI verification failed",
          description: res.error,
        });
        return;
      }
      const pct =
        res.data.score != null ? ` (${Math.round(res.data.score * 100)}%)` : "";
      toast({
        tone:
          res.data.status === "verified"
            ? "success"
            : res.data.status === "mismatch"
              ? "error"
              : "info",
        title: `Selfie status: ${res.data.status}${pct}`,
        description: res.data.reason,
      });
      onOverrideSaved();
    } catch (err) {
      toast({
        tone: "error",
        title: "AI verification failed",
        description:
          err instanceof Error ? err.message : "Could not run AI verification.",
      });
    } finally {
      setVerifyingCheckpointId(null);
    }
  }

  async function handleViewSelfie(checkpointId: string) {
    if (!canViewPii) return;
    invalidateSelfieRequest();
    const reqSeq = selfieRequestSeqRef.current;
    const controller = new AbortController();
    selfieAbortRef.current = controller;
    setSelfieLoadingId(checkpointId);
    try {
      const res = await fetch(
        `/api/attendance/selfie-url?checkpointId=${encodeURIComponent(checkpointId)}`,
        { cache: "no-store", signal: controller.signal }
      );
      const body = (await res.json().catch(() => ({}))) as {
        url?: string;
        error?: string;
      };
      if (selfieRequestSeqRef.current !== reqSeq) return;
      if (!res.ok || !body.url) {
        setSelfieError(body.error ?? "Unable to load selfie image.");
        return;
      }
      if (!isSafeHttpUrl(body.url)) {
        setSelfieError("Received an invalid selfie URL.");
        return;
      }
      setSelfiePreview({ checkpointId, url: body.url });
    } catch (err) {
      if (
        selfieRequestSeqRef.current !== reqSeq ||
        (err instanceof DOMException && err.name === "AbortError")
      ) {
        return;
      }
      setSelfieError(
        err instanceof Error ? err.message : "Failed to load selfie."
      );
    } finally {
      if (selfieAbortRef.current === controller) {
        selfieAbortRef.current = null;
      }
      if (selfieRequestSeqRef.current === reqSeq) {
        setSelfieLoadingId(null);
      }
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="icon"
              variant="secondary"
              aria-label="Previous month"
              disabled={isLoading}
              onClick={() =>
                onMonthChange(shiftMonth(musterRoll.year, musterRoll.month, -1))
              }
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Input
              type="month"
              value={monthValue}
              aria-label="Select muster roll month"
              onChange={(e) => {
                if (/^\d{4}-(0[1-9]|1[0-2])$/.test(e.target.value)) {
                  onMonthChange(e.target.value);
                }
              }}
              className="w-40 font-mono text-xs"
            />
            <Button
              type="button"
              size="icon"
              variant="secondary"
              aria-label="Next month"
              disabled={isLoading}
              onClick={() =>
                onMonthChange(shiftMonth(musterRoll.year, musterRoll.month, 1))
              }
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
            <span className="text-sm font-semibold text-text-primary">
              {formatMonthHeading(musterRoll.year, musterRoll.month)}
            </span>
            {isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin text-text-muted" />
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canUsePayrollPreview ? (
              <div className="flex rounded-md border border-border-default bg-canvas p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setViewMode("muster")}
                  className={`inline-flex h-8 items-center gap-1.5 rounded px-2.5 font-medium cursor-pointer ${
                    activeViewMode === "muster"
                      ? "bg-surface text-text-primary shadow-sm"
                      : "text-text-secondary hover:text-text-primary"
                  }`}
                >
                  <Table2 className="h-3.5 w-3.5" />
                  Muster Grid
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("payroll")}
                  className={`inline-flex h-8 items-center gap-1.5 rounded px-2.5 font-medium cursor-pointer ${
                    activeViewMode === "payroll"
                      ? "bg-surface text-text-primary shadow-sm"
                      : "text-text-secondary hover:text-text-primary"
                  }`}
                >
                  <Calculator className="h-3.5 w-3.5" />
                  Payroll Preview
                </button>
              </div>
            ) : null}
            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute left-2.5 top-3 h-4 w-4 text-text-muted sm:top-2.5" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter employees..."
                className="pl-8"
              />
            </div>
            {canExport ? (
              <a
                href={`/api/attendance/export?month=${monthValue}`}
                className="inline-flex h-11 items-center justify-center gap-1.5 rounded-md border border-border-default bg-surface px-3 text-xs font-medium text-text-primary transition-colors hover:bg-subtle sm:h-9"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </a>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {activeViewMode === "payroll" ? (
        <div className="space-y-4">
          <Card>
            <CardContent className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="font-semibold text-text-primary">
                  Late Deduction Rule:
                </span>
                <label className="flex items-center gap-1.5 text-text-secondary">
                  <span>Every</span>
                  <Select
                    value={String(latesPerDeductionDay)}
                    onChange={(e) =>
                      setLatesPerDeductionDay(Number(e.target.value))
                    }
                    className="w-24"
                  >
                    <option value="0">Disabled</option>
                    <option value="2">2 lates</option>
                    <option value="3">3 lates</option>
                    <option value="4">4 lates</option>
                    <option value="5">5 lates</option>
                  </Select>
                </label>
                {latesPerDeductionDay > 0 ? (
                  <label className="flex items-center gap-1.5 text-text-secondary">
                    <span>deducts</span>
                    <Select
                      value={String(deductionDaysPerStep)}
                      onChange={(e) =>
                        setDeductionDaysPerStep(Number(e.target.value))
                      }
                      className="w-24"
                    >
                      <option value="0.5">0.5 day</option>
                      <option value="1">1.0 day</option>
                    </Select>
                  </label>
                ) : null}
                <span className="text-[11px] text-text-muted">
                  Month basis: {getCalendarDaysInMonth(musterRoll.year, musterRoll.month)} days
                </span>
              </div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={handleDownloadPayrollCsv}
              >
                <Download className="h-3.5 w-3.5" />
                Download Payroll CSV
              </Button>
            </CardContent>
          </Card>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card>
              <CardContent className="py-3">
                <p className="text-[11px] text-text-muted">Total Payable Days</p>
                <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {payrollTotals.payableDays}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="py-3">
                <p className="text-[11px] text-text-muted">Late Penalty Days</p>
                <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                  {payrollTotals.penaltyDays}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="py-3">
                <p className="text-[11px] text-text-muted">Unpaid / LOP Days</p>
                <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-rose-700 dark:text-rose-400">
                  {payrollTotals.unpaidDays}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="py-3">
                <p className="text-[11px] text-text-muted">
                  Est. Payroll ({payrollTotals.salariesConfigured}/{payrollRows.length} set)
                </p>
                <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-text-primary">
                  {payrollTotals.salariesConfigured > 0
                    ? `₹${formatNumber(payrollTotals.estimatedPayroll)}`
                    : "—"}
                </p>
              </CardContent>
            </Card>
          </div>

          {payrollRows.length === 0 ? (
            <EmptyState
              icon={Calculator}
              title="No employees match"
              description="Adjust your employee search filter to preview monthly payroll."
            />
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border-default bg-canvas text-[10px] font-semibold uppercase tracking-wide text-text-muted">
                    <tr>
                      <th className="px-4 py-2.5">Employee</th>
                      <th className="px-3 py-2.5 text-center">Eligible</th>
                      <th className="px-3 py-2.5 text-center">Worked (F / H)</th>
                      <th className="px-3 py-2.5 text-center">Paid L / HO / WO</th>
                      <th className="px-3 py-2.5 text-center">Absent + LOP</th>
                      <th className="px-3 py-2.5 text-center">Late / Penalty</th>
                      <th className="px-3 py-2.5 text-center">Payable Days</th>
                      <th className="px-3 py-2.5">Monthly CTC / Gross (₹)</th>
                      <th className="px-4 py-2.5 text-right">Est. Payable</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-default">
                    {payrollRows.map((row) => (
                      <tr key={row.employeeId} className="bg-surface hover:bg-subtle/40">
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-text-primary">
                            {row.fullName}
                          </div>
                          <div className="font-mono text-[10px] text-text-muted">
                            {row.employeeCode} · {row.designation}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-center font-mono">
                          {row.eligibleDays}
                        </td>
                        <td className="px-3 py-2.5 text-center font-mono">
                          {row.totals.fullDaysWorked} / {row.totals.halfDaysWorked}
                        </td>
                        <td className="px-3 py-2.5 text-center font-mono">
                          {row.totals.paidLeaveDays} /{" "}
                          {Number((row.totals.holidays + row.totals.weekOffs).toFixed(1))}
                        </td>
                        <td className="px-3 py-2.5 text-center font-mono text-rose-700 dark:text-rose-300">
                          {Number(
                            (row.totals.absent + row.totals.unpaidLeaveDays).toFixed(1)
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-center font-mono">
                          <span>{row.totals.lateDays}L</span>
                          {row.latePenaltyDays > 0 ? (
                            <span className="ml-1 text-amber-700 dark:text-amber-400">
                              (-{row.latePenaltyDays}d)
                            </span>
                          ) : null}
                        </td>
                        <td className="px-3 py-2.5 text-center font-mono font-semibold text-emerald-700 dark:text-emerald-300">
                          {row.netPayableDays}
                        </td>
                        <td className="px-3 py-2.5">
                          <Input
                            type="number"
                            min={0}
                            step={500}
                            value={salaryByEmployee[row.employeeId] ?? ""}
                            onChange={(e) =>
                              updateEmployeeSalary(row.employeeId, e.target.value)
                            }
                            placeholder="Optional"
                            aria-label={`Monthly gross salary for ${row.fullName}`}
                            className="h-8 w-28 font-mono text-xs"
                          />
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-semibold text-text-primary">
                          {row.estimatedPayable !== null
                            ? `₹${formatNumber(row.estimatedPayable)}`
                            : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      ) : (
        <>
      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-border-default bg-surface px-3.5 py-2.5 text-[11px] text-text-secondary">
        <div className="flex flex-wrap items-center gap-1.5">
          {(Object.keys(CELL_STATUS_META) as SynthesizedDayStatus[]).map(
            (key) => {
              const meta = CELL_STATUS_META[key];
              return (
                <span key={key} className="inline-flex items-center gap-1">
                  <span
                    className={`inline-flex h-5 min-w-5 items-center justify-center rounded border px-1 font-mono text-[10px] font-semibold ${meta.cellClass}`}
                  >
                    {meta.code}
                  </span>
                  <span>{meta.label}</span>
                </span>
              );
            }
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 border-l border-border-default pl-3">
          <span className="inline-flex items-center gap-1">
            <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-amber-500 font-mono text-[9px] font-bold text-white">
              L
            </span>
            Late
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-sky-600 font-mono text-[9px] font-bold text-white">
              F
            </span>
            Field Duty
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-rose-600 font-mono text-[9px] font-bold text-white">
              !
            </span>
            Flagged / Missing Out
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-indigo-600 font-mono text-[9px] font-bold text-white">
              M
            </span>
            Manual Override
          </span>
        </div>
      </div>

      {filteredRows.length === 0 ? (
        <EmptyState
          icon={MapPin}
          title="No employees in muster roll"
          description={
            search.trim()
              ? "No employees match your filter criteria."
              : "No active employees are visible under your current attendance scope."
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <CardHeader className="py-2.5">
            <CardTitle className="text-xs font-medium text-text-secondary">
              Click any employee day cell to inspect checkpoints
              {canViewPii ? ", view selfies" : ""}
              {canManage ? ", or apply a manual override" : ""}.
            </CardTitle>
            <span className="text-[11px] text-text-muted">
              Rollout: {musterRoll.rolloutDate}
            </span>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-max min-w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-border-default bg-canvas text-[10px] font-semibold uppercase tracking-wide text-text-muted">
                  <th className="sticky left-0 z-20 min-w-[180px] border-r border-border-default bg-canvas px-3 py-2 text-left">
                    Employee
                  </th>
                  {dayNumbers.map((dateStr) => {
                    const isToday = dateStr === musterRoll.todayDate;
                    const dayNum = Number(dateStr.slice(8, 10));
                    return (
                      <th
                        key={dateStr}
                        className={`w-9 px-0.5 py-2 text-center font-mono ${
                          isToday
                            ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                            : ""
                        }`}
                      >
                        <div>{dayNum}</div>
                        <div className="text-[9px] font-normal">
                          {weekdayLetter(dateStr)}
                        </div>
                      </th>
                    );
                  })}
                  <th className="border-l border-border-default px-2 py-2 text-center">
                    P
                  </th>
                  <th className="px-2 py-2 text-center">H</th>
                  <th className="px-2 py-2 text-center">PL</th>
                  <th className="px-2 py-2 text-center">UL</th>
                  <th className="px-2 py-2 text-center">A</th>
                  <th className="px-2 py-2 text-center">L</th>
                  <th className="px-2 py-2 text-center">!</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-default">
                {filteredRows.map((row) => {
                  const totals = computeRowTotals(row.days);
                  return (
                    <tr
                      key={row.employee.id}
                      className="bg-surface hover:bg-subtle/40"
                    >
                      <td className="sticky left-0 z-10 border-r border-border-default bg-surface px-3 py-2">
                        <div className="max-w-[180px] truncate font-medium text-text-primary">
                          {row.employee.full_name}
                        </div>
                        <div className="truncate font-mono text-[10px] text-text-muted">
                          {row.employee.employee_code}
                        </div>
                      </td>
                      {row.days.map((entry) => {
                        const meta = CELL_STATUS_META[entry.status];
                        const isSelected =
                          selectedCell?.employeeId === row.employee.id &&
                          selectedCell?.date === entry.attendanceDate;
                        const hasAlert =
                          Boolean(entry.day?.isFlagged) ||
                          entry.isMissingCheckout;
                        const titleParts = [
                          `${row.employee.full_name} · ${entry.attendanceDate}`,
                          meta.label,
                          entry.holidayName ? `(${entry.holidayName})` : null,
                          entry.day?.isLate
                            ? `Late ${entry.day.lateMinutes}m`
                            : null,
                          entry.day?.isFieldDuty ? "Field Duty" : null,
                          entry.isMissingCheckout ? "Missing checkout" : null,
                          entry.day?.isFlagged ? "Flagged" : null,
                          entry.day?.isManualOverride
                            ? "Manual override"
                            : null,
                        ]
                          .filter(Boolean)
                          .join(" · ");

                        return (
                          <td key={entry.attendanceDate} className="p-0.5">
                            <button
                              type="button"
                              title={titleParts}
                              aria-label={titleParts}
                              onClick={() => {
                                invalidateSelfieRequest();
                                onSelectCell(
                                  row.employee.id,
                                  entry.attendanceDate
                                );
                              }}
                              className={`relative flex h-8 w-8 items-center justify-center rounded border font-mono text-[10px] font-semibold transition-colors cursor-pointer ${meta.cellClass} ${
                                isSelected
                                  ? "ring-2 ring-brand-accent ring-offset-1"
                                  : ""
                              }`}
                            >
                              <span>{meta.code}</span>
                              {entry.day?.isLate ? (
                                <span
                                  aria-hidden="true"
                                  className="absolute left-0 top-0 inline-flex h-2.5 w-2.5 items-center justify-center rounded-br bg-amber-500 text-[7px] font-bold leading-none text-white"
                                >
                                  L
                                </span>
                              ) : null}
                              {entry.day?.isFieldDuty ? (
                                <span
                                  aria-hidden="true"
                                  className="absolute bottom-0 left-0 inline-flex h-2.5 w-2.5 items-center justify-center rounded-tr bg-sky-600 text-[7px] font-bold leading-none text-white"
                                >
                                  F
                                </span>
                              ) : null}
                              {hasAlert ? (
                                <span
                                  aria-hidden="true"
                                  className="absolute right-0 top-0 inline-flex h-2.5 w-2.5 items-center justify-center rounded-bl bg-rose-600 text-[7px] font-bold leading-none text-white"
                                >
                                  !
                                </span>
                              ) : null}
                              {entry.day?.isManualOverride ? (
                                <span
                                  aria-hidden="true"
                                  className="absolute bottom-0 right-0 inline-flex h-2.5 w-2.5 items-center justify-center rounded-tl bg-indigo-600 text-[7px] font-bold leading-none text-white"
                                >
                                  M
                                </span>
                              ) : null}
                            </button>
                          </td>
                        );
                      })}
                      <td className="border-l border-border-default px-2 py-2 text-center font-mono font-semibold text-emerald-700 dark:text-emerald-300">
                        {totals.present}
                      </td>
                      <td className="px-2 py-2 text-center font-mono text-amber-700 dark:text-amber-300">
                        {totals.halfDay}
                      </td>
                      <td className="px-2 py-2 text-center font-mono text-sky-700 dark:text-sky-300">
                        {totals.paidLeave}
                      </td>
                      <td className="px-2 py-2 text-center font-mono text-orange-700 dark:text-orange-300">
                        {totals.unpaidLeave}
                      </td>
                      <td className="px-2 py-2 text-center font-mono font-semibold text-rose-700 dark:text-rose-300">
                        {totals.absent}
                      </td>
                      <td className="px-2 py-2 text-center font-mono text-text-secondary">
                        {totals.late}
                      </td>
                      <td className="px-2 py-2 text-center font-mono text-rose-600 dark:text-rose-400">
                        {totals.flagged}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
        </>
      )}

      {/* Cell detail drawer / modal */}
      <Dialog
        open={Boolean(selectedCell)}
        onClose={handleCloseDialog}
        maxWidthClass="max-w-2xl"
        title={
          selectedEntry?.employee
            ? `${selectedEntry.employee.full_name} · ${formatDateHeading(selectedCell?.date ?? "")}`
            : `Attendance Detail · ${formatDateHeading(selectedCell?.date ?? "")}`
        }
        description={
          selectedEntry?.employee
            ? `${selectedEntry.employee.employee_code} · ${selectedEntry.employee.designation}`
            : undefined
        }
      >
        {selectedCell ? (
          <div className="space-y-4">
            {/* Day summary */}
            {selectedEntry?.entry ? (
              <div className="space-y-2 rounded-lg border border-border-default bg-canvas p-3.5 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={CELL_STATUS_META[selectedEntry.entry.status].tone}>
                    {CELL_STATUS_META[selectedEntry.entry.status].label}
                  </Badge>
                  {selectedEntry.entry.holidayName ? (
                    <Badge tone="indigo">
                      {selectedEntry.entry.holidayName}
                    </Badge>
                  ) : null}
                  {selectedEntry.entry.day?.isLate ? (
                    <Badge tone="amber">
                      Late ({selectedEntry.entry.day.lateMinutes}m)
                    </Badge>
                  ) : null}
                  {selectedEntry.entry.day?.isFieldDuty ? (
                    <Badge tone="sky">Field Duty</Badge>
                  ) : null}
                  {selectedEntry.entry.isMissingCheckout ? (
                    <Badge tone="orange">Missing Check-Out</Badge>
                  ) : null}
                  {selectedEntry.entry.day?.isFlagged ? (
                    <Badge tone="rose">Flagged</Badge>
                  ) : null}
                  {selectedEntry.entry.day?.isManualOverride ? (
                    <Badge tone="indigo">Manual Override</Badge>
                  ) : null}
                </div>

                <div className="grid grid-cols-3 gap-3 pt-1">
                  <div>
                    <p className="text-[10px] uppercase text-text-muted">
                      Check In
                    </p>
                    <p className="font-mono font-medium text-text-primary">
                      {formatTime(
                        selectedEntry.entry.day?.checkInAt ?? null,
                        companyTimezone
                      )}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-text-muted">
                      Check Out
                    </p>
                    <p className="font-mono font-medium text-text-primary">
                      {formatTime(
                        selectedEntry.entry.day?.checkOutAt ?? null,
                        companyTimezone
                      )}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-text-muted">
                      Worked
                    </p>
                    <p className="font-mono font-medium text-text-primary">
                      {formatDuration(
                        selectedEntry.entry.day?.workedMinutes ?? 0
                      )}
                    </p>
                  </div>
                </div>

                {selectedEntry.entry.day?.flags.length ? (
                  <p className="text-[11px] text-amber-800 dark:text-amber-200">
                    Flags:{" "}
                    {selectedEntry.entry.day.flags
                      .map((f) => f.replace(/_/g, " "))
                      .join(", ")}
                  </p>
                ) : null}

                {cellDetail?.day?.override_reason ? (
                  <p className="rounded border border-indigo-200 bg-indigo-50/60 px-2.5 py-1.5 text-[11px] text-indigo-900 dark:border-indigo-900/60 dark:bg-indigo-950/40 dark:text-indigo-200">
                    <strong>Override reason:</strong>{" "}
                    {cellDetail.day.override_reason}
                  </p>
                ) : null}
              </div>
            ) : null}

            {/* Checkpoints */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-text-primary">
                  Checkpoints
                </h4>
                {isCellLoading ? (
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-text-muted">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Loading checkpoints...
                  </span>
                ) : null}
              </div>

              {selfieError ? <FormAlert message={selfieError} /> : null}

              {canViewPii &&
              !isCellLoading &&
              cellDetail &&
              cellDetail.employee.id === selectedCell.employeeId &&
              cellDetail.date === selectedCell.date &&
              selfiePreview &&
              cellDetail.checkpoints.some(
                (cp) => cp.id === selfiePreview.checkpointId
              ) ? (
                <div className="space-y-2 rounded-lg border border-border-default bg-canvas p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-text-secondary">
                      Punch selfie (signed URL · expires in 5 min)
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setSelfiePreview(null)}
                    >
                      <X className="h-3.5 w-3.5" />
                      Close
                    </Button>
                  </div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={selfiePreview.url}
                    alt="Attendance checkpoint selfie"
                    className="max-h-72 w-full rounded-md border border-border-default object-contain bg-surface"
                  />
                </div>
              ) : null}

              {!isCellLoading &&
              cellDetail &&
              cellDetail.date === selectedCell.date &&
              cellDetail.employee.id === selectedCell.employeeId ? (
                cellDetail.checkpoints.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-border-default px-3 py-4 text-center text-xs text-text-muted">
                    No GPS checkpoints recorded for this date.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {cellDetail.checkpoints.map((cp) => {
                      const geoMeta = GEOFENCE_BADGE_META[cp.geofence_result];
                      return (
                        <li
                          key={cp.id}
                          className="rounded-lg border border-border-default bg-surface p-3 text-xs"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge tone="blue">
                                {CHECKPOINT_TYPE_LABELS[cp.checkpoint_type]}
                              </Badge>
                              <Badge tone={geoMeta.tone}>{geoMeta.label}</Badge>
                              {canViewPii && cp.verificationStatus === "verified" ? (
                                <Badge tone="emerald">
                                  AI Verified
                                  {cp.verificationScore != null
                                    ? ` · ${Math.round(cp.verificationScore * 100)}%`
                                    : ""}
                                </Badge>
                              ) : canViewPii && cp.verificationStatus === "mismatch" ? (
                                <Badge tone="rose">
                                  Selfie Mismatch
                                  {cp.verificationScore != null
                                    ? ` · ${Math.round(cp.verificationScore * 100)}%`
                                    : ""}
                                </Badge>
                              ) : canViewPii && cp.verificationStatus === "failed" ? (
                                <Badge tone="amber">AI Check Failed</Badge>
                              ) : null}
                              <span className="font-mono text-[11px] text-text-muted">
                                {formatTime(cp.captured_at, companyTimezone)}
                              </span>
                            </div>

                            {canViewPii && cp.hasSelfie ? (
                              <div className="flex flex-wrap items-center gap-1.5">
                                {canManage ? (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    disabled={verifyingCheckpointId === cp.id}
                                    onClick={() => void handleVerifySelfie(cp.id)}
                                  >
                                    {verifyingCheckpointId === cp.id ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                      <ShieldCheck className="h-3.5 w-3.5" />
                                    )}
                                    AI Verify
                                  </Button>
                                ) : null}
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="secondary"
                                  disabled={selfieLoadingId === cp.id}
                                  onClick={() => void handleViewSelfie(cp.id)}
                                >
                                  {selfieLoadingId === cp.id ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Camera className="h-3.5 w-3.5" />
                                  )}
                                  View Selfie
                                </Button>
                              </div>
                            ) : null}
                          </div>

                          {cp.label ? (
                            <p className="mt-1 font-medium text-text-primary">
                              {cp.label}
                            </p>
                          ) : null}

                          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-text-muted">
                            <span className="font-mono">
                              {cp.lat.toFixed(5)}, {cp.lng.toFixed(5)}
                            </span>
                            {cp.accuracy_m != null ? (
                              <span>±{Math.round(cp.accuracy_m)} m</span>
                            ) : null}
                            {cp.distance_from_office_m != null ? (
                              <span>
                                Office: {formatDistance(cp.distance_from_office_m)}
                              </span>
                            ) : null}
                            {canViewPii && cp.distanceFromHomeM != null ? (
                              <span>
                                Home: {formatDistance(cp.distanceFromHomeM)}
                              </span>
                            ) : null}
                            <a
                              href={isSafeMapsUrl(cp.lat, cp.lng)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-brand-accent hover:underline"
                            >
                              Maps
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>

                          {cp.flags.length > 0 ? (
                            <div className="mt-1.5 flex flex-wrap items-center gap-1">
                              <AlertTriangle className="h-3 w-3 text-amber-600" />
                              {cp.flags.map((flag) => (
                                <Badge key={flag} tone="amber">
                                  {flag.replace(/_/g, " ")}
                                </Badge>
                              ))}
                            </div>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                )
              ) : null}
            </div>

            {/* Manual Override Form (canManage only) */}
            {canManage ? (
              isCellLoading ? (
                <div className="flex items-center gap-2 rounded-lg border border-border-default bg-canvas/60 px-3.5 py-4 text-xs text-text-muted">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Loading attendance record before enabling manual override...
                </div>
              ) : (
                <ManualOverrideForm
                  key={`${selectedCell.employeeId}-${selectedCell.date}-${cellDetail && cellDetail.employee.id === selectedCell.employeeId && cellDetail.date === selectedCell.date ? (cellDetail.day?.updated_at ?? "none") : "none"}`}
                  employeeId={selectedCell.employeeId}
                  attendanceDate={selectedCell.date}
                  existingDay={
                    cellDetail &&
                    cellDetail.employee.id === selectedCell.employeeId &&
                    cellDetail.date === selectedCell.date
                      ? cellDetail.day
                      : null
                  }
                  synthesizedStatus={selectedEntry?.entry?.status ?? null}
                  onSaved={onOverrideSaved}
                  onCancel={handleCloseDialog}
                />
              )
            ) : null}
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}

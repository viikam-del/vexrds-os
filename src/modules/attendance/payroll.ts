import {
  computeMonthlyAttendanceTotals,
  escapeCsvCell,
  type MonthlyAttendanceTotals,
  type SynthesizedEmployeeDay,
} from "./calculations";

export interface PayrollDeductionRules {
  /** Number of late arrivals that trigger one deduction step (0 disables late deductions). */
  latesPerDeductionDay: number;
  /** Days deducted per step (e.g., 0.5 or 1). */
  deductionDaysPerStep: number;
}

export interface PayrollPreviewInputRow {
  employeeId: string;
  employeeCode: string;
  fullName: string;
  designation: string;
  days: SynthesizedEmployeeDay[];
  monthlySalary: number | null;
}

export interface PayrollPreviewRow {
  employeeId: string;
  employeeCode: string;
  fullName: string;
  designation: string;
  totals: MonthlyAttendanceTotals;
  eligibleDays: number;
  basePayableDays: number;
  latePenaltyDays: number;
  unpaidDays: number;
  netPayableDays: number;
  monthlySalary: number | null;
  estimatedPayable: number | null;
}

export const DEFAULT_PAYROLL_RULES: PayrollDeductionRules = {
  latesPerDeductionDay: 3,
  deductionDaysPerStep: 0.5,
};

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function getCalendarDaysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Computes monthly payroll payable days, late deductions, and optional prorated pay
 * directly from synthesized muster roll buckets without duplicating attendance math.
 */
export function computeMonthlyPayrollPreview(params: {
  year: number;
  month: number;
  rules: PayrollDeductionRules;
  rows: PayrollPreviewInputRow[];
}): PayrollPreviewRow[] {
  const daysInMonth = Math.max(1, getCalendarDaysInMonth(params.year, params.month));
  const latesThreshold = Math.max(0, Math.floor(params.rules.latesPerDeductionDay));
  const stepDeduction = Math.max(0, Number(params.rules.deductionDaysPerStep) || 0);

  return params.rows.map((row) => {
    const totals = computeMonthlyAttendanceTotals(row.days);
    const eligibleDays = round1(
      totals.fullDaysWorked +
        totals.halfDaysWorked +
        totals.paidLeaveDays +
        totals.unpaidLeaveDays +
        totals.holidays +
        totals.weekOffs +
        totals.absent
    );

    const basePayableDays = round1(
      totals.fullDaysWorked +
        totals.halfDaysWorked * 0.5 +
        totals.paidLeaveDays +
        totals.holidays +
        totals.weekOffs
    );

    const penaltySteps =
      latesThreshold > 0 ? Math.floor(totals.lateDays / latesThreshold) : 0;
    const rawLatePenalty = round1(penaltySteps * stepDeduction);
    const latePenaltyDays = Math.min(basePayableDays, rawLatePenalty);

    const netPayableDays = Math.max(0, round1(basePayableDays - latePenaltyDays));
    const unpaidDays = Math.max(0, round1(eligibleDays - netPayableDays));

    const validSalary =
      row.monthlySalary !== null &&
      Number.isFinite(row.monthlySalary) &&
      row.monthlySalary > 0
        ? row.monthlySalary
        : null;

    const estimatedPayable =
      validSalary !== null
        ? Math.round((validSalary / daysInMonth) * netPayableDays)
        : null;

    return {
      employeeId: row.employeeId,
      employeeCode: row.employeeCode,
      fullName: row.fullName,
      designation: row.designation,
      totals,
      eligibleDays,
      basePayableDays,
      latePenaltyDays,
      unpaidDays,
      netPayableDays,
      monthlySalary: validSalary,
      estimatedPayable,
    };
  });
}

const PAYROLL_CSV_HEADERS = [
  "Employee Code",
  "Name",
  "Designation",
  "Eligible Days",
  "Full Days",
  "Half Days",
  "Paid Leave",
  "Holidays & Week Offs",
  "Unpaid Leave (LOP)",
  "Absent",
  "Late Days",
  "Late Penalty Days",
  "Net Payable Days",
  "Worked Hours",
  "Base Monthly Salary (INR)",
  "Estimated Payable (INR)",
] as const;

export function buildPayrollPreviewCsv(rows: PayrollPreviewRow[]): string {
  const headerLine = PAYROLL_CSV_HEADERS.map(escapeCsvCell).join(",");
  const bodyLines = rows.map((row) =>
    [
      row.employeeCode,
      row.fullName,
      row.designation,
      row.eligibleDays,
      row.totals.fullDaysWorked,
      row.totals.halfDaysWorked,
      row.totals.paidLeaveDays,
      round1(row.totals.holidays + row.totals.weekOffs),
      row.totals.unpaidLeaveDays,
      row.totals.absent,
      row.totals.lateDays,
      row.latePenaltyDays,
      row.netPayableDays,
      row.totals.totalWorkedHours,
      row.monthlySalary ?? "",
      row.estimatedPayable ?? "",
    ]
      .map(escapeCsvCell)
      .join(",")
  );
  return [headerLine, ...bodyLines].join("\n");
}

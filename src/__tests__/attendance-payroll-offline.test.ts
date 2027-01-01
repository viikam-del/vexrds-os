import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AttendanceDayInput,
  SynthesizedEmployeeDay,
} from "@/modules/attendance/calculations";
import {
  buildPayrollPreviewCsv,
  computeMonthlyPayrollPreview,
} from "@/modules/attendance/payroll";

const mockRecordPunchAction = vi.fn();

vi.mock("@/modules/attendance/actions", () => ({
  recordPunchCheckpointAction: (...args: unknown[]) =>
    mockRecordPunchAction(...args),
}));

import {
  enqueueOfflineAttendancePunch,
  listOfflineAttendancePunches,
  removeOfflineAttendancePunch,
  replayOfflineAttendanceQueue,
} from "@/modules/attendance/offline-queue";

function makeSynthDay(
  date: string,
  status: SynthesizedEmployeeDay["status"],
  dayOverrides: Partial<AttendanceDayInput> = {}
): SynthesizedEmployeeDay {
  const needsRow = status !== "absent" && status !== "holiday" && status !== "week_off";
  return {
    attendanceDate: date,
    status,
    holidayName: status === "holiday" ? "Holiday" : null,
    isMissingCheckout: false,
    day: needsRow
      ? {
          attendanceDate: date,
          status: status === "not_applicable" || status === "not_punched" ? "present" : status,
          isLate: false,
          isFieldDuty: false,
          leavePortion: "none",
          leavePayType: null,
          checkInAt: `${date}T04:00:00Z`,
          checkOutAt: `${date}T13:00:00Z`,
          workedMinutes: 480,
          lateMinutes: 0,
          isFlagged: false,
          flags: [],
          isManualOverride: false,
          ...dayOverrides,
        }
      : null,
  };
}

describe("computeMonthlyPayrollPreview & buildPayrollPreviewCsv", () => {
  it("calculates payable days, late deductions, and prorated salary across month lengths", () => {
    const days: SynthesizedEmployeeDay[] = [
      makeSynthDay("2027-01-01", "holiday"),
      makeSynthDay("2027-01-02", "present", { isLate: true }),
      makeSynthDay("2027-01-03", "week_off"),
      makeSynthDay("2027-01-04", "present", { isLate: true }),
      makeSynthDay("2027-01-05", "present", { isLate: true }),
      makeSynthDay("2027-01-06", "present", { isLate: true }), // 4 lates -> 1 step (0.5d) when threshold = 3
      makeSynthDay("2027-01-07", "half_day", { workedMinutes: 200 }),
      makeSynthDay("2027-01-08", "paid_leave", {
        leavePortion: "full",
        leavePayType: "paid",
      }),
      makeSynthDay("2027-01-09", "unpaid_leave", {
        leavePortion: "full",
        leavePayType: "unpaid",
      }),
      makeSynthDay("2027-01-10", "absent"),
    ];

    const [row] = computeMonthlyPayrollPreview({
      year: 2027,
      month: 1, // 31 days
      rules: { latesPerDeductionDay: 3, deductionDaysPerStep: 0.5 },
      rows: [
        {
          employeeId: "emp-1",
          employeeCode: "EMP-01",
          fullName: "=cmd|' /C calc'!A0", // CSV injection probe
          designation: "Field Engineer",
          days,
          monthlySalary: 31000,
        },
      ],
    });

    // Base payable = 4 present + 0.5 (1 half_day) + 1 paid_leave + 1 holiday + 1 week_off = 7.5
    // Late penalty = floor(4 / 3) * 0.5 = 0.5
    // Net payable = 7.0 out of 10 eligible days -> 31000 / 31 * 7 = 7000
    expect(row.eligibleDays).toBe(10);
    expect(row.basePayableDays).toBe(7.5);
    expect(row.latePenaltyDays).toBe(0.5);
    expect(row.netPayableDays).toBe(7);
    expect(row.unpaidDays).toBe(3);
    expect(row.estimatedPayable).toBe(7000);

    const csv = buildPayrollPreviewCsv([row]);
    expect(csv.split("\n")[1]).toContain("'=cmd|' /C calc'!A0");
    expect(csv.split("\n")[1]).toContain(",7,");
    expect(csv.split("\n")[1]).toContain(",31000,7000");
  });

  it("supports disabling late deductions cleanly", () => {
    const [row] = computeMonthlyPayrollPreview({
      year: 2027,
      month: 2, // 28 days
      rules: { latesPerDeductionDay: 0, deductionDaysPerStep: 1 },
      rows: [
        {
          employeeId: "emp-2",
          employeeCode: "EMP-02",
          fullName: "Neha Sales",
          designation: "Sales",
          days: [
            makeSynthDay("2027-02-01", "present", { isLate: true }),
            makeSynthDay("2027-02-02", "present", { isLate: true }),
            makeSynthDay("2027-02-03", "present", { isLate: true }),
          ],
          monthlySalary: 28000,
        },
      ],
    });

    expect(row.latePenaltyDays).toBe(0);
    expect(row.netPayableDays).toBe(3);
    expect(row.estimatedPayable).toBe(3000);
  });
});

describe("offline attendance queue & replay", () => {
  const store = new Map<string, string>();
  let originalWindow: unknown;
  let originalNavigator: unknown;

  beforeEach(() => {
    store.clear();
    mockRecordPunchAction.mockReset();
    originalWindow = (globalThis as { window?: unknown }).window;
    originalNavigator = (globalThis as { navigator?: unknown }).navigator;

    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        localStorage: {
          getItem: (k: string) => store.get(k) ?? null,
          setItem: (k: string, v: string) => store.set(k, v),
          removeItem: (k: string) => store.delete(k),
        },
      },
    });

    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: { onLine: true },
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: originalWindow,
    });
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: originalNavigator,
    });
  });

  it("queues checkpoints chronologically, preserves failed/offline items, and removes synced items", async () => {
    await enqueueOfflineAttendancePunch({
      clientSyncId: "sync-stop",
      checkpointType: "stop_arrive",
      source: "visit_sync",
      capturedAt: "2027-01-01T06:00:00Z",
      lat: 19.1,
      lng: 72.9,
      accuracyM: 25,
      label: "Client Site",
    });
    await enqueueOfflineAttendancePunch({
      clientSyncId: "sync-checkin",
      checkpointType: "check_in",
      source: "pwa_manual",
      capturedAt: "2027-01-01T04:00:00Z",
      lat: 19.08,
      lng: 72.88,
      accuracyM: 20,
      label: null,
    });

    const queued = listOfflineAttendancePunches();
    expect(queued.map((q) => q.clientSyncId)).toEqual([
      "sync-checkin",
      "sync-stop",
    ]);

    mockRecordPunchAction
      .mockResolvedValueOnce({
        ok: true,
        data: { blocked: false, checkpoint: { id: "cp-1" } },
      })
      .mockResolvedValueOnce({
        ok: false,
        error: "Punches older than 12 hours cannot be recorded directly.",
      });

    const summary = await replayOfflineAttendanceQueue();
    expect(summary).toEqual({
      syncedCount: 1,
      blockedCount: 0,
      failedCount: 1,
      pausedOffline: false,
      lastBlockReason: null,
    });

    expect(mockRecordPunchAction.mock.calls[0]?.[0]).toMatchObject({
      clientSyncId: "sync-checkin",
    });
    const remaining = listOfflineAttendancePunches();
    expect(remaining).toHaveLength(1);
    expect(remaining[0]?.clientSyncId).toBe("sync-stop");
    expect(remaining[0]?.lastError).toContain("12 hours");

    await removeOfflineAttendancePunch("sync-stop");
    expect(listOfflineAttendancePunches()).toHaveLength(0);
  });

  it("pauses replay cleanly without losing items when network drops mid-sync", async () => {
    await enqueueOfflineAttendancePunch({
      clientSyncId: "sync-1",
      checkpointType: "travel_start",
      source: "pwa_manual",
      capturedAt: "2027-01-01T04:30:00Z",
      lat: 19.08,
      lng: 72.88,
      accuracyM: 15,
    });

    mockRecordPunchAction.mockRejectedValueOnce(new TypeError("Failed to fetch"));

    const summary = await replayOfflineAttendanceQueue();
    expect(summary.pausedOffline).toBe(true);
    expect(summary.syncedCount).toBe(0);
    expect(listOfflineAttendancePunches()).toHaveLength(1);
    expect(listOfflineAttendancePunches()[0]?.lastError).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import {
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
} from "@/modules/attendance/schemas";
import {
  mergeWorkingHours,
  NON_PII_CHECKPOINT_COLUMNS,
  stripCheckpointPii,
  validatePunchCaptureWindow,
  validatePunchDayTransition,
} from "@/modules/attendance/service";

const EMP_ID = "11111111-1111-4111-8111-111111111111";
const LOC_ID = "22222222-2222-4222-8222-222222222222";
const REQ_ID = "33333333-3333-4333-8333-333333333333";

describe("punchCheckpointSchema", () => {
  it("accepts valid GPS coordinates and clientSyncId", () => {
    const parsed = punchCheckpointSchema.safeParse({
      checkpointType: "check_in",
      source: "pwa_manual",
      lat: 28.6139,
      lng: 77.209,
      accuracyM: 18.5,
      clientSyncId: "sync-abc-123",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.clientSyncId).toBe("sync-abc-123");
      expect(parsed.data.source).toBe("pwa_manual");
    }
  });

  it("rejects out-of-range latitude and longitude", () => {
    expect(
      punchCheckpointSchema.safeParse({
        checkpointType: "check_in",
        lat: 95,
        lng: 77.209,
      }).success
    ).toBe(false);

    expect(
      punchCheckpointSchema.safeParse({
        checkpointType: "check_in",
        lat: -91,
        lng: 77.209,
      }).success
    ).toBe(false);

    expect(
      punchCheckpointSchema.safeParse({
        checkpointType: "check_in",
        lat: 28.6,
        lng: 181,
      }).success
    ).toBe(false);
  });

  it("rejects invalid checkpointType and negative accuracy", () => {
    expect(
      punchCheckpointSchema.safeParse({
        checkpointType: "teleport",
        lat: 28.6,
        lng: 77.2,
      }).success
    ).toBe(false);

    expect(
      punchCheckpointSchema.safeParse({
        checkpointType: "manual_ping",
        lat: 28.6,
        lng: 77.2,
        accuracyM: -5,
      }).success
    ).toBe(false);
  });
});

describe("manualOverrideSchema", () => {
  it("rejects overrideReason shorter than 5 characters", () => {
    const res = manualOverrideSchema.safeParse({
      employeeId: EMP_ID,
      attendanceDate: "2026-12-28",
      status: "present",
      overrideReason: "late",
    });
    expect(res.success).toBe(false);
  });

  it("accepts orthogonal isLate and isFieldDuty flags with valid reason", () => {
    const res = manualOverrideSchema.safeParse({
      employeeId: EMP_ID,
      attendanceDate: "2026-12-28",
      status: "present",
      isLate: true,
      isFieldDuty: true,
      checkInAt: "2026-12-28T04:45:00Z",
      checkOutAt: "2026-12-28T13:15:00Z",
      overrideReason: "Approved client emergency visit override",
    });
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.isLate).toBe(true);
      expect(res.data.isFieldDuty).toBe(true);
    }
  });

  it("rejects checkOutAt earlier than checkInAt", () => {
    const res = manualOverrideSchema.safeParse({
      employeeId: EMP_ID,
      attendanceDate: "2026-12-28",
      status: "present",
      checkInAt: "2026-12-28T12:00:00Z",
      checkOutAt: "2026-12-28T08:00:00Z",
      overrideReason: "Corrected punch timestamps",
    });
    expect(res.success).toBe(false);
  });
});

describe("upsertEmployeeProfileSchema", () => {
  it("rejects unpaired homeLat/homeLng coordinates", () => {
    expect(
      upsertEmployeeProfileSchema.safeParse({
        employeeId: EMP_ID,
        homeLat: 28.6139,
        homeLng: null,
      }).success
    ).toBe(false);

    expect(
      upsertEmployeeProfileSchema.safeParse({
        employeeId: EMP_ID,
        homeLat: null,
        homeLng: 77.209,
      }).success
    ).toBe(false);

    expect(
      upsertEmployeeProfileSchema.safeParse({
        employeeId: EMP_ID,
        homeLat: 28.6139,
      }).success
    ).toBe(false);
  });

  it("accepts both coordinates null or both valid numbers", () => {
    expect(
      upsertEmployeeProfileSchema.safeParse({
        employeeId: EMP_ID,
        homeLat: null,
        homeLng: null,
      }).success
    ).toBe(true);

    expect(
      upsertEmployeeProfileSchema.safeParse({
        employeeId: EMP_ID,
        joiningDate: "2026-04-01",
        homeAddress: "12 MG Road, Noida",
        homeLat: 28.5355,
        homeLng: 77.391,
        homeExclusionRadiusM: 350,
        attendanceMode: "home_exclusion_only",
      }).success
    ).toBe(true);
  });
});

describe("updatePolicySchema", () => {
  it("rejects unpaired office coordinates and inverted day thresholds", () => {
    expect(
      updatePolicySchema.safeParse({
        rolloutDate: "2026-12-01",
        officeLat: 28.6,
        officeLng: null,
      }).success
    ).toBe(false);

    expect(
      updatePolicySchema.safeParse({
        rolloutDate: "2026-12-01",
        halfDayThresholdMinutes: 300,
        fullDayThresholdMinutes: 240,
      }).success
    ).toBe(false);
  });

  it("accepts valid policy configuration", () => {
    expect(
      updatePolicySchema.safeParse({
        rolloutDate: "2026-12-01",
        officeName: "VEXRDS HQ",
        officeLat: 28.6139,
        officeLng: 77.209,
        officeRadiusM: 200,
        defaultHomeExclusionRadiusM: 300,
        defaultAttendanceMode: "office_and_home",
        shiftGraceMinutes: 15,
        halfDayThresholdMinutes: 240,
        fullDayThresholdMinutes: 420,
        unknownStopThresholdMinutes: 15,
        maxGpsAccuracyM: 250,
        requireSelfieOnPunch: true,
        defaultAnnualLeaveQuota: { casual: 12, sick: 6, earned: 12 },
      }).success
    ).toBe(true);
  });
});

describe("createLeaveRequestSchema", () => {
  it("rejects endDate before startDate", () => {
    const res = createLeaveRequestSchema.safeParse({
      leaveType: "casual",
      startDate: "2026-12-28",
      endDate: "2026-12-25",
      isHalfDay: false,
      reason: "Family function out of town",
    });
    expect(res.success).toBe(false);
  });

  it("requires halfDayPeriod when isHalfDay is true and enforces single date", () => {
    expect(
      createLeaveRequestSchema.safeParse({
        leaveType: "casual",
        startDate: "2026-12-28",
        endDate: "2026-12-28",
        isHalfDay: true,
        reason: "Doctor appointment in the morning",
      }).success
    ).toBe(false);

    expect(
      createLeaveRequestSchema.safeParse({
        leaveType: "casual",
        startDate: "2026-12-28",
        endDate: "2026-12-29",
        isHalfDay: true,
        halfDayPeriod: "first_half",
        reason: "Doctor appointment in the morning",
      }).success
    ).toBe(false);

    expect(
      createLeaveRequestSchema.safeParse({
        leaveType: "casual",
        startDate: "2026-12-28",
        endDate: "2026-12-28",
        isHalfDay: false,
        halfDayPeriod: "first_half",
        reason: "Personal work",
      }).success
    ).toBe(false);

    expect(
      createLeaveRequestSchema.safeParse({
        leaveType: "casual",
        startDate: "2026-12-28",
        endDate: "2026-12-28",
        isHalfDay: true,
        halfDayPeriod: "second_half",
        reason: "Doctor appointment in the afternoon",
      }).success
    ).toBe(true);
  });
});

describe("remaining attendance schemas", () => {
  it("validates holiday, decideLeave, regularization, adjustLeaveBalance, and pinCustomerLocation schemas", () => {
    expect(
      createHolidaySchema.safeParse({
        holidayDate: "2027-01-26",
        name: "Republic Day",
        holidayType: "public",
      }).success
    ).toBe(true);

    expect(
      decideLeaveSchema.safeParse({
        leaveRequestId: REQ_ID,
        decision: "approved",
        decisionNote: "Coverage confirmed",
      }).success
    ).toBe(true);

    expect(
      createRegularizationSchema.safeParse({
        attendanceDate: "2026-12-28",
        requestedStatus: "present",
        reason: "Phone battery died before check-in punch",
      }).success
    ).toBe(true);

    expect(
      adjustLeaveBalanceSchema.safeParse({
        employeeId: EMP_ID,
        year: 2027,
        leaveType: "earned",
        allocatedDays: 15,
        carriedForwardDays: 3,
      }).success
    ).toBe(true);

    expect(
      pinCustomerLocationSchema.safeParse({
        locationId: LOC_ID,
        lat: 19.076,
        lng: 72.8777,
        geoSource: "gps_capture",
      }).success
    ).toBe(true);
  });
});

describe("NON_PII_CHECKPOINT_COLUMNS and stripCheckpointPii", () => {
  it("lists the exact 26 non-PII columns without distance_from_home_m or selfie_storage_path", () => {
    const columns = NON_PII_CHECKPOINT_COLUMNS.split(",").map((c) => c.trim());
    expect(columns).toHaveLength(26);
    expect(columns).not.toContain("distance_from_home_m");
    expect(columns).not.toContain("selfie_storage_path");
    expect(columns).toContain("distance_from_office_m");
    expect(columns).toContain("lat");
    expect(columns).toContain("lng");
  });

  it("strips selfie_storage_path and distance_from_home_m when neither self nor view_pii", () => {
    const cp = {
      id: "cp-1",
      lat: 28.6139,
      lng: 77.209,
      selfie_storage_path: "company/emp/2026-12-28/uuid.jpg",
      distance_from_home_m: 412.5,
    };

    const stripped = stripCheckpointPii(cp, {
      isSelf: false,
      canViewPii: false,
    });
    expect(stripped.selfie_storage_path).toBeNull();
    expect(stripped.distance_from_home_m).toBeNull();
    expect(stripped.lat).toBe(28.6139);
    // Original object must not be mutated
    expect(cp.selfie_storage_path).toBe("company/emp/2026-12-28/uuid.jpg");
    expect(cp.distance_from_home_m).toBe(412.5);
  });

  it("preserves PII fields for view_pii holders and self", () => {
    const cp = {
      id: "cp-1",
      selfie_storage_path: "company/emp/2026-12-28/uuid.jpg",
      distance_from_home_m: 412.5,
    };

    expect(
      stripCheckpointPii(cp, { isSelf: false, canViewPii: true })
    ).toEqual(cp);
    expect(
      stripCheckpointPii(cp, { isSelf: true, canViewPii: false })
    ).toEqual(cp);
  });
});

describe("punch validation and working-hours helpers", () => {
  it("accepts timestamps within the 12h past grace and 10m future skew windows and rejects outside", () => {
    const nowMs = Date.parse("2026-12-28T10:00:00Z");

    expect(
      validatePunchCaptureWindow({
        capturedAt: "2026-12-28T00:00:00Z", // 10h ago
        timezone: "Asia/Kolkata",
        nowMs,
      }).attendanceDate
    ).toBe("2026-12-28");

    expect(
      validatePunchCaptureWindow({
        capturedAt: "2026-12-28T10:09:00Z", // +9m skew
        timezone: "Asia/Kolkata",
        nowMs,
      }).attendanceDate
    ).toBe("2026-12-28");

    expect(() =>
      validatePunchCaptureWindow({
        capturedAt: "2026-12-27T21:59:00Z", // >12h old
        timezone: "Asia/Kolkata",
        nowMs,
      })
    ).toThrow(/regularization request/i);

    expect(() =>
      validatePunchCaptureWindow({
        capturedAt: "2026-12-28T10:11:00Z", // >10m future
        timezone: "Asia/Kolkata",
        nowMs,
      })
    ).toThrow(/10 minutes in the future/i);
  });

  it("rejects check_out earlier than check_in and invalid punch transitions", () => {
    const openDay = {
      check_in_at: "2026-12-28T04:00:00Z",
      check_out_at: null,
      is_manual_override: false,
    };

    expect(() =>
      validatePunchDayTransition({
        checkpointType: "check_out",
        capturedAt: "2026-12-28T03:59:00Z",
        existingDay: openDay,
      })
    ).toThrow(/earlier than check-in/i);

    expect(() =>
      validatePunchDayTransition({
        checkpointType: "check_out",
        capturedAt: "2026-12-28T04:00:00Z",
        existingDay: openDay,
      })
    ).not.toThrow();

    expect(() =>
      validatePunchDayTransition({
        checkpointType: "check_in",
        capturedAt: "2026-12-28T05:00:00Z",
        existingDay: openDay,
      })
    ).toThrow(/already checked in/i);

    expect(() =>
      validatePunchDayTransition({
        checkpointType: "check_out",
        capturedAt: "2026-12-28T05:00:00Z",
        existingDay: null,
      })
    ).toThrow(/check in before checking out/i);

    expect(() =>
      validatePunchDayTransition({
        checkpointType: "check_in",
        capturedAt: "2026-12-28T05:00:00Z",
        existingDay: {
          check_in_at: null,
          check_out_at: null,
          is_manual_override: true,
        },
      })
    ).toThrow(/manually overridden/i);
  });

  it("merges per-employee working_hours_override without mutating company defaults", () => {
    const base = {
      monday: { enabled: true, start: "09:30", end: "18:30" },
      saturday: { enabled: true, start: "09:30", end: "14:30" },
      sunday: { enabled: false, start: null, end: null },
    };
    const merged = mergeWorkingHours(base, {
      saturday: { enabled: false, start: null, end: null },
      sunday: { enabled: true, start: "10:00", end: "16:00" },
      invalid: { foo: "bar" },
    });

    expect(merged.monday).toEqual(base.monday);
    expect(merged.saturday).toEqual({ enabled: false, start: null, end: null });
    expect(merged.sunday).toEqual({ enabled: true, start: "10:00", end: "16:00" });
    expect(merged).not.toHaveProperty("invalid");
    expect(base.saturday.enabled).toBe(true);
  });
});

describe("decideCompOffSchema", () => {
  it("validates approve and dismiss comp-off decisions", () => {
    expect(
      decideCompOffSchema.safeParse({
        attendanceDayId: REQ_ID,
        decision: "approve",
        creditDays: 1,
      }).success
    ).toBe(true);

    expect(
      decideCompOffSchema.safeParse({
        attendanceDayId: REQ_ID,
        decision: "dismiss",
      }).success
    ).toBe(true);

    expect(
      decideCompOffSchema.safeParse({
        attendanceDayId: REQ_ID,
        decision: "approve",
        creditDays: 2,
      }).success
    ).toBe(false);
  });
});

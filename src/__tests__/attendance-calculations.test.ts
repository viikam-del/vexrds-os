import { describe, expect, it } from "vitest";
import {
  buildAttendanceCsv,
  computeCheckInMetrics,
  computeCheckOutMetrics,
  computeMonthlyAttendanceTotals,
  countWorkingLeaveDays,
  escapeCsvCell,
  evaluateCompOffEligibility,
  getCalendarYear,
  getCompanyLocalDate,
  getCompanyLocalTimeHHMM,
  getLocalDayOfWeek,
  synthesizeMonthRegister,
  type AttendanceDayInput,
  type CompanyHolidayInput,
  type SynthesizedEmployeeDay,
  type WorkingHoursMap,
} from "@/modules/attendance/calculations";

const STANDARD_WORKING_HOURS: WorkingHoursMap = {
  monday: { enabled: true, start: "09:30", end: "18:30" },
  tuesday: { enabled: true, start: "09:30", end: "18:30" },
  wednesday: { enabled: true, start: "09:30", end: "18:30" },
  thursday: { enabled: true, start: "09:30", end: "18:30" },
  friday: { enabled: true, start: "09:30", end: "18:30" },
  saturday: { enabled: true, start: "09:30", end: "14:30" },
  sunday: { enabled: false, start: null, end: null },
};

function makeDay(
  overrides: Partial<AttendanceDayInput> & { attendanceDate: string }
): AttendanceDayInput {
  return {
    status: "present",
    isLate: false,
    isFieldDuty: false,
    leavePortion: "none",
    leavePayType: null,
    checkInAt: `${overrides.attendanceDate}T04:00:00Z`,
    checkOutAt: `${overrides.attendanceDate}T13:00:00Z`,
    workedMinutes: 540,
    lateMinutes: 0,
    isFlagged: false,
    flags: [],
    isManualOverride: false,
    ...overrides,
  };
}

describe("timezone and date helpers", () => {
  it("converts UTC timestamp crossing midnight in Asia/Kolkata to next calendar date and year", () => {
    const localDate = getCompanyLocalDate("2026-12-31T19:00:00Z", "Asia/Kolkata");
    expect(localDate).toBe("2027-01-01");
    expect(getCalendarYear(localDate)).toBe(2027);
  });

  it("handles negative UTC offset rollovers without local host timezone drift", () => {
    const localDate = getCompanyLocalDate(
      "2026-07-01T02:00:00Z",
      "America/New_York"
    );
    expect(localDate).toBe("2026-06-30");
    expect(getCalendarYear(localDate)).toBe(2026);
  });

  it("formats company local HH:MM in 24-hour time including 00:00 midnight", () => {
    expect(
      getCompanyLocalTimeHHMM("2026-12-31T19:00:00Z", "Asia/Kolkata")
    ).toBe("00:30");
    expect(
      getCompanyLocalTimeHHMM("2026-12-31T18:30:00Z", "Asia/Kolkata")
    ).toBe("00:00");
  });

  it("returns lowercase weekday name for YYYY-MM-DD", () => {
    expect(getLocalDayOfWeek("2026-12-27")).toBe("sunday");
    expect(getLocalDayOfWeek("2026-12-28")).toBe("monday");
    expect(getLocalDayOfWeek("2027-01-01")).toBe("friday");
  });
});

describe("countWorkingLeaveDays", () => {
  const holidays: CompanyHolidayInput[] = [
    {
      holidayDate: "2026-12-25",
      name: "Christmas",
      holidayType: "public",
      isActive: true,
    },
    {
      holidayDate: "2026-12-26",
      name: "Company Founders Day",
      holidayType: "company",
      isActive: true,
    },
    {
      holidayDate: "2026-12-28",
      name: "Optional Feast",
      holidayType: "optional",
      isActive: true,
    },
    {
      holidayDate: "2026-12-29",
      name: "Inactive Holiday",
      holidayType: "public",
      isActive: false,
    },
  ];

  it("skips disabled weekdays and active public/company holidays, but counts optional and inactive holidays", () => {
    // Dec 24 (Thu, work), Dec 25 (Fri, public holiday - skip), Dec 26 (Sat, company holiday - skip),
    // Dec 27 (Sun, disabled - skip), Dec 28 (Mon, optional holiday - count), Dec 29 (Tue, inactive - count)
    const days = countWorkingLeaveDays({
      startDate: "2026-12-24",
      endDate: "2026-12-29",
      isHalfDay: false,
      workingHours: STANDARD_WORKING_HOURS,
      holidays,
    });
    expect(days).toBe(3);
  });

  it("returns 0.5 when isHalfDay is true", () => {
    expect(
      countWorkingLeaveDays({
        startDate: "2026-12-24",
        endDate: "2026-12-24",
        isHalfDay: true,
        workingHours: STANDARD_WORKING_HOURS,
        holidays,
      })
    ).toBe(0.5);
  });

  it("returns 0 when endDate precedes startDate", () => {
    expect(
      countWorkingLeaveDays({
        startDate: "2026-12-28",
        endDate: "2026-12-24",
        isHalfDay: false,
        workingHours: STANDARD_WORKING_HOURS,
        holidays,
      })
    ).toBe(0);
  });
});

describe("computeCheckInMetrics", () => {
  it("marks on-time within grace period as present and not late", () => {
    // 09:45 IST = 04:15 UTC; shift starts 09:30 + 15m grace = 09:45
    const result = computeCheckInMetrics({
      capturedAt: "2026-12-28T04:15:00Z",
      timezone: "Asia/Kolkata",
      workingHours: STANDARD_WORKING_HOURS,
      shiftGraceMinutes: 15,
      existingDay: null,
      isHolidayOrWeekOff: false,
      outsideOffice: false,
    });

    expect(result).toEqual({
      attendanceDate: "2026-12-28",
      status: "present",
      isLate: false,
      lateMinutes: 0,
      isFieldDuty: false,
      isFlagged: false,
      flags: [],
    });
  });

  it("computes lateMinutes past shift start + grace and sets isFieldDuty when outsideOffice", () => {
    // 10:00 IST = 04:30 UTC; shift 09:30 + 15m grace = 09:45 -> 15 mins late
    const result = computeCheckInMetrics({
      capturedAt: "2026-12-28T04:30:00Z",
      timezone: "Asia/Kolkata",
      workingHours: STANDARD_WORKING_HOURS,
      shiftGraceMinutes: 15,
      existingDay: null,
      isHolidayOrWeekOff: false,
      outsideOffice: true,
    });

    expect(result).toEqual({
      attendanceDate: "2026-12-28",
      status: "present",
      isLate: true,
      lateMinutes: 15,
      isFieldDuty: true,
      isFlagged: false,
      flags: [],
    });
  });

  it("flags punches on holiday or week-off with punched_on_non_working_day", () => {
    const result = computeCheckInMetrics({
      capturedAt: "2026-12-27T04:30:00Z",
      timezone: "Asia/Kolkata",
      workingHours: STANDARD_WORKING_HOURS,
      shiftGraceMinutes: 15,
      existingDay: null,
      isHolidayOrWeekOff: true,
      outsideOffice: false,
    });

    expect(result.attendanceDate).toBe("2026-12-27");
    expect(result.status).toBe("present");
    expect(result.isFlagged).toBe(true);
    expect(result.flags).toContain("punched_on_non_working_day");
  });

  it("flags punches on full-day leave with punched_on_leave while preserving existing flags", () => {
    const existing = makeDay({
      attendanceDate: "2026-12-28",
      status: "paid_leave",
      leavePortion: "full",
      leavePayType: "paid",
      checkInAt: null,
      checkOutAt: null,
      workedMinutes: 0,
      flags: ["geo_flagged"],
      isFlagged: true,
    });

    const result = computeCheckInMetrics({
      capturedAt: "2026-12-28T04:00:00Z",
      timezone: "Asia/Kolkata",
      workingHours: STANDARD_WORKING_HOURS,
      shiftGraceMinutes: 15,
      existingDay: existing,
      isHolidayOrWeekOff: false,
      outsideOffice: false,
    });

    expect(result.status).toBe("present");
    expect(result.isFlagged).toBe(true);
    expect(result.flags).toEqual(["geo_flagged", "punched_on_leave"]);
  });
});

describe("computeCheckOutMetrics", () => {
  it("classifies worked minutes below halfDayThresholdMinutes as half_day", () => {
    const existing = makeDay({
      attendanceDate: "2026-12-28",
      leavePortion: "first_half",
      leavePayType: "paid",
      checkOutAt: null,
      workedMinutes: 0,
    });

    // 3 hours 59 minutes = 239 mins (< 240)
    const result = computeCheckOutMetrics({
      checkInAt: "2026-12-28T04:00:00Z",
      checkOutAt: "2026-12-28T07:59:59Z",
      halfDayThresholdMinutes: 240,
      fullDayThresholdMinutes: 480,
      existingDay: existing,
    });

    expect(result).toEqual({
      status: "half_day",
      workedMinutes: 239,
      isFlagged: false,
      flags: [],
      leavePortion: "first_half",
      leavePayType: "paid",
    });
  });

  it("classifies worked minutes between halfDay and fullDay thresholds as present with short_hours flag", () => {
    const existing = makeDay({
      attendanceDate: "2026-12-28",
      checkOutAt: null,
      workedMinutes: 0,
    });

    // 6 hours = 360 mins
    const result = computeCheckOutMetrics({
      checkInAt: "2026-12-28T04:00:00Z",
      checkOutAt: "2026-12-28T10:00:00Z",
      halfDayThresholdMinutes: 240,
      fullDayThresholdMinutes: 480,
      existingDay: existing,
    });

    expect(result).toEqual({
      status: "present",
      workedMinutes: 360,
      isFlagged: true,
      flags: ["short_hours"],
      leavePortion: "none",
      leavePayType: null,
    });
  });

  it("classifies worked minutes at or above fullDayThresholdMinutes as present without short_hours", () => {
    const existing = makeDay({
      attendanceDate: "2026-12-28",
      checkOutAt: null,
      workedMinutes: 0,
    });

    const result = computeCheckOutMetrics({
      checkInAt: "2026-12-28T04:00:00Z",
      checkOutAt: "2026-12-28T12:00:00Z",
      halfDayThresholdMinutes: 240,
      fullDayThresholdMinutes: 480,
      existingDay: existing,
    });

    expect(result).toEqual({
      status: "present",
      workedMinutes: 480,
      isFlagged: false,
      flags: [],
      leavePortion: "none",
      leavePayType: null,
    });
  });

  it("preserves status and flags when isManualOverride is true", () => {
    const existing = makeDay({
      attendanceDate: "2026-12-28",
      status: "present",
      isManualOverride: true,
      isFlagged: false,
      flags: [],
      checkOutAt: null,
      workedMinutes: 0,
    });

    const result = computeCheckOutMetrics({
      checkInAt: "2026-12-28T04:00:00Z",
      checkOutAt: "2026-12-28T06:00:00Z",
      halfDayThresholdMinutes: 240,
      fullDayThresholdMinutes: 480,
      existingDay: existing,
    });

    expect(result.status).toBe("present");
    expect(result.workedMinutes).toBe(120);
    expect(result.isFlagged).toBe(false);
    expect(result.flags).toEqual([]);
  });
});

describe("synthesizeMonthRegister", () => {
  it("synthesizes cutoff, holidays, week_off, absent, not_punched, not_applicable, and missing checkout", () => {
    const holidays: CompanyHolidayInput[] = [
      {
        holidayDate: "2026-12-08",
        name: "Company Day",
        holidayType: "company",
        isActive: true,
      },
      {
        holidayDate: "2026-12-09",
        name: "Optional Day",
        holidayType: "optional",
        isActive: true,
      },
    ];

    const recordedDays: AttendanceDayInput[] = [
      // Dec 7 (Mon): punched in, never checked out -> missing checkout (since < todayDate)
      makeDay({
        attendanceDate: "2026-12-07",
        checkOutAt: null,
        workedMinutes: 0,
      }),
      // Dec 15 (Tue, future relative to todayDate 2026-12-10): pre-approved leave
      makeDay({
        attendanceDate: "2026-12-15",
        status: "paid_leave",
        leavePortion: "full",
        leavePayType: "paid",
        checkInAt: null,
        checkOutAt: null,
        workedMinutes: 0,
      }),
    ];

    const register = synthesizeMonthRegister({
      year: 2026,
      month: 12,
      todayDate: "2026-12-10",
      rolloutDate: "2026-12-01",
      joiningDate: "2026-12-05",
      workingHours: STANDARD_WORKING_HOURS,
      holidays,
      recordedDays,
    });

    expect(register).toHaveLength(31);

    const byDate = new Map(register.map((d) => [d.attendanceDate, d]));

    // Before joiningDate (cutoff = 2026-12-05)
    expect(byDate.get("2026-12-04")?.status).toBe("not_applicable");
    // Dec 5 (Sat, working day, no punch, < today) -> absent
    expect(byDate.get("2026-12-05")?.status).toBe("absent");
    // Dec 6 (Sun, disabled, no punch, < today) -> week_off
    expect(byDate.get("2026-12-06")?.status).toBe("week_off");
    // Dec 7 (Mon, recorded without checkout, < today) -> present + isMissingCheckout
    expect(byDate.get("2026-12-07")?.status).toBe("present");
    expect(byDate.get("2026-12-07")?.isMissingCheckout).toBe(true);
    // Dec 8 (Tue, active company holiday) -> holiday + holidayName
    expect(byDate.get("2026-12-08")?.status).toBe("holiday");
    expect(byDate.get("2026-12-08")?.holidayName).toBe("Company Day");
    // Dec 9 (Wed, optional holiday only) -> absent
    expect(byDate.get("2026-12-09")?.status).toBe("absent");
    // Dec 10 (Thu, todayDate, no punch) -> not_punched
    expect(byDate.get("2026-12-10")?.status).toBe("not_punched");
    // Dec 11 (Fri, > todayDate, no recorded row) -> not_applicable
    expect(byDate.get("2026-12-11")?.status).toBe("not_applicable");
    // Dec 15 (Tue, > todayDate, recorded leave) -> paid_leave
    expect(byDate.get("2026-12-15")?.status).toBe("paid_leave");
  });

  it("does not flag missing checkout when open check-in is on todayDate", () => {
    const register = synthesizeMonthRegister({
      year: 2026,
      month: 2,
      todayDate: "2026-02-10",
      rolloutDate: "2026-02-01",
      joiningDate: null,
      workingHours: STANDARD_WORKING_HOURS,
      holidays: [],
      recordedDays: [
        makeDay({
          attendanceDate: "2026-02-10",
          checkOutAt: null,
          workedMinutes: 0,
        }),
      ],
    });

    expect(register).toHaveLength(28);
    const feb10 = register.find((d) => d.attendanceDate === "2026-02-10");
    expect(feb10?.status).toBe("present");
    expect(feb10?.isMissingCheckout).toBe(false);
  });
});

describe("escapeCsvCell and buildAttendanceCsv", () => {
  it("neutralizes spreadsheet formula prefixes and quotes special characters", () => {
    expect(escapeCsvCell("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(escapeCsvCell("+1234")).toBe("'+1234");
    expect(escapeCsvCell("-cmd")).toBe("'-cmd");
    expect(escapeCsvCell("@evil")).toBe("'@evil");
    expect(escapeCsvCell("\tcmd")).toBe("'\tcmd");
    expect(escapeCsvCell("\rcmd")).toBe('"\'\rcmd"');
    expect(escapeCsvCell('Doe, "Jr"')).toBe('"Doe, ""Jr"""');
    expect(escapeCsvCell('=HYPERLINK("http://x","y")')).toBe(
      '"\'=HYPERLINK(""http://x"",""y"")"'
    );
  });

  it("outputs exact headers, mutually exclusive buckets with half-day leave math, and orthogonal flags", () => {
    const csv = buildAttendanceCsv([
      {
        employeeCode: "EMP-01",
        fullName: '=CMD("calc")',
        designation: "Field, Engineer",
        days: [
          // 1. Full day worked (present, late, field duty, manual override) -> 1.0 Full Day
          {
            attendanceDate: "2026-12-01",
            status: "present",
            day: makeDay({
              attendanceDate: "2026-12-01",
              isLate: true,
              lateMinutes: 10,
              isFieldDuty: true,
              isManualOverride: true,
              workedMinutes: 540,
            }),
            holidayName: null,
            isMissingCheckout: false,
          },
          // 2. Half day worked (no leave, short hours flag + flagged + missing checkout) -> 1.0 Half Day
          {
            attendanceDate: "2026-12-02",
            status: "half_day",
            day: makeDay({
              attendanceDate: "2026-12-02",
              status: "half_day",
              checkOutAt: null,
              workedMinutes: 180,
              isFlagged: true,
              flags: ["short_hours"],
            }),
            holidayName: null,
            isMissingCheckout: true,
          },
          // 3. Half-day paid leave + worked other half (present) -> 0.5 Full Day + 0.5 Paid Leave = 1.0
          {
            attendanceDate: "2026-12-03",
            status: "present",
            day: makeDay({
              attendanceDate: "2026-12-03",
              status: "present",
              leavePortion: "first_half",
              leavePayType: "paid",
              workedMinutes: 270,
            }),
            holidayName: null,
            isMissingCheckout: false,
          },
          // 4. Half-day unpaid leave + worked half_day -> 0.5 Half Day + 0.5 Unpaid Leave = 1.0
          {
            attendanceDate: "2026-12-04",
            status: "half_day",
            day: makeDay({
              attendanceDate: "2026-12-04",
              status: "half_day",
              leavePortion: "second_half",
              leavePayType: "unpaid",
              workedMinutes: 210,
            }),
            holidayName: null,
            isMissingCheckout: false,
          },
          // 5. Full paid leave -> 1.0 Paid Leave
          {
            attendanceDate: "2026-12-05",
            status: "paid_leave",
            day: makeDay({
              attendanceDate: "2026-12-05",
              status: "paid_leave",
              leavePortion: "full",
              leavePayType: "paid",
              checkInAt: null,
              checkOutAt: null,
              workedMinutes: 0,
            }),
            holidayName: null,
            isMissingCheckout: false,
          },
          // 6. Week off -> 1.0 Week Off
          {
            attendanceDate: "2026-12-06",
            status: "week_off",
            day: null,
            holidayName: null,
            isMissingCheckout: false,
          },
          // 7. Holiday -> 1.0 Holiday
          {
            attendanceDate: "2026-12-07",
            status: "holiday",
            day: null,
            holidayName: "Founders Day",
            isMissingCheckout: false,
          },
          // 8. Absent -> 1.0 Absent
          {
            attendanceDate: "2026-12-08",
            status: "absent",
            day: null,
            holidayName: null,
            isMissingCheckout: false,
          },
          // 9. Not punched (ignored from totals)
          {
            attendanceDate: "2026-12-09",
            status: "not_punched",
            day: null,
            holidayName: null,
            isMissingCheckout: false,
          },
          // 10. Not applicable (ignored from totals)
          {
            attendanceDate: "2026-12-10",
            status: "not_applicable",
            day: null,
            holidayName: null,
            isMissingCheckout: false,
          },
        ],
      },
    ]);

    const lines = csv.split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe(
      "Employee Code,Name,Designation,Full Days Worked,Half Days Worked,Paid Leave Days,Unpaid Leave Days,Holidays,Week Offs,Absent,Late Days,Field Duty Days,Short Hours Days,Missing Checkouts,Flagged Punches,Manual Overrides,Total Worked Hours"
    );
    // Total worked minutes = 540 + 180 + 270 + 210 = 1200 mins = 20 hours
    expect(lines[1]).toBe(
      'EMP-01,"\'=CMD(""calc"")","Field, Engineer",1.5,1.5,1.5,0.5,1,1,1,1,1,1,1,1,1,20'
    );
  });

  it("splits half-day paid and unpaid leaves between worked half and absent based on checkInAt", () => {
    const days: SynthesizedEmployeeDay[] = [
      // Paid half-day leave with check-in (status locked to paid_leave for non-manager)
      {
        attendanceDate: "2026-12-01",
        status: "paid_leave",
        day: makeDay({
          attendanceDate: "2026-12-01",
          status: "paid_leave",
          leavePortion: "first_half",
          leavePayType: "paid",
          checkInAt: "2026-12-01T08:30:00Z",
          checkOutAt: "2026-12-01T13:00:00Z",
          workedMinutes: 270,
        }),
        holidayName: null,
        isMissingCheckout: false,
      },
      // Paid half-day leave without check-in
      {
        attendanceDate: "2026-12-02",
        status: "paid_leave",
        day: makeDay({
          attendanceDate: "2026-12-02",
          status: "paid_leave",
          leavePortion: "second_half",
          leavePayType: "paid",
          checkInAt: null,
          checkOutAt: null,
          workedMinutes: 0,
        }),
        holidayName: null,
        isMissingCheckout: false,
      },
      // Unpaid half-day leave with check-in (status locked to unpaid_leave for non-manager)
      {
        attendanceDate: "2026-12-03",
        status: "unpaid_leave",
        day: makeDay({
          attendanceDate: "2026-12-03",
          status: "unpaid_leave",
          leavePortion: "first_half",
          leavePayType: "unpaid",
          checkInAt: "2026-12-03T08:30:00Z",
          checkOutAt: "2026-12-03T12:30:00Z",
          workedMinutes: 240,
        }),
        holidayName: null,
        isMissingCheckout: false,
      },
      // Unpaid half-day leave without check-in
      {
        attendanceDate: "2026-12-04",
        status: "unpaid_leave",
        day: makeDay({
          attendanceDate: "2026-12-04",
          status: "unpaid_leave",
          leavePortion: "second_half",
          leavePayType: "unpaid",
          checkInAt: null,
          checkOutAt: null,
          workedMinutes: 0,
        }),
        holidayName: null,
        isMissingCheckout: false,
      },
    ];

    const totals = computeMonthlyAttendanceTotals(days);
    expect(totals.fullDaysWorked).toBe(0);
    expect(totals.halfDaysWorked).toBe(1);
    expect(totals.paidLeaveDays).toBe(1);
    expect(totals.unpaidLeaveDays).toBe(1);
    expect(totals.absent).toBe(1);
    expect(totals.totalWorkedHours).toBe(8.5);

    const csv = buildAttendanceCsv([
      {
        employeeCode: "EMP-02",
        fullName: "Half Day User",
        designation: "Engineer",
        days,
      },
    ]);
    const lines = csv.split("\n");
    expect(lines[1]).toBe(
      "EMP-02,Half Day User,Engineer,0,1,1,1,0,0,1,0,0,0,0,0,0,8.5"
    );

    // Individual day checks confirm paid vs unpaid with and without checkInAt
    expect(computeMonthlyAttendanceTotals([days[0]])).toMatchObject({
      halfDaysWorked: 0.5,
      paidLeaveDays: 0.5,
      absent: 0,
    });
    expect(computeMonthlyAttendanceTotals([days[1]])).toMatchObject({
      halfDaysWorked: 0,
      paidLeaveDays: 0.5,
      absent: 0.5,
    });
    expect(computeMonthlyAttendanceTotals([days[2]])).toMatchObject({
      halfDaysWorked: 0.5,
      unpaidLeaveDays: 0.5,
      absent: 0,
    });
    expect(computeMonthlyAttendanceTotals([days[3]])).toMatchObject({
      halfDaysWorked: 0,
      unpaidLeaveDays: 0.5,
      absent: 0.5,
    });
  });
});

describe("evaluateCompOffEligibility", () => {
  it("returns 0 credit on normal working days or shifts shorter than half-day threshold", () => {
    expect(
      evaluateCompOffEligibility({
        isHolidayOrWeekOff: false,
        workedMinutes: 480,
        halfDayThresholdMinutes: 240,
        fullDayThresholdMinutes: 420,
      })
    ).toEqual({ eligible: false, creditDays: 0, reasonLabel: "" });

    expect(
      evaluateCompOffEligibility({
        isHolidayOrWeekOff: true,
        workedMinutes: 180,
        halfDayThresholdMinutes: 240,
        fullDayThresholdMinutes: 420,
      })
    ).toEqual({ eligible: false, creditDays: 0, reasonLabel: "" });
  });

  it("awards 0.5 for half-day and 1.0 for full-day holiday/week-off work", () => {
    expect(
      evaluateCompOffEligibility({
        isHolidayOrWeekOff: true,
        workedMinutes: 240,
        halfDayThresholdMinutes: 240,
        fullDayThresholdMinutes: 420,
      })
    ).toEqual({
      eligible: true,
      creditDays: 0.5,
      reasonLabel: "half shift on holiday/week-off",
    });

    expect(
      evaluateCompOffEligibility({
        isHolidayOrWeekOff: true,
        workedMinutes: 420,
        halfDayThresholdMinutes: 240,
        fullDayThresholdMinutes: 420,
      })
    ).toEqual({
      eligible: true,
      creditDays: 1,
      reasonLabel: "full shift on holiday/week-off",
    });
  });
});

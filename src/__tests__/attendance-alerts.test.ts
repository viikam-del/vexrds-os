import { describe, expect, it } from "vitest";
import { permissionKey, type PermissionKey } from "@/core/auth/permissions";
import {
  evaluateAttendanceAlerts,
  type AlertEmployeeInput,
} from "@/modules/attendance/alerts";
import { runAttendanceAlertsWithClient } from "@/modules/attendance/alerts-runner";
import type { WorkingHoursMap } from "@/modules/attendance/calculations";

const DEFAULT_HOURS: WorkingHoursMap = {
  monday: { enabled: true, start: "09:30", end: "18:30" },
  tuesday: { enabled: true, start: "09:30", end: "18:30" },
  wednesday: { enabled: true, start: "09:30", end: "18:30" },
  thursday: { enabled: true, start: "09:30", end: "18:30" },
  friday: { enabled: true, start: "09:30", end: "18:30" },
  saturday: { enabled: true, start: "09:30", end: "18:30" },
  sunday: { enabled: false, start: null, end: null },
};

function makePerms(...keys: Array<[string, string]>): Set<PermissionKey> {
  return new Set(keys.map(([m, a]) => permissionKey(m, a)));
}

const ADMIN_EMP: AlertEmployeeInput = {
  id: "emp-admin",
  fullName: "Asha Admin",
  employeeCode: "EMP-001",
  reportingManagerId: null,
  workingHoursOverride: null,
  permissions: makePerms(
    ["attendance", "view_own"],
    ["attendance", "punch"],
    ["attendance", "view_all"],
    ["attendance", "manage"],
    ["attendance", "approve"]
  ),
};

const HEAD_ENG: AlertEmployeeInput = {
  id: "emp-head",
  fullName: "Harish Head",
  employeeCode: "EMP-002",
  reportingManagerId: "emp-admin",
  workingHoursOverride: null,
  permissions: makePerms(
    ["attendance", "view_own"],
    ["attendance", "punch"],
    ["attendance", "view_team"],
    ["attendance", "approve"]
  ),
};

const FIELD_ENG: AlertEmployeeInput = {
  id: "emp-field",
  fullName: "Farhan Field",
  employeeCode: "EMP-003",
  reportingManagerId: "emp-head",
  workingHoursOverride: null,
  permissions: makePerms(["attendance", "view_own"], ["attendance", "punch"]),
};

const SALES_REP: AlertEmployeeInput = {
  id: "emp-sales",
  fullName: "Sana Sales",
  employeeCode: "EMP-004",
  reportingManagerId: "emp-admin",
  workingHoursOverride: null,
  permissions: makePerms(["attendance", "view_own"], ["attendance", "punch"]),
};

const ALL_EMPLOYEES = [ADMIN_EMP, HEAD_ENG, FIELD_ENG, SALES_REP];

describe("evaluateAttendanceAlerts", () => {
  it("reminds employee + scoped managers on prior-day missed check-out and ignores pre-rollout or overridden days", () => {
    const alerts = evaluateAttendanceAlerts({
      nowIso: "2027-01-05T03:00:00Z", // 08:30 IST on 2027-01-05
      timezone: "Asia/Kolkata",
      rolloutDate: "2027-01-03",
      companyWorkingHours: DEFAULT_HOURS,
      employees: ALL_EMPLOYEES,
      attendanceDays: [
        {
          // Pre-rollout -> ignored
          id: "day-old",
          employeeId: "emp-field",
          attendanceDate: "2027-01-02",
          status: "present",
          checkInAt: "2027-01-02T04:00:00Z",
          checkOutAt: null,
          isFlagged: false,
          flags: [],
          isManualOverride: false,
        },
        {
          // Overridden -> ignored
          id: "day-override",
          employeeId: "emp-field",
          attendanceDate: "2027-01-03",
          status: "present",
          checkInAt: "2027-01-03T04:00:00Z",
          checkOutAt: null,
          isFlagged: false,
          flags: [],
          isManualOverride: true,
        },
        {
          // Prior unclosed punch after rollout -> notifies emp-field, emp-head (direct mgr), emp-admin (view_all)
          id: "day-open",
          employeeId: "emp-field",
          attendanceDate: "2027-01-04",
          status: "present",
          checkInAt: "2027-01-04T04:00:00Z",
          checkOutAt: null,
          isFlagged: false,
          flags: [],
          isManualOverride: false,
        },
      ],
      pendingLeaves: [],
      pendingRegularizations: [],
    });

    const empAlert = alerts.find(
      (a) =>
        a.recipientEmployeeId === "emp-field" &&
        a.type === "attendance_missing_checkout"
    );
    expect(empAlert).toBeDefined();
    expect(empAlert?.entityId).toBe("day-open");
    expect(empAlert?.actionUrl).toBe("/attendance");

    const reviewRecipients = alerts
      .filter((a) => a.type === "attendance_flagged_review")
      .map((a) => a.recipientEmployeeId)
      .sort();
    expect(reviewRecipients).toEqual(["emp-admin", "emp-head"]);
    expect(alerts.some((a) => a.entityId === "day-old")).toBe(false);
    expect(alerts.some((a) => a.entityId === "day-override")).toBe(false);
  });

  it("triggers same-day check-out reminder only 30+ minutes after employee effective shift end", () => {
    // 2027-01-05 18:55 IST = 13:25 UTC -> only 25m past 18:30 -> NOT due yet
    const earlyAlerts = evaluateAttendanceAlerts({
      nowIso: "2027-01-05T13:25:00Z",
      timezone: "Asia/Kolkata",
      rolloutDate: "2027-01-01",
      companyWorkingHours: DEFAULT_HOURS,
      employees: [FIELD_ENG],
      attendanceDays: [
        {
          id: "day-today",
          employeeId: "emp-field",
          attendanceDate: "2027-01-05",
          status: "present",
          checkInAt: "2027-01-05T04:00:00Z",
          checkOutAt: null,
          isFlagged: false,
          flags: [],
          isManualOverride: false,
        },
      ],
      pendingLeaves: [],
      pendingRegularizations: [],
    });
    expect(earlyAlerts).toHaveLength(0);

    // 2027-01-05 19:05 IST = 13:35 UTC -> 35m past 18:30 -> reminder fires
    const dueAlerts = evaluateAttendanceAlerts({
      nowIso: "2027-01-05T13:35:00Z",
      timezone: "Asia/Kolkata",
      rolloutDate: "2027-01-01",
      companyWorkingHours: DEFAULT_HOURS,
      employees: [FIELD_ENG, ADMIN_EMP],
      attendanceDays: [
        {
          id: "day-today",
          employeeId: "emp-field",
          attendanceDate: "2027-01-05",
          status: "present",
          checkInAt: "2027-01-05T04:00:00Z",
          checkOutAt: null,
          isFlagged: false,
          flags: [],
          isManualOverride: false,
        },
      ],
      pendingLeaves: [],
      pendingRegularizations: [],
    });
    expect(dueAlerts).toHaveLength(1);
    expect(dueAlerts[0]?.recipientEmployeeId).toBe("emp-field");
    expect(dueAlerts[0]?.type).toBe("attendance_missing_checkout");
    expect(dueAlerts[0]?.title).toContain("2027-01-05");
  });

  it("alerts scoped managers on actionable punch flags while ignoring missing_home_coords alone", () => {
    const alerts = evaluateAttendanceAlerts({
      nowIso: "2027-01-05T03:00:00Z",
      timezone: "Asia/Kolkata",
      rolloutDate: "2027-01-01",
      companyWorkingHours: DEFAULT_HOURS,
      employees: ALL_EMPLOYEES,
      attendanceDays: [
        {
          // Only missing_home_coords -> benign rollout flag, no admin alert spam
          id: "day-no-home",
          employeeId: "emp-sales",
          attendanceDate: "2027-01-04",
          status: "present",
          checkInAt: "2027-01-04T04:00:00Z",
          checkOutAt: "2027-01-04T13:00:00Z",
          isFlagged: true,
          flags: ["missing_home_coords"],
          isManualOverride: false,
        },
        {
          // Checkout near home for sales rep -> notifies emp-admin ONLY (NOT emp-head)
          id: "day-sales-home",
          employeeId: "emp-sales",
          attendanceDate: "2027-01-04",
          status: "present",
          checkInAt: "2027-01-04T04:00:00Z",
          checkOutAt: "2027-01-04T13:00:00Z",
          isFlagged: true,
          flags: ["checkout_inside_home_radius"],
          isManualOverride: false,
        },
      ],
      pendingLeaves: [],
      pendingRegularizations: [],
    });

    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.entityId).toBe("day-sales-home");
    expect(alerts[0]?.recipientEmployeeId).toBe("emp-admin");
    expect(alerts[0]?.type).toBe("attendance_flagged_review");
    expect(alerts[0]?.body).toContain("checked out near home");
  });

  it("enforces SLA and scoped approver routing for pending leave & regularization requests without self-alerts", () => {
    const alerts = evaluateAttendanceAlerts({
      nowIso: "2027-01-05T03:00:00Z", // 2027-01-05 08:30 IST
      timezone: "Asia/Kolkata",
      rolloutDate: "2027-01-01",
      companyWorkingHours: DEFAULT_HOURS,
      employees: ALL_EMPLOYEES,
      attendanceDays: [],
      pendingLeaves: [
        {
          // Over 24h old for field eng -> alerts direct mgr (emp-head) + company approver (emp-admin)
          id: "leave-field-sla",
          employeeId: "emp-field",
          leaveType: "casual",
          startDate: "2027-01-12",
          endDate: "2027-01-12",
          daysCount: 1,
          createdAt: "2027-01-04T01:00:00Z",
        },
        {
          // Fresh (<24h), starts tomorrow (urgent) for head eng -> alerts emp-admin ONLY (excludes self!)
          id: "leave-head-urgent",
          employeeId: "emp-head",
          leaveType: "sick",
          startDate: "2027-01-06",
          endDate: "2027-01-06",
          daysCount: 1,
          createdAt: "2027-01-05T02:00:00Z",
        },
        {
          // Fresh (<24h) and >2 days out -> no alert yet
          id: "leave-sales-fresh",
          employeeId: "emp-sales",
          leaveType: "earned",
          startDate: "2027-01-20",
          endDate: "2027-01-21",
          daysCount: 2,
          createdAt: "2027-01-05T01:00:00Z",
        },
      ],
      pendingRegularizations: [
        {
          // Over 24h old for sales rep -> alerts emp-admin ONLY (emp-head is not sales rep's manager)
          id: "reg-sales-sla",
          requestedBy: "emp-sales",
          attendanceDate: "2027-01-03",
          requestedStatus: "present",
          reason: "Forgot phone at office",
          createdAt: "2027-01-03T10:00:00Z",
        },
      ],
    });

    const fieldLeaveRecipients = alerts
      .filter((a) => a.entityId === "leave-field-sla")
      .map((a) => a.recipientEmployeeId)
      .sort();
    expect(fieldLeaveRecipients).toEqual(["emp-admin", "emp-head"]);

    const headLeaveRecipients = alerts
      .filter((a) => a.entityId === "leave-head-urgent")
      .map((a) => a.recipientEmployeeId);
    expect(headLeaveRecipients).toEqual(["emp-admin"]);

    expect(alerts.some((a) => a.entityId === "leave-sales-fresh")).toBe(false);

    const regRecipients = alerts
      .filter((a) => a.entityId === "reg-sales-sla")
      .map((a) => a.recipientEmployeeId);
    expect(regRecipients).toEqual(["emp-admin"]);
    expect(
      alerts.find((a) => a.entityId === "reg-sales-sla")?.type
    ).toBe("attendance_regularization_sla");
  });
});

describe("runAttendanceAlertsWithClient deduplication", () => {
  it("skips alerts already sent within 24h for the same (recipient, type, entity) and inserts unseen ones", async () => {
    const insertedPayloads: Array<Record<string, unknown>> = [];

    function makeQuery(table: string) {
      const state: { maybeSingleData?: unknown; listData?: unknown[] } = {};
      if (table === "companies") {
        state.maybeSingleData = {
          id: "comp-1",
          timezone: "Asia/Kolkata",
          working_hours: DEFAULT_HOURS,
        };
      } else if (table === "attendance_policies") {
        state.maybeSingleData = { rollout_date: "2027-01-01" };
      } else if (table === "employees") {
        state.listData = [
          {
            id: "emp-admin",
            full_name: "Asha Admin",
            employee_code: "EMP-001",
            reporting_manager_id: null,
            working_hours_override: null,
            status: "active",
            deleted_at: null,
            employee_roles: [
              {
                role: {
                  role_permissions: [
                    { permission: { module: "attendance", action: "view_all" } },
                    { permission: { module: "attendance", action: "manage" } },
                  ],
                },
              },
            ],
            employee_permission_overrides: [],
          },
          {
            id: "emp-field",
            full_name: "Farhan Field",
            employee_code: "EMP-003",
            reporting_manager_id: null,
            working_hours_override: null,
            status: "active",
            deleted_at: null,
            employee_roles: [
              {
                role: {
                  role_permissions: [
                    { permission: { module: "attendance", action: "view_own" } },
                    { permission: { module: "attendance", action: "punch" } },
                  ],
                },
              },
            ],
            employee_permission_overrides: [],
          },
        ];
      } else if (table === "attendance_days") {
        state.listData = [
          {
            id: "day-open-1",
            employee_id: "emp-field",
            attendance_date: "2027-01-04",
            status: "present",
            check_in_at: "2027-01-04T04:00:00Z",
            check_out_at: null,
            is_flagged: false,
            flags: [],
            is_manual_override: false,
          },
        ];
      } else if (table === "notifications") {
        // emp-field reminder was already sent; emp-admin review alert has NOT been sent yet
        state.listData = [
          {
            recipient_employee_id: "emp-field",
            type: "attendance_missing_checkout",
            entity_id: "day-open-1",
          },
        ];
      } else {
        state.listData = [];
      }

      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: () => chain,
        is: () => chain,
        gte: () => chain,
        lte: () => chain,
        like: () => chain,
        maybeSingle: async () => ({ data: state.maybeSingleData ?? null, error: null }),
        insert: async (rows: Array<Record<string, unknown>>) => {
          insertedPayloads.push(...rows);
          return { error: null };
        },
        then: (resolve: (val: { data: unknown[]; error: null }) => void) =>
          Promise.resolve({ data: state.listData ?? [], error: null }).then(resolve),
      };
      return chain;
    }

    const fakeDb = {
      from: (table: string) => makeQuery(table),
    };

    const result = await runAttendanceAlertsWithClient(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      fakeDb as any,
      "comp-1",
      new Date("2027-01-05T03:00:00Z")
    );

    expect(result.evaluatedCandidates).toBe(2);
    expect(result.notificationsCreated).toBe(1);
    expect(insertedPayloads).toHaveLength(1);
    expect(insertedPayloads[0]?.recipient_employee_id).toBe("emp-admin");
    expect(insertedPayloads[0]?.type).toBe("attendance_flagged_review");
  });
});

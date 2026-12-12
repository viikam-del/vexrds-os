import { describe, expect, it } from "vitest";
import {
  detectScheduleOverlaps,
  intervalsOverlap,
  type ExistingEventSlot,
  type ExistingUnavailabilitySlot,
} from "@/modules/calendar/conflict-check";

const NAMES = new Map([
  ["emp-sales", "Priya Sales"],
  ["emp-eng", "Rahul Engineer"],
]);

const EXISTING_EVENTS: ExistingEventSlot[] = [
  {
    id: "ev-1",
    title: "DTF Installation at Surat",
    category_code: "installation",
    start_at: "2026-12-14T10:00:00.000Z",
    end_at: "2026-12-14T12:00:00.000Z",
    status: "scheduled",
    primary_employee_id: "emp-eng",
    participants: [
      { employee_id: "emp-eng", invite_status: "accepted" },
      { employee_id: "emp-sales", invite_status: "declined" },
    ],
  },
  {
    id: "ev-cancelled",
    title: "Cancelled Call",
    category_code: "sales_meeting",
    start_at: "2026-12-14T14:00:00.000Z",
    end_at: "2026-12-14T15:00:00.000Z",
    status: "cancelled",
    primary_employee_id: "emp-sales",
    participants: [],
  },
];

const UNAVAILABILITIES: ExistingUnavailabilitySlot[] = [
  {
    id: "lv-1",
    employee_id: "emp-sales",
    type: "leave",
    start_at: "2026-12-15T04:00:00.000Z",
    end_at: "2026-12-15T13:00:00.000Z",
    reason: "Outstation conference",
  },
];

describe("calendar conflict detection", () => {
  it("allows adjacent non-overlapping intervals", () => {
    expect(
      intervalsOverlap(
        Date.parse("2026-12-14T10:00:00Z"),
        Date.parse("2026-12-14T11:00:00Z"),
        Date.parse("2026-12-14T11:00:00Z"),
        Date.parse("2026-12-14T12:00:00Z")
      )
    ).toBe(false);
  });

  it("flags overlapping event for primary or accepted participants, ignoring declined & cancelled", () => {
    const conflicts = detectScheduleOverlaps({
      startAt: "2026-12-14T11:00:00.000Z",
      endAt: "2026-12-14T13:00:00.000Z",
      employeeIds: ["emp-eng", "emp-sales"],
      employeeNames: NAMES,
      existingEvents: EXISTING_EVENTS,
      unavailabilities: UNAVAILABILITIES,
    });

    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].employeeId).toBe("emp-eng");
    expect(conflicts[0].kind).toBe("event");
  });

  it("excludes self when editing an existing event", () => {
    const conflicts = detectScheduleOverlaps({
      startAt: "2026-12-14T10:30:00.000Z",
      endAt: "2026-12-14T11:30:00.000Z",
      employeeIds: ["emp-eng"],
      employeeNames: NAMES,
      existingEvents: EXISTING_EVENTS,
      unavailabilities: UNAVAILABILITIES,
      excludeEventId: "ev-1",
    });

    expect(conflicts).toHaveLength(0);
  });

  it("flags employee unavailability / leave blocks", () => {
    const conflicts = detectScheduleOverlaps({
      startAt: "2026-12-15T06:00:00.000Z",
      endAt: "2026-12-15T07:00:00.000Z",
      employeeIds: ["emp-sales"],
      employeeNames: NAMES,
      existingEvents: EXISTING_EVENTS,
      unavailabilities: UNAVAILABILITIES,
    });

    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].kind).toBe("unavailability");
    expect(conflicts[0].title).toBe("Outstation conference");
  });
});

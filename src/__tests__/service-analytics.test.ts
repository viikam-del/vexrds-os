import { describe, expect, it } from "vitest";
import { computeServiceMetrics } from "@/modules/service/analytics";
import {
  computeStraightLineKm,
  rankEngineerCandidates,
} from "@/modules/service/dispatch";

describe("Service & Engineering analytics and dispatch ranking", () => {
  it("computes SLA timings, revisit rate, workload, and machine issue frequency", () => {
    const now = new Date("2026-12-12T15:00:00.000Z");

    const metrics = computeServiceMetrics({
      now,
      tickets: [
        {
          id: "t1",
          status_code: "resolved",
          priority: "high",
          service_category_code: "breakdown",
          primary_engineer_id: "eng1",
          machine_id: null,
          machine_serial_snapshot: "DTF-SN-101",
          reported_at: "2026-12-12T08:00:00.000Z",
          assigned_at: "2026-12-12T08:30:00.000Z",
          first_response_at: "2026-12-12T09:30:00.000Z",
          resolved_at: "2026-12-12T12:00:00.000Z",
          scheduled_at: "2026-12-12T09:30:00.000Z",
        },
        {
          id: "t2",
          status_code: "pending_assignment",
          priority: "urgent",
          service_category_code: "repair",
          primary_engineer_id: null,
          machine_id: null,
          machine_serial_snapshot: "DTF-SN-101",
          reported_at: "2026-12-10T06:00:00.000Z",
          assigned_at: null,
          first_response_at: null,
          resolved_at: null,
          scheduled_at: null,
        },
        {
          id: "t3",
          status_code: "waiting_parts",
          priority: "medium",
          service_category_code: "maintenance",
          primary_engineer_id: "eng2",
          machine_id: null,
          machine_serial_snapshot: "UV-SN-505",
          reported_at: "2026-12-12T10:00:00.000Z",
          assigned_at: "2026-12-12T10:20:00.000Z",
          first_response_at: "2026-12-12T11:20:00.000Z",
          resolved_at: null,
          scheduled_at: "2026-12-12T16:00:00.000Z",
        },
      ],
      visits: [
        {
          id: "v1",
          ticket_id: "t1",
          lead_engineer_id: "eng1",
          visit_status: "completed",
          scheduled_start_at: "2026-12-12T09:30:00.000Z",
          actual_arrival_at: "2026-12-12T09:30:00.000Z",
          service_start_at: "2026-12-12T09:35:00.000Z",
          service_end_at: "2026-12-12T10:35:00.000Z",
        },
        {
          id: "v2",
          ticket_id: "t1",
          lead_engineer_id: "eng1",
          visit_status: "completed",
          scheduled_start_at: "2026-12-12T11:00:00.000Z",
          actual_arrival_at: "2026-12-12T11:00:00.000Z",
          service_start_at: "2026-12-12T11:00:00.000Z",
          service_end_at: "2026-12-12T12:00:00.000Z",
        },
        {
          id: "v3",
          ticket_id: "t3",
          lead_engineer_id: "eng2",
          visit_status: "scheduled",
          scheduled_start_at: "2026-12-12T16:00:00.000Z",
          actual_arrival_at: null,
          service_start_at: null,
          service_end_at: null,
        },
      ],
    });

    expect(metrics.openTickets).toBe(2);
    expect(metrics.pendingAssignment).toBe(1);
    expect(metrics.waitingForParts).toBe(1);
    expect(metrics.resolvedTickets).toBe(1);
    expect(metrics.overdueTickets).toBe(1);
    expect(metrics.todaysCalls).toBe(3);
    expect(metrics.revisitTicketsCount).toBe(1);
    expect(metrics.revisitRatePct).toBe(50);
    expect(metrics.avgAssignmentMinutes).toBe(25);
    expect(metrics.avgResponseMinutes).toBe(85);
    expect(metrics.avgServiceDurationMinutes).toBe(60);
    expect(metrics.avgResolutionHours).toBe(4);
    expect(metrics.machineIssueFrequency[0]).toEqual({
      machineKey: "DTF-SN-101",
      ticketCount: 2,
      openCount: 1,
    });
  });

  it("ranks engineers by capability match, workload, and calendar conflict availability", () => {
    const conflicts = new Map();
    conflicts.set("eng-busy", [
      {
        eventId: "e1",
        title: "Existing Site Visit",
        startAt: "2026-12-13T10:00:00Z",
        endAt: "2026-12-13T12:00:00Z",
        employeeId: "eng-busy",
        employeeName: "Busy Engineer",
        kind: "event",
      },
    ]);

    const ranked = rankEngineerCandidates({
      serviceCategoryCode: "installation",
      machineText: "VEX-DTF-Pro",
      conflictsByEmployee: conflicts,
      candidates: [
        {
          id: "eng-busy",
          fullName: "Busy Engineer",
          designation: "Senior Engineer",
          isFieldEligible: true,
          capabilityCodes: ["installation_commissioning", "dtf_specialist"],
          openTicketsCount: 2,
        },
        {
          id: "eng-free",
          fullName: "Free DTF Engineer",
          designation: "Field Engineer",
          isFieldEligible: true,
          capabilityCodes: ["installation_commissioning", "dtf_specialist"],
          openTicketsCount: 1,
        },
      ],
    });

    expect(ranked[0].employeeId).toBe("eng-free");
    expect(ranked[0].available).toBe(true);
    expect(ranked[1].employeeId).toBe("eng-busy");
    expect(ranked[1].available).toBe(false);
  });

  it("factors live attendance state and straight-line distance to pinned site into dispatch ranking", () => {
    const ranked = rankEngineerCandidates({
      serviceCategoryCode: "breakdown",
      machineText: "VEX-UV",
      conflictsByEmployee: new Map(),
      targetSite: { lat: 19.076, lng: 72.8777 },
      candidates: [
        {
          id: "eng-leave",
          fullName: "Leave Engineer",
          designation: "Senior Engineer",
          isFieldEligible: true,
          capabilityCodes: ["uv_specialist"],
          openTicketsCount: 0,
          attendanceStatus: "on_leave",
          isFieldDuty: false,
          latestCheckpoint: null,
        },
        {
          id: "eng-far",
          fullName: "Far Engineer",
          designation: "Field Engineer",
          isFieldEligible: true,
          capabilityCodes: ["uv_specialist"],
          openTicketsCount: 0,
          attendanceStatus: "checked_in",
          isFieldDuty: true,
          latestCheckpoint: {
            checkpointType: "stop_arrive",
            capturedAt: "2027-01-01T05:00:00Z",
            lat: 19.35, // ~30+ km north
            lng: 72.88,
            locationLabel: "Vasai Plant",
          },
        },
        {
          id: "eng-near",
          fullName: "Nearby Field Engineer",
          designation: "Field Engineer",
          isFieldEligible: true,
          capabilityCodes: ["uv_specialist"],
          openTicketsCount: 0,
          attendanceStatus: "checked_in",
          isFieldDuty: true,
          latestCheckpoint: {
            checkpointType: "stop_arrive",
            capturedAt: "2027-01-01T06:00:00Z",
            lat: 19.085, // ~1 km away
            lng: 72.885,
            locationLabel: "Andheri Client",
          },
        },
      ],
    });

    expect(ranked[0]?.employeeId).toBe("eng-near");
    expect(ranked[0]?.distanceToSiteKm).toBe(
      computeStraightLineKm(
        { lat: 19.085, lng: 72.885 },
        { lat: 19.076, lng: 72.8777 }
      )
    );
    expect(ranked[0]?.distanceToSiteKm).toBeLessThan(2);
    expect(ranked[0]?.latestCheckpointLabel).toBe("Andheri Client");
    expect(ranked[1]?.employeeId).toBe("eng-far");
    expect(ranked[2]?.employeeId).toBe("eng-leave");
    expect(ranked[2]?.attendanceStatus).toBe("on_leave");
  });
});

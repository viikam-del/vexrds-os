import { describe, expect, it } from "vitest";
import {
  computeExecutiveReport,
  resolveDatePreset,
} from "@/modules/analytics/executive";

describe("Management Intelligence executive analytics engine", () => {
  const now = new Date("2026-12-12T10:00:00.000Z");

  it("filters by date window and computes cross-module KPIs, workload, availability, and recurring customer issues", () => {
    const window = resolveDatePreset("30d", undefined, undefined, now);

    const report = computeExecutiveReport({
      window,
      now,
      employees: [
        {
          id: "e1",
          employee_code: "EMP-01",
          full_name: "Asha Sales",
          designation: "Sales Executive",
          is_field_eligible: false,
        },
        {
          id: "e2",
          employee_code: "EMP-02",
          full_name: "Vikram Engineer",
          designation: "Senior Engineer",
          is_field_eligible: true,
        },
      ],
      customers: [
        {
          id: "c1",
          customer_code: "CUST-0001",
          business_name: "ColorMax Prints",
          status: "active",
          created_at: "2026-12-01T08:00:00.000Z",
        },
        {
          id: "c2",
          customer_code: "CUST-0002",
          business_name: "Old Sign Co",
          status: "active",
          created_at: "2026-08-01T08:00:00.000Z",
        },
      ],
      leads: [
        {
          id: "l1",
          status_code: "new",
          source_code: "website",
          assigned_to: "e1",
          created_at: "2026-12-05T10:00:00.000Z",
        },
        {
          id: "l-old",
          status_code: "lost",
          source_code: "manual",
          assigned_to: "e1",
          created_at: "2026-07-05T10:00:00.000Z",
        },
      ],
      opportunities: [
        {
          id: "o1",
          title: "UV Hybrid Deal",
          customer_id: "c1",
          stage_code: "won",
          estimated_value: 850000,
          owner_id: "e1",
          created_at: "2026-12-02T10:00:00.000Z",
        },
      ],
      followUps: [
        {
          id: "f1",
          status: "pending",
          due_at: "2026-12-10T10:00:00.000Z",
          assigned_to: "e1",
        },
      ],
      interactions: [],
      tickets: [
        {
          id: "t1",
          ticket_number: "TKT-2026-0001",
          customer_id: "c1",
          status_code: "pending_assignment",
          priority: "urgent",
          service_category_code: "breakdown",
          primary_engineer_id: null,
          machine_id: null,
          machine_serial_snapshot: "DTF-SN-1",
          reported_at: "2026-12-11T08:00:00.000Z",
          assigned_at: null,
          first_response_at: null,
          resolved_at: null,
          scheduled_at: null,
        },
        {
          id: "t2",
          ticket_number: "TKT-2026-0002",
          customer_id: "c1",
          status_code: "resolved",
          priority: "medium",
          service_category_code: "maintenance",
          primary_engineer_id: "e2",
          machine_id: null,
          machine_serial_snapshot: "DTF-SN-1",
          reported_at: "2026-12-05T08:00:00.000Z",
          assigned_at: "2026-12-05T08:30:00.000Z",
          first_response_at: "2026-12-05T09:00:00.000Z",
          resolved_at: "2026-12-05T11:00:00.000Z",
          scheduled_at: "2026-12-05T09:00:00.000Z",
        },
      ],
      visits: [],
      events: [
        {
          id: "ev1",
          title: "Site Call",
          category_code: "service_call",
          module_source: "service",
          status: "scheduled",
          start_at: "2026-12-12T12:00:00.000Z",
          end_at: "2026-12-12T14:00:00.000Z",
          primary_employee_id: "e2",
          conflict_override_reason: "Customer urgent priority",
          participant_statuses: [{ employee_id: "e2", response_status: "pending" }],
        },
      ],
      unavailability: [
        {
          employee_id: "e1",
          start_at: "2026-12-12T00:00:00.000Z",
          end_at: "2026-12-12T23:59:00.000Z",
          reason_type: "leave",
        },
      ],
      tasks: [
        {
          id: "tsk1",
          status: "todo",
          priority: "high",
          owner_id: "e2",
          due_at: "2026-12-10T10:00:00.000Z",
        },
      ],
      machines: [
        {
          id: "m1",
          machine_code: "MCH-2026-0001",
          model_name: "TX-600",
          customer_id: "c1",
          warranty_end_date: "2026-12-25",
          operational_status: "active",
        },
      ],
    });

    // Window excluded the old July lead
    expect(report.crm.totalLeads).toBe(1);
    expect(report.crm.wonValue).toBe(850000);
    expect(report.crm.overdueFollowUps).toBe(1);

    // Alerts & Service
    expect(report.alerts.unassignedUrgentTickets).toBe(1);
    expect(report.alerts.warrantiesExpiring30d).toBe(1);
    expect(report.alerts.overdueTasks).toBe(1);
    expect(report.calendarAnalytics.conflictOverridesCount).toBe(1);
    expect(report.calendarAnalytics.pendingConfirmations).toBe(1);

    // Availability today: e1 on leave, e2 booked
    const e1Avail = report.calendarAnalytics.employeeAvailabilityToday.find(
      (a) => a.employeeId === "e1"
    );
    const e2Avail = report.calendarAnalytics.employeeAvailabilityToday.find(
      (a) => a.employeeId === "e2"
    );
    expect(e1Avail?.availabilityLabel).toBe("Unavailable / Leave");
    expect(e2Avail?.availabilityLabel).toBe("Booked");

    // Recurring issues customer
    expect(report.customerAnalytics.newCustomersInRange).toBe(1);
    expect(report.customerAnalytics.recurringIssueCustomers).toEqual([
      {
        customerId: "c1",
        businessName: "ColorMax Prints",
        customerCode: "CUST-0001",
        ticketCount: 2,
        openTicketCount: 1,
      },
    ]);
  });
});

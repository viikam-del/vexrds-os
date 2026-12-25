import { describe, expect, it } from "vitest";
import {
  buildCalendarOverlayItems,
  matchesOverlayFilters,
} from "@/modules/calendar/overlay";
import type { FollowUpView } from "@/modules/crm/service";
import type { TaskView } from "@/modules/tasks/service";

const sampleTask = {
  id: "task-1",
  company_id: "comp-1",
  title: "Prepare DTF Ink Quote",
  description: "Finalize pricing",
  owner_id: "emp-1",
  entity_type: "customer",
  entity_id: "cust-1",
  customer_id: "cust-1",
  due_at: "2026-12-26T10:00:00.000Z",
  completed_at: null,
  priority: "high",
  status: "todo",
  is_recurring: false,
  recurrence_rule: null,
  created_by: "emp-1",
  updated_by: "emp-1",
  created_at: "2026-12-25T08:00:00.000Z",
  updated_at: "2026-12-25T08:00:00.000Z",
  deleted_at: null,
  owner: { id: "emp-1", full_name: "Asha", designation: "Sales" },
  customer: {
    id: "cust-1",
    business_name: "PrintCraft Studio",
    customer_code: "CUST-001",
  },
  supporters: [{ employee: { id: "emp-2", full_name: "Rohan" } }],
} as TaskView;

const unscheduledTask = {
  ...sampleTask,
  id: "task-no-due",
  due_at: null,
} as TaskView;

const sampleFollowUp = {
  id: "fu-1",
  company_id: "comp-1",
  customer_id: "cust-1",
  lead_id: null,
  opportunity_id: "opp-1",
  title: "Call PrintCraft on PO approval",
  description: "Confirm installation date",
  assigned_to: "emp-2",
  due_at: "2026-12-25T11:30:00.000Z",
  reminder_at: null,
  priority: "urgent",
  status: "pending",
  completed_at: null,
  created_by: "emp-2",
  updated_by: "emp-2",
  created_at: "2026-12-25T07:00:00.000Z",
  updated_at: "2026-12-25T07:00:00.000Z",
  deleted_at: null,
  assignee: { id: "emp-2", full_name: "Rohan" },
  customer: {
    id: "cust-1",
    business_name: "PrintCraft Studio",
    customer_code: "CUST-001",
  },
  lead: null,
  opportunity: {
    id: "opp-1",
    title: "UV Hybrid Printer Deal",
    opportunity_code: "OPP-2026-0001",
  },
  supporters: [],
} as FollowUpView;

describe("calendar overlay helper", () => {
  it("normalizes scheduled tasks and follow-ups sorted chronologically", () => {
    const items = buildCalendarOverlayItems(
      [sampleTask, unscheduledTask],
      [sampleFollowUp]
    );

    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      kind: "follow_up",
      id: "fu-1",
      href: "/crm/pipeline?opp=opp-1",
    });
    expect(items[1]).toMatchObject({
      kind: "task",
      id: "task-1",
      supporterIds: ["emp-2"],
      href: "/tasks?task=task-1",
    });
  });

  it("filters by scope, source toggles, category, and status", () => {
    const items = buildCalendarOverlayItems([sampleTask], [sampleFollowUp]);
    const taskItem = items[1];

    expect(
      matchesOverlayFilters(taskItem, {
        categoryFilter: "all",
        statusFilter: "scheduled",
        customerFilter: "all",
        scopeMode: "employee",
        currentEmployeeId: "emp-1",
        selectedEmployeeId: "emp-2",
        showTasks: true,
        showFollowUps: true,
      })
    ).toBe(true);

    expect(
      matchesOverlayFilters(taskItem, {
        categoryFilter: "sales_meeting",
        statusFilter: "all",
        customerFilter: "all",
        scopeMode: "company",
        currentEmployeeId: "emp-1",
        selectedEmployeeId: "emp-1",
        showTasks: true,
        showFollowUps: true,
      })
    ).toBe(false);

    expect(
      matchesOverlayFilters(taskItem, {
        categoryFilter: "employee_task",
        statusFilter: "all",
        customerFilter: "all",
        scopeMode: "company",
        currentEmployeeId: "emp-1",
        selectedEmployeeId: "emp-1",
        showTasks: true,
        showFollowUps: true,
      })
    ).toBe(true);
  });
});

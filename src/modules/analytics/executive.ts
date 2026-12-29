import { computeCrmMetrics, type CrmDashboardMetrics } from "@/modules/crm/analytics";
import {
  computeServiceMetrics,
  type ServiceDashboardMetrics,
} from "@/modules/service/analytics";

export interface DateWindow {
  fromIso: string | null;
  toIso: string | null;
}

export function resolveDatePreset(
  preset: string,
  customFrom?: string,
  customTo?: string,
  now: Date = new Date()
): DateWindow {
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);

  if (preset === "all") {
    return { fromIso: null, toIso: null };
  }
  if (preset === "custom") {
    return {
      fromIso: customFrom ? `${customFrom}T00:00:00.000Z` : null,
      toIso: customTo ? `${customTo}T23:59:59.999Z` : null,
    };
  }
  if (preset === "7d") {
    const start = new Date(now);
    start.setDate(start.getDate() - 6);
    start.setHours(0, 0, 0, 0);
    return { fromIso: start.toISOString(), toIso: end.toISOString() };
  }
  if (preset === "90d") {
    const start = new Date(now);
    start.setDate(start.getDate() - 89);
    start.setHours(0, 0, 0, 0);
    return { fromIso: start.toISOString(), toIso: end.toISOString() };
  }
  if (preset === "mtd") {
    const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    return { fromIso: start.toISOString(), toIso: end.toISOString() };
  }
  if (preset === "ytd") {
    const start = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
    return { fromIso: start.toISOString(), toIso: end.toISOString() };
  }
  // default 30d
  const start = new Date(now);
  start.setDate(start.getDate() - 29);
  start.setHours(0, 0, 0, 0);
  return { fromIso: start.toISOString(), toIso: end.toISOString() };
}

export function inDateWindow(iso: string | null | undefined, window: DateWindow): boolean {
  if (!window.fromIso && !window.toIso) return true;
  if (!iso) return false;
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return false;
  if (window.fromIso && ts < new Date(window.fromIso).getTime()) return false;
  if (window.toIso && ts > new Date(window.toIso).getTime()) return false;
  return true;
}

export interface ExecEmployeeInput {
  id: string;
  employee_code: string;
  full_name: string;
  designation: string;
  is_field_eligible: boolean;
}

export interface ExecCustomerInput {
  id: string;
  customer_code: string;
  business_name: string;
  status: string;
  created_at: string;
}

export interface ExecLeadInput {
  id: string;
  status_code: string;
  source_code: string;
  assigned_to: string;
  created_at: string;
}

export interface ExecOpportunityInput {
  id: string;
  title: string;
  customer_id: string | null;
  stage_code: string;
  estimated_value: number;
  owner_id: string;
  created_at: string;
}

export interface ExecFollowUpInput {
  id: string;
  status: string;
  due_at: string;
  assigned_to: string;
}

export interface ExecInteractionInput {
  id: string;
  employee_id: string;
  occurred_at: string;
}

export interface ExecTicketInput {
  id: string;
  ticket_number: string;
  customer_id: string;
  status_code: string;
  priority: string;
  service_category_code: string;
  primary_engineer_id: string | null;
  machine_id: string | null;
  machine_serial_snapshot: string | null;
  reported_at: string;
  assigned_at: string | null;
  first_response_at: string | null;
  resolved_at: string | null;
  scheduled_at: string | null;
}

export interface ExecVisitInput {
  id: string;
  ticket_id: string;
  lead_engineer_id: string;
  visit_status: string;
  scheduled_start_at: string;
  actual_arrival_at: string | null;
  service_start_at: string | null;
  service_end_at: string | null;
}

export interface ExecEventInput {
  id: string;
  title: string;
  category_code: string;
  module_source: string;
  status: string;
  start_at: string;
  end_at: string;
  primary_employee_id: string;
  conflict_override_reason: string | null;
  participant_statuses: Array<{ employee_id: string; invite_status: string }>;
}

export interface ExecUnavailabilityInput {
  employee_id: string;
  start_at: string;
  end_at: string;
  type: string;
}

export interface ExecTaskInput {
  id: string;
  status: string;
  priority: string;
  owner_id: string;
  due_at: string | null;
}

export interface ExecMachineInput {
  id: string;
  machine_code: string;
  model_name: string;
  customer_id: string;
  warranty_end_date: string | null;
  operational_status: string;
}

export interface ExecutiveReportData {
  crm: CrmDashboardMetrics;
  service: ServiceDashboardMetrics;
  trends: Array<{
    bucketLabel: string;
    leadsCount: number;
    ticketsCount: number;
    resolvedTicketsCount: number;
  }>;
  pipelineByStage: Array<{
    stageCode: string;
    count: number;
    value: number;
  }>;
  ticketStatusBreakdown: Array<{ statusCode: string; count: number }>;
  ticketCategoryBreakdown: Array<{ categoryCode: string; count: number }>;
  calendarAnalytics: {
    todaysAppointments: number;
    upcoming7DaysMeetings: number;
    todaysServiceCalls: number;
    pendingConfirmations: number;
    conflictOverridesCount: number;
    overdueTasksCount: number;
    employeeAvailabilityToday: Array<{
      employeeId: string;
      fullName: string;
      designation: string;
      eventsToday: number;
      unavailableToday: boolean;
      availabilityLabel: "Available" | "Booked" | "Busy (3+)" | "Unavailable / Leave";
    }>;
  };
  customerAnalytics: {
    newCustomersInRange: number;
    activeCustomersCount: number;
    customersWithActiveOpps: number;
    customersWithOpenTickets: number;
    recurringIssueCustomers: Array<{
      customerId: string;
      businessName: string;
      customerCode: string;
      ticketCount: number;
      openTicketCount: number;
    }>;
  };
  employeeWorkload: Array<{
    employeeId: string;
    employeeCode: string;
    fullName: string;
    designation: string;
    isFieldEligible: boolean;
    leadsAssigned: number;
    activeOpps: number;
    wonDeals: number;
    overdueFollowUps: number;
    openServiceTickets: number;
    scheduledVisits: number;
    completedVisits: number;
    openTasks: number;
    overdueTasks: number;
    upcomingEvents7d: number;
    loadScore: number;
  }>;
  alerts: {
    unassignedUrgentTickets: number;
    overdueTickets: number;
    overdueFollowUps: number;
    overdueTasks: number;
    warrantiesExpiring30d: number;
    pendingInviteConfirmations: number;
  };
}

export function computeExecutiveReport(params: {
  window: DateWindow;
  now: Date;
  employees: ExecEmployeeInput[];
  customers: ExecCustomerInput[];
  leads: ExecLeadInput[];
  opportunities: ExecOpportunityInput[];
  followUps: ExecFollowUpInput[];
  interactions: ExecInteractionInput[];
  tickets: ExecTicketInput[];
  visits: ExecVisitInput[];
  events: ExecEventInput[];
  unavailability: ExecUnavailabilityInput[];
  tasks: ExecTaskInput[];
  machines: ExecMachineInput[];
}): ExecutiveReportData {
  const { window, now } = params;
  const nowMs = now.getTime();

  const dayStart = new Date(now);
  dayStart.setHours(0, 0, 0, 0);
  const dayStartMs = dayStart.getTime();
  const dayEnd = new Date(now);
  dayEnd.setHours(23, 59, 59, 999);
  const dayEndMs = dayEnd.getTime();
  const next7EndMs = dayEndMs + 6 * 24 * 60 * 60 * 1000;

  const filteredLeads = params.leads.filter((l) =>
    inDateWindow(l.created_at, window)
  );
  const filteredOpps = params.opportunities.filter((o) =>
    inDateWindow(o.created_at, window)
  );
  const filteredInteractions = params.interactions.filter((i) =>
    inDateWindow(i.occurred_at, window)
  );
  const filteredTickets = params.tickets.filter((t) =>
    inDateWindow(t.reported_at, window)
  );
  const filteredVisits = params.visits.filter((v) =>
    inDateWindow(v.scheduled_start_at, window)
  );

  const crm = computeCrmMetrics({
    leads: filteredLeads,
    opportunities: filteredOpps,
    followUps: params.followUps,
    interactions: filteredInteractions,
    meetings: params.events.filter((e) =>
      ["sales_meeting", "product_demo", "customer_visit"].includes(e.category_code)
    ),
    now,
  });

  const service = computeServiceMetrics({
    tickets: filteredTickets,
    visits: filteredVisits,
    now,
  });

  // Trends across last 6 weekly buckets ending today
  const trends: ExecutiveReportData["trends"] = [];
  for (let i = 5; i >= 0; i--) {
    const bucketEnd = new Date(dayEnd);
    bucketEnd.setDate(bucketEnd.getDate() - i * 7);
    const bucketStart = new Date(bucketEnd);
    bucketStart.setDate(bucketStart.getDate() - 6);
    bucketStart.setHours(0, 0, 0, 0);

    const bStartMs = bucketStart.getTime();
    const bEndMs = bucketEnd.getTime();

    const leadsCount = params.leads.filter((l) => {
      const t = new Date(l.created_at).getTime();
      return t >= bStartMs && t <= bEndMs;
    }).length;
    const ticketsCount = params.tickets.filter((t) => {
      const ts = new Date(t.reported_at).getTime();
      return ts >= bStartMs && ts <= bEndMs;
    }).length;
    const resolvedTicketsCount = params.tickets.filter((t) => {
      if (!t.resolved_at) return false;
      const ts = new Date(t.resolved_at).getTime();
      return ts >= bStartMs && ts <= bEndMs;
    }).length;

    const label = `${bucketStart.getMonth() + 1}/${bucketStart.getDate()}`;
    trends.push({
      bucketLabel: label,
      leadsCount,
      ticketsCount,
      resolvedTicketsCount,
    });
  }

  // Pipeline stage breakdown
  const stageMap = new Map<string, { count: number; value: number }>();
  for (const o of filteredOpps) {
    const entry = stageMap.get(o.stage_code) ?? { count: 0, value: 0 };
    entry.count += 1;
    entry.value += Number(o.estimated_value ?? 0);
    stageMap.set(o.stage_code, entry);
  }
  const pipelineByStage = Array.from(stageMap.entries()).map(
    ([stageCode, val]) => ({
      stageCode,
      count: val.count,
      value: val.value,
    })
  );

  // Ticket status and category breakdown
  const ticketStatusMap = new Map<string, number>();
  const ticketCategoryMap = new Map<string, number>();
  for (const t of filteredTickets) {
    ticketStatusMap.set(
      t.status_code,
      (ticketStatusMap.get(t.status_code) ?? 0) + 1
    );
    ticketCategoryMap.set(
      t.service_category_code,
      (ticketCategoryMap.get(t.service_category_code) ?? 0) + 1
    );
  }
  const ticketStatusBreakdown = Array.from(ticketStatusMap.entries())
    .map(([statusCode, count]) => ({ statusCode, count }))
    .sort((a, b) => b.count - a.count);
  const ticketCategoryBreakdown = Array.from(ticketCategoryMap.entries())
    .map(([categoryCode, count]) => ({ categoryCode, count }))
    .sort((a, b) => b.count - a.count);

  // Calendar analytics
  const activeEvents = params.events.filter((e) => e.status !== "cancelled");
  const todaysEvents = activeEvents.filter((e) => {
    const s = new Date(e.start_at).getTime();
    return s >= dayStartMs && s <= dayEndMs;
  });
  const upcoming7DaysMeetings = activeEvents.filter((e) => {
    const s = new Date(e.start_at).getTime();
    return s >= nowMs && s <= next7EndMs;
  }).length;
  const todaysServiceCalls = todaysEvents.filter((e) =>
    ["service_call", "installation", "maintenance_visit"].includes(
      e.category_code
    )
  ).length;
  const pendingConfirmations = activeEvents.reduce(
    (sum, ev) =>
      sum +
      ev.participant_statuses.filter((p) => p.invite_status === "pending")
        .length,
    0
  );
  const conflictOverridesCount = activeEvents.filter((e) =>
    Boolean(e.conflict_override_reason?.trim())
  ).length;

  const overdueTasksList = params.tasks.filter(
    (t) =>
      t.status !== "done" &&
      t.status !== "cancelled" &&
      Boolean(t.due_at) &&
      new Date(t.due_at!).getTime() < nowMs
  );

  const employeeAvailabilityToday = params.employees.map((emp) => {
    const unavailableToday = params.unavailability.some((u) => {
      if (u.employee_id !== emp.id) return false;
      const us = new Date(u.start_at).getTime();
      const ue = new Date(u.end_at).getTime();
      return us <= dayEndMs && ue >= dayStartMs;
    });
    const eventsToday = todaysEvents.filter(
      (ev) =>
        ev.primary_employee_id === emp.id ||
        ev.participant_statuses.some((p) => p.employee_id === emp.id)
    ).length;

    let availabilityLabel:
      | "Available"
      | "Booked"
      | "Busy (3+)"
      | "Unavailable / Leave" = "Available";
    if (unavailableToday) availabilityLabel = "Unavailable / Leave";
    else if (eventsToday >= 3) availabilityLabel = "Busy (3+)";
    else if (eventsToday > 0) availabilityLabel = "Booked";

    return {
      employeeId: emp.id,
      fullName: emp.full_name,
      designation: emp.designation,
      eventsToday,
      unavailableToday,
      availabilityLabel,
    };
  });

  // Customer analytics
  const newCustomersInRange = params.customers.filter((c) =>
    inDateWindow(c.created_at, window)
  ).length;
  const activeCustomersCount = params.customers.filter(
    (c) => c.status === "active"
  ).length;
  const activeOppCustomerSet = new Set(
    params.opportunities
      .filter((o) => o.customer_id && o.stage_code !== "won" && o.stage_code !== "lost")
      .map((o) => o.customer_id!)
  );
  const closedTicketStatuses = new Set(["resolved", "closed"]);
  const openTicketCustomerSet = new Set(
    params.tickets
      .filter((t) => !closedTicketStatuses.has(t.status_code))
      .map((t) => t.customer_id)
  );

  const custTicketStats = new Map<
    string,
    { total: number; open: number }
  >();
  for (const t of params.tickets) {
    const cur = custTicketStats.get(t.customer_id) ?? { total: 0, open: 0 };
    cur.total += 1;
    if (!closedTicketStatuses.has(t.status_code)) cur.open += 1;
    custTicketStats.set(t.customer_id, cur);
  }

  const recurringIssueCustomers = params.customers
    .map((c) => {
      const st = custTicketStats.get(c.id);
      if (!st || st.total < 2) return null;
      return {
        customerId: c.id,
        businessName: c.business_name,
        customerCode: c.customer_code,
        ticketCount: st.total,
        openTicketCount: st.open,
      };
    })
    .filter(
      (
        item
      ): item is {
        customerId: string;
        businessName: string;
        customerCode: string;
        ticketCount: number;
        openTicketCount: number;
      } => item !== null
    )
    .sort((a, b) => b.ticketCount - a.ticketCount);

  // Employee workload matrix
  const employeeWorkload = params.employees
    .map((emp) => {
      const leadsAssigned = params.leads.filter(
        (l) => l.assigned_to === emp.id && l.status_code !== "lost" && l.status_code !== "converted"
      ).length;
      const activeOpps = params.opportunities.filter(
        (o) => o.owner_id === emp.id && o.stage_code !== "won" && o.stage_code !== "lost"
      ).length;
      const wonDeals = filteredOpps.filter(
        (o) => o.owner_id === emp.id && o.stage_code === "won"
      ).length;
      const overdueFollowUps = params.followUps.filter(
        (f) =>
          f.assigned_to === emp.id &&
          f.status === "pending" &&
          new Date(f.due_at).getTime() < nowMs
      ).length;
      const openServiceTickets = params.tickets.filter(
        (t) =>
          t.primary_engineer_id === emp.id &&
          !closedTicketStatuses.has(t.status_code)
      ).length;
      const scheduledVisits = params.visits.filter(
        (v) =>
          v.lead_engineer_id === emp.id &&
          v.visit_status !== "completed" &&
          v.visit_status !== "cancelled"
      ).length;
      const completedVisits = params.visits.filter((v) => {
        if (v.lead_engineer_id !== emp.id || v.visit_status !== "completed") {
          return false;
        }
        return inDateWindow(v.service_end_at ?? v.scheduled_start_at, window);
      }).length;
      const openTasks = params.tasks.filter(
        (t) =>
          t.owner_id === emp.id &&
          t.status !== "done" &&
          t.status !== "cancelled"
      ).length;
      const overdueTasks = overdueTasksList.filter(
        (t) => t.owner_id === emp.id
      ).length;
      const upcomingEvents7d = activeEvents.filter((ev) => {
        const s = new Date(ev.start_at).getTime();
        if (s < nowMs || s > next7EndMs) return false;
        return (
          ev.primary_employee_id === emp.id ||
          ev.participant_statuses.some((p) => p.employee_id === emp.id)
        );
      }).length;

      const loadScore =
        activeOpps * 2 +
        openServiceTickets * 3 +
        scheduledVisits * 2 +
        openTasks +
        leadsAssigned;

      return {
        employeeId: emp.id,
        employeeCode: emp.employee_code,
        fullName: emp.full_name,
        designation: emp.designation,
        isFieldEligible: emp.is_field_eligible,
        leadsAssigned,
        activeOpps,
        wonDeals,
        overdueFollowUps,
        openServiceTickets,
        scheduledVisits,
        completedVisits,
        openTasks,
        overdueTasks,
        upcomingEvents7d,
        loadScore,
      };
    })
    .sort((a, b) => b.loadScore - a.loadScore);

  const unassignedUrgentTickets = params.tickets.filter(
    (t) =>
      !closedTicketStatuses.has(t.status_code) &&
      !t.primary_engineer_id &&
      (t.priority === "urgent" || t.priority === "high")
  ).length;

  const warrantiesExpiring30d = params.machines.filter((m) => {
    if (!m.warranty_end_date || m.operational_status === "decommissioned") {
      return false;
    }
    const end = new Date(`${m.warranty_end_date}T23:59:59Z`).getTime();
    const diffDays = (end - nowMs) / (1000 * 60 * 60 * 24);
    return diffDays >= 0 && diffDays <= 30;
  }).length;

  return {
    crm,
    service,
    trends,
    pipelineByStage,
    ticketStatusBreakdown,
    ticketCategoryBreakdown,
    calendarAnalytics: {
      todaysAppointments: todaysEvents.length,
      upcoming7DaysMeetings,
      todaysServiceCalls,
      pendingConfirmations,
      conflictOverridesCount,
      overdueTasksCount: overdueTasksList.length,
      employeeAvailabilityToday,
    },
    customerAnalytics: {
      newCustomersInRange,
      activeCustomersCount,
      customersWithActiveOpps: activeOppCustomerSet.size,
      customersWithOpenTickets: openTicketCustomerSet.size,
      recurringIssueCustomers,
    },
    employeeWorkload,
    alerts: {
      unassignedUrgentTickets,
      overdueTickets: service.overdueTickets,
      overdueFollowUps: crm.overdueFollowUps,
      overdueTasks: overdueTasksList.length,
      warrantiesExpiring30d,
      pendingInviteConfirmations: pendingConfirmations,
    },
  };
}

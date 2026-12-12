export interface TicketMetricInput {
  id: string;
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

export interface VisitMetricInput {
  id: string;
  ticket_id: string;
  lead_engineer_id: string;
  visit_status: string;
  scheduled_start_at: string;
  actual_arrival_at: string | null;
  service_start_at: string | null;
  service_end_at: string | null;
}

export interface ServiceDashboardMetrics {
  openTickets: number;
  pendingAssignment: number;
  todaysCalls: number;
  overdueTickets: number;
  waitingForParts: number;
  escalatedTickets: number;
  resolvedTickets: number;
  totalVisits: number;
  revisitTicketsCount: number;
  revisitRatePct: number;
  avgAssignmentMinutes: number;
  avgResponseMinutes: number;
  avgServiceDurationMinutes: number;
  avgResolutionHours: number;
  engineerWorkload: Array<{
    employeeId: string;
    openAssignedTickets: number;
    urgentOrHighTickets: number;
    scheduledVisits: number;
    completedVisits: number;
  }>;
  machineIssueFrequency: Array<{
    machineKey: string;
    ticketCount: number;
    openCount: number;
  }>;
}

function diffMinutes(startIso: string | null, endIso: string | null): number | null {
  if (!startIso || !endIso) return null;
  const s = new Date(startIso).getTime();
  const e = new Date(endIso).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e < s) return null;
  return (e - s) / (1000 * 60);
}

function avg(values: number[]): number {
  if (values.length === 0) return 0;
  return Math.round(values.reduce((sum, v) => sum + v, 0) / values.length);
}

export function computeServiceMetrics(params: {
  tickets: TicketMetricInput[];
  visits: VisitMetricInput[];
  now: Date;
}): ServiceDashboardMetrics {
  const dayStart = new Date(params.now);
  dayStart.setHours(0, 0, 0, 0);
  const dayEnd = new Date(params.now);
  dayEnd.setHours(23, 59, 59, 999);
  const nowMs = params.now.getTime();

  const openStatuses = new Set([
    "new",
    "pending_assignment",
    "assigned",
    "scheduled",
    "in_progress",
    "waiting_customer",
    "waiting_parts",
    "escalated",
  ]);

  const openTicketsList = params.tickets.filter((t) =>
    openStatuses.has(t.status_code)
  );
  const openTickets = openTicketsList.length;
  const pendingAssignment = params.tickets.filter(
    (t) => t.status_code === "new" || t.status_code === "pending_assignment"
  ).length;
  const waitingForParts = params.tickets.filter(
    (t) => t.status_code === "waiting_parts"
  ).length;
  const escalatedTickets = params.tickets.filter(
    (t) => t.status_code === "escalated"
  ).length;
  const resolvedTickets = params.tickets.filter(
    (t) => t.status_code === "resolved" || t.status_code === "closed"
  ).length;

  const todaysCalls = params.visits.filter((v) => {
    if (v.visit_status === "cancelled") return false;
    const t = new Date(v.scheduled_start_at).getTime();
    return t >= dayStart.getTime() && t <= dayEnd.getTime();
  }).length;

  // Ticket considered overdue if open & scheduled time passed OR open > 48h without resolution
  const overdueTickets = openTicketsList.filter((t) => {
    if (t.scheduled_at && new Date(t.scheduled_at).getTime() < nowMs) {
      return true;
    }
    const ageHours = (nowMs - new Date(t.reported_at).getTime()) / 3600000;
    return ageHours > 48;
  }).length;

  const assignmentMins: number[] = [];
  const responseMins: number[] = [];
  const resolutionMins: number[] = [];
  const durationMins: number[] = [];

  for (const t of params.tickets) {
    const a = diffMinutes(t.reported_at, t.assigned_at);
    if (a !== null) assignmentMins.push(a);
    const r = diffMinutes(t.reported_at, t.first_response_at);
    if (r !== null) responseMins.push(r);
    const res = diffMinutes(t.reported_at, t.resolved_at);
    if (res !== null) resolutionMins.push(res);
  }

  const visitsPerTicket = new Map<string, number>();
  for (const v of params.visits) {
    if (v.visit_status !== "cancelled") {
      visitsPerTicket.set(
        v.ticket_id,
        (visitsPerTicket.get(v.ticket_id) ?? 0) + 1
      );
    }
    const d = diffMinutes(v.service_start_at, v.service_end_at);
    if (d !== null) durationMins.push(d);
  }

  const ticketsWithVisits = visitsPerTicket.size;
  let revisitTicketsCount = 0;
  for (const count of visitsPerTicket.values()) {
    if (count > 1) revisitTicketsCount += 1;
  }
  const revisitRatePct =
    ticketsWithVisits > 0
      ? Math.round((revisitTicketsCount / ticketsWithVisits) * 100)
      : 0;

  // Engineer workload
  const engMap = new Map<
    string,
    {
      employeeId: string;
      openAssignedTickets: number;
      urgentOrHighTickets: number;
      scheduledVisits: number;
      completedVisits: number;
    }
  >();

  const ensureEng = (id: string) => {
    let row = engMap.get(id);
    if (!row) {
      row = {
        employeeId: id,
        openAssignedTickets: 0,
        urgentOrHighTickets: 0,
        scheduledVisits: 0,
        completedVisits: 0,
      };
      engMap.set(id, row);
    }
    return row;
  };

  for (const t of openTicketsList) {
    if (!t.primary_engineer_id) continue;
    const row = ensureEng(t.primary_engineer_id);
    row.openAssignedTickets += 1;
    if (t.priority === "urgent" || t.priority === "high") {
      row.urgentOrHighTickets += 1;
    }
  }
  for (const v of params.visits) {
    const row = ensureEng(v.lead_engineer_id);
    if (v.visit_status === "completed") {
      row.completedVisits += 1;
    } else if (v.visit_status !== "cancelled") {
      row.scheduledVisits += 1;
    }
  }

  // Machine frequency
  const machineMap = new Map<
    string,
    { machineKey: string; ticketCount: number; openCount: number }
  >();
  for (const t of params.tickets) {
    const key = t.machine_id || t.machine_serial_snapshot?.trim();
    if (!key) continue;
    const entry = machineMap.get(key) ?? {
      machineKey: key,
      ticketCount: 0,
      openCount: 0,
    };
    entry.ticketCount += 1;
    if (openStatuses.has(t.status_code)) entry.openCount += 1;
    machineMap.set(key, entry);
  }

  const avgResHours =
    resolutionMins.length > 0
      ? Math.round((avg(resolutionMins) / 60) * 10) / 10
      : 0;

  return {
    openTickets,
    pendingAssignment,
    todaysCalls,
    overdueTickets,
    waitingForParts,
    escalatedTickets,
    resolvedTickets,
    totalVisits: params.visits.filter((v) => v.visit_status !== "cancelled")
      .length,
    revisitTicketsCount,
    revisitRatePct,
    avgAssignmentMinutes: avg(assignmentMins),
    avgResponseMinutes: avg(responseMins),
    avgServiceDurationMinutes: avg(durationMins),
    avgResolutionHours: avgResHours,
    engineerWorkload: Array.from(engMap.values()).sort(
      (a, b) => b.openAssignedTickets - a.openAssignedTickets
    ),
    machineIssueFrequency: Array.from(machineMap.values())
      .sort((a, b) => b.ticketCount - a.ticketCount)
      .slice(0, 10),
  };
}

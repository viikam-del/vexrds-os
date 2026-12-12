export interface CrmLeadMetricInput {
  id: string;
  status_code: string;
  source_code: string;
  assigned_to: string;
  created_at: string;
}

export interface CrmOpportunityMetricInput {
  id: string;
  stage_code: string;
  estimated_value: number;
  owner_id: string;
  created_at: string;
}

export interface CrmFollowUpMetricInput {
  id: string;
  status: string;
  due_at: string;
  assigned_to: string;
}

export interface CrmInteractionMetricInput {
  id: string;
  employee_id: string;
  occurred_at: string;
}

export interface CrmMeetingMetricInput {
  id: string;
  category_code: string;
  status: string;
  start_at: string;
  primary_employee_id: string;
}

export interface CrmDashboardMetrics {
  totalLeads: number;
  newLeads: number;
  activeOpportunities: number;
  pipelineValue: number;
  followUpsDueToday: number;
  overdueFollowUps: number;
  meetingsScheduled: number;
  wonCount: number;
  wonValue: number;
  lostCount: number;
  conversionRatePct: number;
  sourcePerformance: Array<{ sourceCode: string; count: number }>;
  employeeActivity: Array<{
    employeeId: string;
    leadsCount: number;
    activeOppsCount: number;
    wonCount: number;
    interactionsCount: number;
    overdueFollowUpsCount: number;
  }>;
}

export function computeCrmMetrics(params: {
  leads: CrmLeadMetricInput[];
  opportunities: CrmOpportunityMetricInput[];
  followUps: CrmFollowUpMetricInput[];
  interactions: CrmInteractionMetricInput[];
  meetings: CrmMeetingMetricInput[];
  now: Date;
}): CrmDashboardMetrics {
  const startOfDay = new Date(params.now);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(params.now);
  endOfDay.setHours(23, 59, 59, 999);

  const nowMs = params.now.getTime();
  const dayStartMs = startOfDay.getTime();
  const dayEndMs = endOfDay.getTime();

  const totalLeads = params.leads.length;
  const newLeads = params.leads.filter((l) => l.status_code === "new").length;

  const activeOpps = params.opportunities.filter(
    (o) => o.stage_code !== "won" && o.stage_code !== "lost"
  );
  const wonOpps = params.opportunities.filter((o) => o.stage_code === "won");
  const lostOpps = params.opportunities.filter((o) => o.stage_code === "lost");

  const closedTotal = wonOpps.length + lostOpps.length;
  const conversionRatePct =
    closedTotal > 0 ? Math.round((wonOpps.length / closedTotal) * 100) : 0;

  const pendingFollowUps = params.followUps.filter(
    (f) => f.status === "pending"
  );
  const followUpsDueToday = pendingFollowUps.filter((f) => {
    const t = new Date(f.due_at).getTime();
    return t >= dayStartMs && t <= dayEndMs;
  }).length;
  const overdueFollowUps = pendingFollowUps.filter(
    (f) => new Date(f.due_at).getTime() < nowMs
  ).length;

  const meetingsScheduled = params.meetings.filter(
    (m) =>
      m.status === "scheduled" &&
      ["sales_meeting", "product_demo", "customer_visit"].includes(
        m.category_code
      )
  ).length;

  const sourceMap = new Map<string, number>();
  for (const lead of params.leads) {
    sourceMap.set(lead.source_code, (sourceMap.get(lead.source_code) ?? 0) + 1);
  }
  const sourcePerformance = Array.from(sourceMap.entries())
    .map(([sourceCode, count]) => ({ sourceCode, count }))
    .sort((a, b) => b.count - a.count);

  const empMap = new Map<
    string,
    {
      employeeId: string;
      leadsCount: number;
      activeOppsCount: number;
      wonCount: number;
      interactionsCount: number;
      overdueFollowUpsCount: number;
    }
  >();

  const ensureEmp = (id: string) => {
    let row = empMap.get(id);
    if (!row) {
      row = {
        employeeId: id,
        leadsCount: 0,
        activeOppsCount: 0,
        wonCount: 0,
        interactionsCount: 0,
        overdueFollowUpsCount: 0,
      };
      empMap.set(id, row);
    }
    return row;
  };

  for (const l of params.leads) ensureEmp(l.assigned_to).leadsCount += 1;
  for (const o of activeOpps) ensureEmp(o.owner_id).activeOppsCount += 1;
  for (const o of wonOpps) ensureEmp(o.owner_id).wonCount += 1;
  for (const i of params.interactions)
    ensureEmp(i.employee_id).interactionsCount += 1;
  for (const f of pendingFollowUps) {
    if (new Date(f.due_at).getTime() < nowMs) {
      ensureEmp(f.assigned_to).overdueFollowUpsCount += 1;
    }
  }

  return {
    totalLeads,
    newLeads,
    activeOpportunities: activeOpps.length,
    pipelineValue: activeOpps.reduce(
      (sum, o) => sum + Number(o.estimated_value || 0),
      0
    ),
    followUpsDueToday,
    overdueFollowUps,
    meetingsScheduled,
    wonCount: wonOpps.length,
    wonValue: wonOpps.reduce((sum, o) => sum + Number(o.estimated_value || 0), 0),
    lostCount: lostOpps.length,
    conversionRatePct,
    sourcePerformance,
    employeeActivity: Array.from(empMap.values()).sort(
      (a, b) =>
        b.activeOppsCount + b.leadsCount - (a.activeOppsCount + a.leadsCount)
    ),
  };
}

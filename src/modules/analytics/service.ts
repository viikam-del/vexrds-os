import type { AuthContext } from "@/core/auth/context";
import { requirePermission } from "@/core/auth/context";
import { createServerSupabaseClient } from "@/core/db/server";
import {
  computeExecutiveReport,
  resolveDatePreset,
  type DateWindow,
  type ExecCustomerInput,
  type ExecEmployeeInput,
  type ExecEventInput,
  type ExecFollowUpInput,
  type ExecInteractionInput,
  type ExecLeadInput,
  type ExecMachineInput,
  type ExecOpportunityInput,
  type ExecTaskInput,
  type ExecTicketInput,
  type ExecUnavailabilityInput,
  type ExecVisitInput,
  type ExecutiveReportData,
} from "./executive";

export interface ManagementIntelligenceBundle {
  preset: string;
  window: DateWindow;
  report: ExecutiveReportData;
  currency: string;
  timezone: string;
  pendingApprovalsCount: number;
  urgentTicketsPreview: Array<{
    id: string;
    ticket_number: string;
    priority: string;
    status_code: string;
    customer_name: string;
    problem_description: string;
  }>;
  expiringWarrantiesPreview: Array<{
    id: string;
    machine_code: string;
    model_name: string;
    customer_name: string;
    warranty_end_date: string;
  }>;
}

export async function getManagementIntelligenceData(
  ctx: AuthContext,
  options?: { preset?: string; from?: string; to?: string }
): Promise<ManagementIntelligenceBundle> {
  requirePermission(ctx, "analytics", "view");
  const supabase = await createServerSupabaseClient();

  const preset = options?.preset ?? "30d";
  const now = new Date();
  const window = resolveDatePreset(preset, options?.from, options?.to, now);

  const [
    employeesRes,
    customersRes,
    leadsRes,
    oppsRes,
    followUpsRes,
    interactionsRes,
    ticketsRes,
    visitsRes,
    eventsRes,
    unavailRes,
    tasksRes,
    machinesRes,
    approvalsCountRes,
  ] = await Promise.all([
    supabase
      .from("employees")
      .select("id, employee_code, full_name, designation, is_field_eligible")
      .eq("company_id", ctx.company.id)
      .eq("status", "active")
      .is("deleted_at", null)
      .order("full_name", { ascending: true }),
    supabase
      .from("customers")
      .select("id, customer_code, business_name, status, created_at")
      .eq("company_id", ctx.company.id)
      .is("deleted_at", null),
    supabase
      .from("leads")
      .select("id, status_code, source_code, assigned_to, created_at")
      .eq("company_id", ctx.company.id)
      .is("deleted_at", null),
    supabase
      .from("sales_opportunities")
      .select("id, title, customer_id, stage_code, estimated_value, owner_id, created_at")
      .eq("company_id", ctx.company.id)
      .is("deleted_at", null),
    supabase
      .from("follow_ups")
      .select("id, status, due_at, assigned_to")
      .eq("company_id", ctx.company.id)
      .is("deleted_at", null),
    supabase
      .from("customer_interactions")
      .select("id, employee_id, occurred_at")
      .eq("company_id", ctx.company.id),
    supabase
      .from("service_tickets")
      .select(
        "id, ticket_number, customer_id, status_code, priority, service_category_code, primary_engineer_id, machine_id, machine_serial_snapshot, problem_description, reported_at, assigned_at, first_response_at, resolved_at, scheduled_at"
      )
      .eq("company_id", ctx.company.id)
      .is("deleted_at", null),
    supabase
      .from("service_visits")
      .select(
        "id, ticket_id, lead_engineer_id, visit_status, scheduled_start_at, actual_arrival_at, service_start_at, service_end_at"
      )
      .eq("company_id", ctx.company.id),
    supabase
      .from("calendar_events")
      .select(
        "id, title, category_code, module_source, status, start_at, end_at, primary_employee_id, conflict_override_reason, participants:event_participants (employee_id, invite_status)"
      )
      .eq("company_id", ctx.company.id)
      .is("deleted_at", null),
    supabase
      .from("employee_unavailability")
      .select("employee_id, start_at, end_at, type")
      .eq("company_id", ctx.company.id),
    supabase
      .from("tasks")
      .select("id, status, priority, owner_id, due_at")
      .eq("company_id", ctx.company.id)
      .is("deleted_at", null),
    supabase
      .from("machine_instances")
      .select(
        "id, machine_code, model_name, customer_id, warranty_end_date, operational_status"
      )
      .eq("company_id", ctx.company.id)
      .is("deleted_at", null),
    supabase
      .from("approval_requests")
      .select("id", { count: "exact", head: true })
      .eq("company_id", ctx.company.id)
      .eq("status", "pending"),
  ]);

  const queryErrors = [
    employeesRes.error,
    customersRes.error,
    leadsRes.error,
    oppsRes.error,
    followUpsRes.error,
    interactionsRes.error,
    ticketsRes.error,
    visitsRes.error,
    eventsRes.error,
    unavailRes.error,
    tasksRes.error,
    machinesRes.error,
    approvalsCountRes.error,
  ].filter(Boolean);
  if (queryErrors.length > 0) {
    throw new Error(
      `Failed to load management analytics: ${queryErrors[0]!.message}`
    );
  }

  const customers = (customersRes.data ?? []) as ExecCustomerInput[];
  const customerNameMap = new Map(customers.map((c) => [c.id, c.business_name]));

  const eventsRaw = (eventsRes.data ?? []) as unknown as Array<{
    id: string;
    title: string;
    category_code: string;
    module_source: string;
    status: string;
    start_at: string;
    end_at: string;
    primary_employee_id: string;
    conflict_override_reason: string | null;
    participants: Array<{ employee_id: string; invite_status: string }>;
  }>;

  const events: ExecEventInput[] = eventsRaw.map((e) => ({
    ...e,
    participant_statuses: e.participants ?? [],
  }));

  const ticketsRaw = (ticketsRes.data ?? []) as Array<
    ExecTicketInput & { problem_description: string }
  >;
  const machines = (machinesRes.data ?? []) as ExecMachineInput[];

  const report = computeExecutiveReport({
    window,
    now,
    employees: (employeesRes.data ?? []) as ExecEmployeeInput[],
    customers,
    leads: (leadsRes.data ?? []) as ExecLeadInput[],
    opportunities: (oppsRes.data ?? []) as ExecOpportunityInput[],
    followUps: (followUpsRes.data ?? []) as ExecFollowUpInput[],
    interactions: (interactionsRes.data ?? []) as ExecInteractionInput[],
    tickets: ticketsRaw,
    visits: (visitsRes.data ?? []) as ExecVisitInput[],
    events,
    unavailability: (unavailRes.data ?? []) as ExecUnavailabilityInput[],
    tasks: (tasksRes.data ?? []) as ExecTaskInput[],
    machines,
  });

  const closedStatuses = new Set(["resolved", "closed"]);
  const urgentTicketsPreview = ticketsRaw
    .filter(
      (t) =>
        !closedStatuses.has(t.status_code) &&
        (!t.primary_engineer_id || t.priority === "urgent" || t.status_code === "escalated")
    )
    .slice(0, 6)
    .map((t) => ({
      id: t.id,
      ticket_number: t.ticket_number,
      priority: t.priority,
      status_code: t.status_code,
      customer_name: customerNameMap.get(t.customer_id) ?? "Customer",
      problem_description: t.problem_description,
    }));

  const nowMs = now.getTime();
  const expiringWarrantiesPreview = machines
    .filter((m) => {
      if (!m.warranty_end_date || m.operational_status === "decommissioned") {
        return false;
      }
      const end = new Date(`${m.warranty_end_date}T23:59:59Z`).getTime();
      const diffDays = (end - nowMs) / (1000 * 60 * 60 * 24);
      return diffDays >= 0 && diffDays <= 30;
    })
    .slice(0, 6)
    .map((m) => ({
      id: m.id,
      machine_code: m.machine_code,
      model_name: m.model_name,
      customer_name: customerNameMap.get(m.customer_id) ?? "Customer",
      warranty_end_date: m.warranty_end_date!,
    }));

  return {
    preset,
    window,
    report,
    currency: ctx.company.currency,
    timezone: ctx.company.timezone,
    pendingApprovalsCount: approvalsCountRes.count ?? 0,
    urgentTicketsPreview,
    expiringWarrantiesPreview,
  };
}

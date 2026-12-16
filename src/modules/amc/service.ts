import type { z } from "zod";
import type { AuthContext } from "@/core/auth/context";
import { requirePermission } from "@/core/auth/context";
import { hasPermission } from "@/core/auth/permissions";
import { logActivity } from "@/core/activity/activity-service";
import { writeAuditLog } from "@/core/audit/audit-service";
import { createServerSupabaseClient } from "@/core/db/server";
import { generateNextScopedCode } from "@/core/db/code-generator";
import type { AmcContractRow } from "@/core/db/types";
import { NotFoundError, PermissionError, ValidationError } from "@/core/errors/app-error";
import { createServiceTicket } from "@/modules/service/service";
import { computeNextPmDate, type createAmcContractSchema } from "./schemas";

export interface AmcContractView extends AmcContractRow {
  customer: { id: string; business_name: string; customer_code: string } | null;
  machine: {
    id: string;
    machine_code: string;
    model_name: string;
    serial_number: string | null;
    customer_location_id: string | null;
  } | null;
}

export async function listAmcContracts(
  ctx: AuthContext
): Promise<AmcContractView[]> {
  const allowed =
    hasPermission(ctx.permissions, "service", "view") ||
    hasPermission(ctx.permissions, "customers", "view") ||
    hasPermission(ctx.permissions, "analytics", "view");
  if (!allowed) {
    throw new PermissionError("service", "view");
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("amc_contracts")
    .select(
      `
      *,
      customer:customers!amc_contracts_customer_id_fkey (id, business_name, customer_code),
      machine:machine_instances!amc_contracts_machine_id_fkey (id, machine_code, model_name, serial_number, customer_location_id)
    `
    )
    .eq("company_id", ctx.company.id)
    .is("deleted_at", null)
    .order("end_date", { ascending: true });

  if (error) {
    throw new Error(`Failed to load AMC contracts: ${error.message}`);
  }
  return (data ?? []) as unknown as AmcContractView[];
}

export async function createAmcContract(
  ctx: AuthContext,
  input: z.infer<typeof createAmcContractSchema>
): Promise<AmcContractRow> {
  if (
    !hasPermission(ctx.permissions, "service", "create") &&
    !hasPermission(ctx.permissions, "service", "edit")
  ) {
    throw new PermissionError("service", "create");
  }

  const supabase = await createServerSupabaseClient();
  const contractNumber = await generateNextScopedCode(supabase, {
    table: "amc_contracts",
    column: "contract_number",
    companyId: ctx.company.id,
    prefix: `AMC-${new Date().getFullYear()}`,
    padLength: 4,
  });

  const nextPmDate = computeNextPmDate(input.startDate, input.pmFrequencyDays);

  const { data, error } = await supabase
    .from("amc_contracts")
    .insert({
      company_id: ctx.company.id,
      contract_number: contractNumber,
      customer_id: input.customerId,
      machine_id: input.machineId,
      contract_type: input.contractType,
      start_date: input.startDate,
      end_date: input.endDate,
      pm_frequency_days: input.pmFrequencyDays,
      visits_included: input.visitsIncluded,
      visits_used: 0,
      sla_response_hours: input.slaResponseHours,
      annual_value: input.annualValue,
      status: "active",
      next_pm_due_date: nextPmDate,
      notes: input.notes || null,
      created_by: ctx.employee.id,
      updated_by: ctx.employee.id,
    })
    .select("*")
    .single<AmcContractRow>();

  if (error || !data) {
    throw new Error(`Failed to create AMC contract: ${error?.message ?? "Unknown"}`);
  }

  await Promise.all([
    logActivity(ctx, {
      action: "amc_contract.created",
      summary: `Created AMC ${data.contract_number} (${data.contract_type.replace(/_/g, " ")})`,
      entityType: "amc_contract",
      entityId: data.id,
      customerId: data.customer_id,
    }),
    writeAuditLog(ctx, {
      action: "amc_contract.created",
      entityType: "amc_contract",
      entityId: data.id,
      newValues: {
        contract_number: data.contract_number,
        machine_id: data.machine_id,
        annual_value: data.annual_value,
      },
    }),
  ]);

  return data;
}

export async function scheduleAmcPmTicket(
  ctx: AuthContext,
  contractId: string
): Promise<{ ticketId: string; ticketNumber: string }> {
  requirePermission(ctx, "service", "create");
  const supabase = await createServerSupabaseClient();

  const { data: contract } = await supabase
    .from("amc_contracts")
    .select(
      `
      *,
      machine:machine_instances!amc_contracts_machine_id_fkey (id, machine_code, model_name, serial_number, customer_location_id)
    `
    )
    .eq("company_id", ctx.company.id)
    .eq("id", contractId)
    .is("deleted_at", null)
    .maybeSingle<
      AmcContractRow & {
        machine: {
          id: string;
          machine_code: string;
          model_name: string;
          serial_number: string | null;
          customer_location_id: string | null;
        } | null;
      }
    >();

  const todayIso = new Date().toISOString().slice(0, 10);
  if (!contract) throw new NotFoundError("AMC contract");
  if (
    contract.status === "cancelled" ||
    contract.status === "expired" ||
    contract.end_date < todayIso
  ) {
    throw new ValidationError(
      "Cannot schedule preventive visit on an expired or cancelled AMC."
    );
  }
  if (
    contract.visits_included > 0 &&
    contract.visits_used >= contract.visits_included
  ) {
    throw new ValidationError(
      `All ${contract.visits_included} included PM visit(s) under ${contract.contract_number} have already been scheduled.`
    );
  }

  const nextVisitSeq = contract.visits_used + 1;
  const ticket = await createServiceTicket(ctx, {
    customerId: contract.customer_id,
    locationId: contract.machine?.customer_location_id ?? null,
    machineId: contract.machine_id,
    machineSerialSnapshot:
      contract.machine?.serial_number ?? contract.machine?.machine_code ?? "",
    serviceCategoryCode: "maintenance",
    priority: "medium",
    problemDescription: `Scheduled Preventive Maintenance (PM Visit #${nextVisitSeq}/${contract.visits_included}) under ${contract.contract_number} (${contract.contract_type.replace(/_/g, " ")}).`,
    internalNotes: `Auto-generated from AMC Contract ${contract.contract_number}. SLA target: ${contract.sla_response_hours}h.`,
    supportingEngineerIds: [],
  });

  const baseDate = new Date().toISOString().slice(0, 10);
  const nextPmDate = computeNextPmDate(baseDate, contract.pm_frequency_days);

  await supabase
    .from("amc_contracts")
    .update({
      visits_used: nextVisitSeq,
      next_pm_due_date: nextPmDate,
      updated_by: ctx.employee.id,
    })
    .eq("company_id", ctx.company.id)
    .eq("id", contract.id);

  await logActivity(ctx, {
    action: "amc_pm_ticket.scheduled",
    summary: `Scheduled PM ticket ${ticket.ticket_number} for AMC ${contract.contract_number}`,
    entityType: "amc_contract",
    entityId: contract.id,
    customerId: contract.customer_id,
  });

  return { ticketId: ticket.id, ticketNumber: ticket.ticket_number };
}

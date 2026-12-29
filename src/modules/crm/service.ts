import type { z } from "zod";
import type { AuthContext } from "@/core/auth/context";
import { requirePermission } from "@/core/auth/context";
import { hasPermission } from "@/core/auth/permissions";
import { logActivity } from "@/core/activity/activity-service";
import { writeAuditLog } from "@/core/audit/audit-service";
import { createServerSupabaseClient } from "@/core/db/server";
import { generateNextScopedCode } from "@/core/db/code-generator";
import type {
  CustomerInteractionRow,
  FollowUpRow,
  LeadRow,
  SalesOpportunityRow,
} from "@/core/db/types";
import {
  NotFoundError,
  PermissionError,
  ValidationError,
} from "@/core/errors/app-error";
import { createNotification } from "@/core/notifications/notification-service";
import {
  checkCustomerDuplicates,
  createCustomer,
} from "@/modules/customers/service";
import { createMachine } from "@/modules/catalog/service";
import { createServiceTicket } from "@/modules/service/service";
import { computeCrmMetrics } from "./analytics";
import type {
  convertLeadSchema,
  createFollowUpSchema,
  createInteractionSchema,
  createLeadSchema,
  moveOpportunityStageSchema,
  opportunitySchema,
  updateLeadSchema,
  wonDealHandoffSchema,
} from "./schemas";

export interface LeadView extends LeadRow {
  assignee: { id: string; full_name: string; designation: string } | null;
  converted_customer: {
    id: string;
    business_name: string;
    customer_code: string;
  } | null;
  supporters: Array<{ employee: { id: string; full_name: string } | null }>;
}

export interface OpportunityView extends SalesOpportunityRow {
  customer: { id: string; business_name: string; customer_code: string } | null;
  lead: {
    id: string;
    lead_name: string;
    business_name: string | null;
    lead_code: string;
  } | null;
  owner: { id: string; full_name: string; designation: string } | null;
  supporters: Array<{ employee: { id: string; full_name: string } | null }>;
}

export interface InteractionView extends CustomerInteractionRow {
  employee: { id: string; full_name: string; designation: string } | null;
  customer: { id: string; business_name: string } | null;
}

export interface FollowUpView extends FollowUpRow {
  assignee: { id: string; full_name: string } | null;
  customer: { id: string; business_name: string; customer_code: string } | null;
  lead: { id: string; lead_name: string; lead_code: string } | null;
  opportunity: { id: string; title: string; opportunity_code: string } | null;
  supporters: Array<{ employee: { id: string; full_name: string } | null }>;
}

async function generateSequentialCode(
  table: "leads" | "sales_opportunities",
  prefix: string,
  companyId: string
): Promise<string> {
  const supabase = await createServerSupabaseClient();
  const year = new Date().getFullYear();
  return generateNextScopedCode(supabase, {
    table,
    column: table === "leads" ? "lead_code" : "opportunity_code",
    companyId,
    prefix: `${prefix}-${year}`,
    padLength: 4,
  });
}

export async function listLeads(
  ctx: AuthContext,
  filters?: { status?: string; source?: string; assignedTo?: string }
): Promise<LeadView[]> {
  requirePermission(ctx, "crm", "view");
  const supabase = await createServerSupabaseClient();

  let query = supabase
    .from("leads")
    .select(
      `
      *,
      assignee:employees!leads_assigned_to_fkey (id, full_name, designation),
      converted_customer:customers!leads_converted_customer_id_fkey (id, business_name, customer_code),
      supporters:lead_supporters (
        employee:employees!lead_supporters_employee_id_fkey (id, full_name)
      )
    `
    )
    .eq("company_id", ctx.company.id)
    .is("deleted_at", null)
    .order("created_at", { ascending: false });

  if (filters?.status && filters.status !== "all") {
    query = query.eq("status_code", filters.status);
  }
  if (filters?.source && filters.source !== "all") {
    query = query.eq("source_code", filters.source);
  }
  if (filters?.assignedTo && filters.assignedTo !== "all") {
    query = query.eq("assigned_to", filters.assignedTo);
  }

  const { data, error } = await query;
  if (error) throw new Error(`Failed to fetch leads: ${error.message}`);
  return (data ?? []) as unknown as LeadView[];
}

export async function createLead(
  ctx: AuthContext,
  input: z.infer<typeof createLeadSchema>
): Promise<LeadRow> {
  requirePermission(ctx, "crm", "create");
  const supabase = await createServerSupabaseClient();
  const leadCode = await generateSequentialCode("leads", "LEAD", ctx.company.id);

  const { data: created, error } = await supabase
    .from("leads")
    .insert({
      company_id: ctx.company.id,
      lead_code: leadCode,
      lead_name: input.leadName,
      business_name: input.businessName || null,
      contact_person: input.contactPerson || null,
      phone: input.phone || null,
      email: input.email || null,
      address: input.address || null,
      city: input.city || null,
      location_label: input.locationLabel || null,
      business_category: input.businessCategory || null,
      product_interest: input.productInterest || null,
      requirements: input.requirements || null,
      estimated_value: input.estimatedValue ?? null,
      source_code: input.sourceCode,
      priority: input.priority,
      assigned_to: input.assignedTo,
      status_code: "new",
      next_followup_at: input.nextFollowupAt ?? null,
      notes: input.notes || null,
      created_by: ctx.employee.id,
      updated_by: ctx.employee.id,
    })
    .select("*")
    .single<LeadRow>();

  if (error || !created) {
    throw new Error(`Failed to create lead: ${error?.message ?? "Unknown error"}`);
  }

  const supporters = Array.from(
    new Set(input.supportingEmployeeIds.filter((id) => id !== input.assignedTo))
  );
  if (supporters.length > 0) {
    await supabase.from("lead_supporters").insert(
      supporters.map((employee_id) => ({
        lead_id: created.id,
        employee_id,
      }))
    );
  }

  await Promise.all([
    input.assignedTo !== ctx.employee.id
      ? createNotification({
          companyId: ctx.company.id,
          recipientEmployeeId: input.assignedTo,
          type: "lead_assigned",
          title: `New Lead Assigned: ${created.lead_name}`,
          body: `${ctx.employee.full_name} assigned ${created.lead_code} to you.`,
          entityType: "lead",
          entityId: created.id,
          actionUrl: `/crm/leads?lead=${created.id}`,
        })
      : Promise.resolve(),
    logActivity(ctx, {
      action: "lead.created",
      summary: `Created lead ${created.lead_name} (${created.lead_code})`,
      entityType: "lead",
      entityId: created.id,
    }),
    writeAuditLog(ctx, {
      action: "lead.created",
      entityType: "lead",
      entityId: created.id,
      newValues: {
        lead_code: created.lead_code,
        lead_name: created.lead_name,
        source_code: created.source_code,
      },
    }),
  ]);

  return created;
}

export async function updateLead(
  ctx: AuthContext,
  input: z.infer<typeof updateLeadSchema>
): Promise<LeadRow> {
  const supabase = await createServerSupabaseClient();
  const { data: existing } = await supabase
    .from("leads")
    .select("*")
    .eq("id", input.leadId)
    .eq("company_id", ctx.company.id)
    .is("deleted_at", null)
    .maybeSingle<LeadRow>();

  if (!existing) throw new NotFoundError("Lead");

  if (
    existing.assigned_to !== ctx.employee.id &&
    !hasPermission(ctx.permissions, "crm", "edit")
  ) {
    throw new PermissionError("crm", "edit");
  }

  const { data: updated, error } = await supabase
    .from("leads")
    .update({
      lead_name: input.leadName,
      business_name: input.businessName || null,
      contact_person: input.contactPerson || null,
      phone: input.phone || null,
      email: input.email || null,
      address: input.address || null,
      city: input.city || null,
      location_label: input.locationLabel || null,
      business_category: input.businessCategory || null,
      product_interest: input.productInterest || null,
      requirements: input.requirements || null,
      estimated_value: input.estimatedValue ?? null,
      source_code: input.sourceCode,
      priority: input.priority,
      assigned_to: input.assignedTo,
      status_code: input.statusCode,
      next_followup_at: input.nextFollowupAt ?? null,
      notes: input.notes || null,
      updated_by: ctx.employee.id,
    })
    .eq("id", existing.id)
    .eq("company_id", ctx.company.id)
    .select("*")
    .single<LeadRow>();

  if (error || !updated) {
    throw new Error(`Failed to update lead: ${error?.message ?? "Unknown error"}`);
  }

  const supporters = Array.from(
    new Set(input.supportingEmployeeIds.filter((id) => id !== input.assignedTo))
  );
  if (hasPermission(ctx.permissions, "crm", "edit")) {
    await supabase.from("lead_supporters").delete().eq("lead_id", updated.id);
    if (supporters.length > 0) {
      await supabase.from("lead_supporters").insert(
        supporters.map((employee_id) => ({ lead_id: updated.id, employee_id }))
      );
    }
  }

  return updated;
}

export async function setLeadStatus(
  ctx: AuthContext,
  input: { leadId: string; statusCode: LeadRow["status_code"] }
): Promise<LeadRow> {
  const supabase = await createServerSupabaseClient();
  const { data: existing } = await supabase
    .from("leads")
    .select("*")
    .eq("id", input.leadId)
    .eq("company_id", ctx.company.id)
    .is("deleted_at", null)
    .maybeSingle<LeadRow>();

  if (!existing) throw new NotFoundError("Lead");

  if (
    existing.assigned_to !== ctx.employee.id &&
    !hasPermission(ctx.permissions, "crm", "edit")
  ) {
    throw new PermissionError("crm", "edit");
  }

  if (existing.status_code === input.statusCode) {
    return existing;
  }

  const { data: updated, error } = await supabase
    .from("leads")
    .update({
      status_code: input.statusCode,
      updated_by: ctx.employee.id,
    })
    .eq("id", existing.id)
    .eq("company_id", ctx.company.id)
    .select("*")
    .single<LeadRow>();

  if (error || !updated) {
    throw new Error(`Failed to update lead status: ${error?.message ?? "Unknown error"}`);
  }

  await Promise.all([
    logActivity(ctx, {
      action: "lead.status_changed",
      summary: `Updated lead ${updated.lead_name} (${updated.lead_code}): ${existing.status_code} → ${updated.status_code}`,
      entityType: "lead",
      entityId: updated.id,
      customerId: updated.converted_customer_id,
    }),
    writeAuditLog(ctx, {
      action: "lead.status_changed",
      entityType: "lead",
      entityId: updated.id,
      previousValues: { status_code: existing.status_code },
      newValues: { status_code: updated.status_code },
    }),
  ]);

  return updated;
}

async function ensureCustomerForWonOpportunity(
  ctx: AuthContext,
  opp: SalesOpportunityRow
): Promise<string | null> {
  const supabase = await createServerSupabaseClient();
  const nowIso = new Date().toISOString();

  if (opp.customer_id) {
    await supabase
      .from("customers")
      .update({ status: "active", updated_by: ctx.employee.id })
      .eq("id", opp.customer_id)
      .eq("company_id", ctx.company.id)
      .eq("status", "prospect");
    return opp.customer_id;
  }

  if (!opp.lead_id) {
    return null;
  }

  const { data: lead } = await supabase
    .from("leads")
    .select("*")
    .eq("id", opp.lead_id)
    .eq("company_id", ctx.company.id)
    .is("deleted_at", null)
    .maybeSingle<LeadRow>();

  if (!lead) {
    return null;
  }

  let customerId = lead.converted_customer_id ?? null;

  if (!customerId) {
    const businessName = lead.business_name?.trim() || lead.lead_name;
    const matches = await checkCustomerDuplicates(ctx, {
      businessName,
      primaryPhone: lead.phone,
      primaryEmail: lead.email,
    });
    const highMatch = matches.find((m) => m.confidence === "high");

    if (highMatch) {
      customerId = highMatch.customerId;
      await supabase
        .from("customers")
        .update({ status: "active", updated_by: ctx.employee.id })
        .eq("id", customerId)
        .eq("company_id", ctx.company.id)
        .eq("status", "prospect");
    } else {
      const createdCustomer = await createCustomer(ctx, {
        businessName,
        category: "commercial_print",
        status: "active",
        relationshipManagerId: opp.owner_id,
        primaryPhone: lead.phone ?? "",
        primaryEmail: lead.email ?? "",
        gstTaxId: "",
        primaryContactName: lead.contact_person ?? "",
        primaryContactDesignation: "",
        billingAddress:
          lead.address || lead.city
            ? {
                line1: lead.address ?? "",
                line2: "",
                city: lead.city ?? "",
                state: "",
                postalCode: "",
                country: "India",
              }
            : undefined,
        notes: lead.requirements ?? lead.notes ?? "",
        confirmNotDuplicate: true,
      });
      customerId = createdCustomer.id;
    }
  }

  await Promise.all([
    supabase
      .from("sales_opportunities")
      .update({ customer_id: customerId, updated_by: ctx.employee.id })
      .eq("id", opp.id)
      .eq("company_id", ctx.company.id),
    supabase
      .from("leads")
      .update({
        status_code: "converted",
        converted_customer_id: customerId,
        converted_at: lead.converted_at ?? nowIso,
        updated_by: ctx.employee.id,
      })
      .eq("id", lead.id)
      .eq("company_id", ctx.company.id),
    supabase
      .from("sales_quotes")
      .update({ customer_id: customerId, updated_by: ctx.employee.id })
      .eq("opportunity_id", opp.id)
      .eq("company_id", ctx.company.id)
      .is("customer_id", null),
    supabase
      .from("follow_ups")
      .update({ customer_id: customerId, updated_by: ctx.employee.id })
      .eq("company_id", ctx.company.id)
      .or(`opportunity_id.eq.${opp.id},lead_id.eq.${lead.id}`)
      .is("customer_id", null),
    supabase
      .from("customer_interactions")
      .update({ customer_id: customerId })
      .eq("company_id", ctx.company.id)
      .or(`opportunity_id.eq.${opp.id},lead_id.eq.${lead.id}`)
      .is("customer_id", null),
    logActivity(ctx, {
      action: "lead.converted",
      summary: `Promoted lead ${lead.lead_code} to Customer on Won deal ${opp.opportunity_code}`,
      entityType: "lead",
      entityId: lead.id,
      customerId,
    }),
  ]);

  return customerId;
}

export async function convertLeadToOpportunity(
  ctx: AuthContext,
  input: z.infer<typeof convertLeadSchema>
): Promise<{ customerId: string | null; opportunityId: string }> {
  requirePermission(ctx, "crm", "create");
  const supabase = await createServerSupabaseClient();

  const { data: lead } = await supabase
    .from("leads")
    .select("*")
    .eq("id", input.leadId)
    .eq("company_id", ctx.company.id)
    .is("deleted_at", null)
    .maybeSingle<LeadRow>();

  if (!lead) throw new NotFoundError("Lead");

  let customerId = input.existingCustomerId ?? lead.converted_customer_id ?? null;

  if (!customerId && (input.createCustomerNow || input.stageCode === "won")) {
    const businessName =
      input.customerBusinessName?.trim() ||
      lead.business_name?.trim() ||
      lead.lead_name;

    const createdCustomer = await createCustomer(ctx, {
      businessName,
      category: input.customerCategory,
      status: input.stageCode === "won" ? "active" : "prospect",
      relationshipManagerId: input.ownerId,
      primaryPhone: lead.phone ?? "",
      primaryEmail: lead.email ?? "",
      gstTaxId: "",
      primaryContactName: lead.contact_person ?? "",
      primaryContactDesignation: "",
      billingAddress:
        lead.address || lead.city
          ? {
              line1: lead.address ?? "",
              line2: "",
              city: lead.city ?? "",
              state: "",
              postalCode: "",
              country: "India",
            }
          : undefined,
      notes: lead.requirements ?? lead.notes ?? "",
      confirmNotDuplicate: input.confirmNotDuplicate,
    });
    customerId = createdCustomer.id;
  }

  const opp = await createOpportunity(ctx, {
    title: input.opportunityTitle,
    customerId,
    leadId: lead.id,
    stageCode: input.stageCode,
    estimatedValue: input.estimatedValue,
    currency: ctx.company.currency,
    probability: 40,
    priority: lead.priority,
    ownerId: input.ownerId,
    supportingEmployeeIds: [],
    nextAction: input.nextAction,
    nextActionDueAt: input.nextActionDueAt ?? null,
    noFurtherActionReason: "",
    expectedCloseDate: "",
    lostReason: "",
    notes: lead.requirements ?? "",
  });

  const promotedCustomerId = opp.customer_id ?? customerId;

  await supabase
    .from("leads")
    .update({
      status_code: promotedCustomerId ? "converted" : "qualified",
      converted_customer_id: promotedCustomerId,
      converted_at: promotedCustomerId
        ? (lead.converted_at ?? new Date().toISOString())
        : null,
      updated_by: ctx.employee.id,
    })
    .eq("id", lead.id)
    .eq("company_id", ctx.company.id);

  await logActivity(ctx, {
    action: promotedCustomerId ? "lead.converted" : "lead.qualified",
    summary: promotedCustomerId
      ? `Converted lead ${lead.lead_code} to opportunity ${opp.opportunity_code}`
      : `Moved lead ${lead.lead_code} into pipeline as ${opp.opportunity_code}`,
    entityType: "lead",
    entityId: lead.id,
    customerId: promotedCustomerId,
  });

  return { customerId: promotedCustomerId, opportunityId: opp.id };
}

export async function listOpportunities(
  ctx: AuthContext,
  filters?: { ownerId?: string; stageCode?: string; customerId?: string }
): Promise<OpportunityView[]> {
  requirePermission(ctx, "crm", "view");
  const supabase = await createServerSupabaseClient();

  let query = supabase
    .from("sales_opportunities")
    .select(
      `
      *,
      customer:customers!sales_opportunities_customer_id_fkey (id, business_name, customer_code),
      lead:leads!sales_opportunities_lead_id_fkey (id, lead_name, business_name, lead_code),
      owner:employees!sales_opportunities_owner_id_fkey (id, full_name, designation),
      supporters:opportunity_supporters (
        employee:employees!opportunity_supporters_employee_id_fkey (id, full_name)
      )
    `
    )
    .eq("company_id", ctx.company.id)
    .is("deleted_at", null)
    .order("updated_at", { ascending: false });

  if (filters?.ownerId && filters.ownerId !== "all") {
    query = query.eq("owner_id", filters.ownerId);
  }
  if (filters?.stageCode && filters.stageCode !== "all") {
    query = query.eq("stage_code", filters.stageCode);
  }
  if (filters?.customerId) {
    query = query.eq("customer_id", filters.customerId);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Failed to fetch opportunities: ${error.message}`);
  }
  return (data ?? []) as unknown as OpportunityView[];
}

export async function createOpportunity(
  ctx: AuthContext,
  input: z.infer<typeof opportunitySchema>
): Promise<SalesOpportunityRow> {
  requirePermission(ctx, "crm", "create");
  const supabase = await createServerSupabaseClient();
  const oppCode = await generateSequentialCode(
    "sales_opportunities",
    "OPP",
    ctx.company.id
  );

  const nowIso = new Date().toISOString();
  const { data: created, error } = await supabase
    .from("sales_opportunities")
    .insert({
      company_id: ctx.company.id,
      opportunity_code: oppCode,
      title: input.title,
      customer_id: input.customerId ?? null,
      lead_id: input.leadId ?? null,
      stage_code: input.stageCode,
      estimated_value: input.estimatedValue,
      currency: input.currency || ctx.company.currency,
      probability: input.probability,
      priority: input.priority,
      owner_id: input.ownerId,
      next_action: input.nextAction || null,
      next_action_due_at: input.nextActionDueAt ?? null,
      no_further_action_reason: input.noFurtherActionReason || null,
      expected_close_date: input.expectedCloseDate || null,
      won_at: input.stageCode === "won" ? nowIso : null,
      lost_at: input.stageCode === "lost" ? nowIso : null,
      lost_reason: input.lostReason || null,
      notes: input.notes || null,
      created_by: ctx.employee.id,
      updated_by: ctx.employee.id,
    })
    .select("*")
    .single<SalesOpportunityRow>();

  if (error || !created) {
    throw new Error(
      `Failed to create opportunity: ${error?.message ?? "Unknown error"}`
    );
  }

  if (created.stage_code === "won") {
    const promotedCustomerId = await ensureCustomerForWonOpportunity(ctx, created);
    if (promotedCustomerId && !created.customer_id) {
      created.customer_id = promotedCustomerId;
    }
  } else if (created.lead_id) {
    await supabase
      .from("leads")
      .update({ status_code: "qualified", updated_by: ctx.employee.id })
      .eq("id", created.lead_id)
      .eq("company_id", ctx.company.id)
      .in("status_code", ["new", "contacted"]);
  }

  const supporters = Array.from(
    new Set(input.supportingEmployeeIds.filter((id) => id !== input.ownerId))
  );
  if (supporters.length > 0) {
    await supabase.from("opportunity_supporters").insert(
      supporters.map((employee_id) => ({
        opportunity_id: created.id,
        employee_id,
      }))
    );
  }

  await Promise.all([
    logActivity(ctx, {
      action: "opportunity.created",
      summary: `Created opportunity "${created.title}" (${created.opportunity_code})`,
      entityType: "opportunity",
      entityId: created.id,
      customerId: created.customer_id,
    }),
    writeAuditLog(ctx, {
      action: "opportunity.created",
      entityType: "opportunity",
      entityId: created.id,
      newValues: {
        opportunity_code: created.opportunity_code,
        stage_code: created.stage_code,
        estimated_value: created.estimated_value,
      },
    }),
  ]);

  return created;
}

export async function updateOpportunity(
  ctx: AuthContext,
  opportunityId: string,
  input: z.infer<typeof opportunitySchema>
): Promise<SalesOpportunityRow> {
  const supabase = await createServerSupabaseClient();
  const { data: existing } = await supabase
    .from("sales_opportunities")
    .select("*")
    .eq("id", opportunityId)
    .eq("company_id", ctx.company.id)
    .is("deleted_at", null)
    .maybeSingle<SalesOpportunityRow>();

  if (!existing) throw new NotFoundError("Sales opportunity");
  if (
    existing.owner_id !== ctx.employee.id &&
    !hasPermission(ctx.permissions, "crm", "edit")
  ) {
    throw new PermissionError("crm", "edit");
  }

  const nowIso = new Date().toISOString();
  const { data: updated, error } = await supabase
    .from("sales_opportunities")
    .update({
      title: input.title,
      customer_id: input.customerId ?? existing.customer_id ?? null,
      stage_code: input.stageCode,
      estimated_value: input.estimatedValue,
      currency: input.currency || existing.currency,
      probability: input.probability,
      priority: input.priority,
      owner_id: input.ownerId,
      next_action: input.nextAction || null,
      next_action_due_at: input.nextActionDueAt ?? null,
      no_further_action_reason: input.noFurtherActionReason || null,
      expected_close_date: input.expectedCloseDate || null,
      won_at:
        input.stageCode === "won" ? (existing.won_at ?? nowIso) : null,
      lost_at:
        input.stageCode === "lost" ? (existing.lost_at ?? nowIso) : null,
      lost_reason: input.lostReason || null,
      notes: input.notes || null,
      updated_by: ctx.employee.id,
    })
    .eq("id", existing.id)
    .eq("company_id", ctx.company.id)
    .select("*")
    .single<SalesOpportunityRow>();

  if (error || !updated) {
    throw new Error(
      `Failed to update opportunity: ${error?.message ?? "Unknown error"}`
    );
  }

  if (updated.stage_code === "won") {
    const promotedCustomerId = await ensureCustomerForWonOpportunity(ctx, updated);
    if (promotedCustomerId && !updated.customer_id) {
      updated.customer_id = promotedCustomerId;
    }
  }

  if (hasPermission(ctx.permissions, "crm", "edit")) {
    const supporters = Array.from(
      new Set(input.supportingEmployeeIds.filter((id) => id !== input.ownerId))
    );
    await supabase
      .from("opportunity_supporters")
      .delete()
      .eq("opportunity_id", updated.id);
    if (supporters.length > 0) {
      await supabase.from("opportunity_supporters").insert(
        supporters.map((employee_id) => ({
          opportunity_id: updated.id,
          employee_id,
        }))
      );
    }
  }

  if (existing.stage_code !== updated.stage_code) {
    await logInteraction(ctx, {
      customerId: updated.customer_id,
      leadId: updated.lead_id,
      opportunityId: updated.id,
      interactionType: "status_change",
      summary: `Moved pipeline stage: ${existing.stage_code} → ${updated.stage_code}`,
      details: updated.lost_reason ?? "",
    });
  }

  return updated;
}

export async function moveOpportunityStage(
  ctx: AuthContext,
  input: z.infer<typeof moveOpportunityStageSchema>
): Promise<SalesOpportunityRow> {
  const supabase = await createServerSupabaseClient();
  const { data: existing } = await supabase
    .from("sales_opportunities")
    .select("*")
    .eq("id", input.opportunityId)
    .eq("company_id", ctx.company.id)
    .is("deleted_at", null)
    .maybeSingle<SalesOpportunityRow>();

  if (!existing) throw new NotFoundError("Sales opportunity");
  if (
    existing.owner_id !== ctx.employee.id &&
    !hasPermission(ctx.permissions, "crm", "edit")
  ) {
    throw new PermissionError("crm", "edit");
  }

  const nextAction = input.nextAction ?? existing.next_action ?? "";
  const noFurtherReason =
    input.noFurtherActionReason ?? existing.no_further_action_reason ?? "";

  if (
    input.stageCode !== "won" &&
    input.stageCode !== "lost" &&
    !nextAction.trim() &&
    !noFurtherReason.trim()
  ) {
    throw new ValidationError(
      "Active opportunities require a Next Action or No Further Action Reason."
    );
  }

  const nowIso = new Date().toISOString();
  const { data: updated, error } = await supabase
    .from("sales_opportunities")
    .update({
      stage_code: input.stageCode,
      next_action: nextAction || null,
      no_further_action_reason: noFurtherReason || null,
      won_at:
        input.stageCode === "won" ? (existing.won_at ?? nowIso) : null,
      lost_at:
        input.stageCode === "lost" ? (existing.lost_at ?? nowIso) : null,
      lost_reason:
        input.stageCode === "lost"
          ? input.lostReason || existing.lost_reason || null
          : null,
      updated_by: ctx.employee.id,
    })
    .eq("id", existing.id)
    .eq("company_id", ctx.company.id)
    .select("*")
    .single<SalesOpportunityRow>();

  if (error || !updated) {
    throw new Error(`Failed to move stage: ${error?.message ?? "Unknown error"}`);
  }

  if (updated.stage_code === "won") {
    const promotedCustomerId = await ensureCustomerForWonOpportunity(ctx, updated);
    if (promotedCustomerId && !updated.customer_id) {
      updated.customer_id = promotedCustomerId;
    }
  }

  const stageChanged = existing.stage_code !== updated.stage_code;
  const nextActionChanged =
    (input.nextAction ?? "").trim() !== (existing.next_action ?? "").trim();

  await Promise.all([
    stageChanged
      ? logInteraction(ctx, {
          customerId: updated.customer_id,
          leadId: updated.lead_id,
          opportunityId: updated.id,
          interactionType: "status_change",
          summary: `Pipeline stage updated: ${existing.stage_code} → ${updated.stage_code}`,
          details: updated.lost_reason ?? "",
        })
      : nextActionChanged && nextAction.trim()
        ? logInteraction(ctx, {
            customerId: updated.customer_id,
            leadId: updated.lead_id,
            opportunityId: updated.id,
            interactionType: "note",
            summary: `Next action updated: ${nextAction.trim()}`,
          })
        : Promise.resolve(),
    writeAuditLog(ctx, {
      action: stageChanged
        ? "opportunity.stage_changed"
        : "opportunity.next_action_updated",
      entityType: "opportunity",
      entityId: updated.id,
      previousValues: {
        stage_code: existing.stage_code,
        next_action: existing.next_action,
      },
      newValues: {
        stage_code: updated.stage_code,
        next_action: updated.next_action,
      },
    }),
  ]);

  return updated;
}

export async function listInteractions(
  ctx: AuthContext,
  filters?: { customerId?: string; leadId?: string; opportunityId?: string; limit?: number }
): Promise<InteractionView[]> {
  const supabase = await createServerSupabaseClient();
  let query = supabase
    .from("customer_interactions")
    .select(
      `
      *,
      employee:employees!customer_interactions_employee_id_fkey (id, full_name, designation),
      customer:customers!customer_interactions_customer_id_fkey (id, business_name)
    `
    )
    .eq("company_id", ctx.company.id)
    .order("occurred_at", { ascending: false })
    .limit(filters?.limit ?? 50);

  if (filters?.customerId) query = query.eq("customer_id", filters.customerId);
  if (filters?.leadId) query = query.eq("lead_id", filters.leadId);
  if (filters?.opportunityId) {
    query = query.eq("opportunity_id", filters.opportunityId);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Failed to fetch interactions: ${error.message}`);
  }
  return (data ?? []) as unknown as InteractionView[];
}

export async function logInteraction(
  ctx: AuthContext,
  input: z.infer<typeof createInteractionSchema> | {
    customerId?: string | null;
    leadId?: string | null;
    opportunityId?: string | null;
    interactionType: CustomerInteractionRow["interaction_type"];
    summary: string;
    details?: string;
    occurredAt?: string;
  }
): Promise<CustomerInteractionRow> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("customer_interactions")
    .insert({
      company_id: ctx.company.id,
      customer_id: input.customerId ?? null,
      lead_id: input.leadId ?? null,
      opportunity_id: input.opportunityId ?? null,
      interaction_type: input.interactionType,
      summary: input.summary,
      details: input.details || null,
      employee_id: ctx.employee.id,
      occurred_at: input.occurredAt ?? new Date().toISOString(),
    })
    .select("*")
    .single<CustomerInteractionRow>();

  if (error || !data) {
    throw new Error(`Failed to log interaction: ${error?.message ?? "Unknown error"}`);
  }

  if (
    input.leadId &&
    (input.interactionType === "call" ||
      input.interactionType === "meeting" ||
      input.interactionType === "visit" ||
      input.interactionType === "demo" ||
      input.interactionType === "discussion")
  ) {
    await supabase
      .from("leads")
      .update({ status_code: "contacted", updated_by: ctx.employee.id })
      .eq("id", input.leadId)
      .eq("company_id", ctx.company.id)
      .eq("status_code", "new");
  }

  await logActivity(ctx, {
    action: `interaction.${data.interaction_type}`,
    summary: data.summary,
    entityType: data.opportunity_id
      ? "opportunity"
      : data.lead_id
        ? "lead"
        : "customer",
    entityId:
      data.opportunity_id ?? data.lead_id ?? data.customer_id ?? data.id,
    customerId: data.customer_id,
  });

  return data;
}

export async function listFollowUps(
  ctx: AuthContext,
  filters?: { assignedTo?: string; status?: string; customerId?: string }
): Promise<FollowUpView[]> {
  requirePermission(ctx, "crm", "view");
  const supabase = await createServerSupabaseClient();

  let query = supabase
    .from("follow_ups")
    .select(
      `
      *,
      assignee:employees!follow_ups_assigned_to_fkey (id, full_name),
      customer:customers!follow_ups_customer_id_fkey (id, business_name, customer_code),
      lead:leads!follow_ups_lead_id_fkey (id, lead_name, lead_code),
      opportunity:sales_opportunities!follow_ups_opportunity_id_fkey (id, title, opportunity_code),
      supporters:follow_up_supporters (
        employee:employees!follow_up_supporters_employee_id_fkey (id, full_name)
      )
    `
    )
    .eq("company_id", ctx.company.id)
    .is("deleted_at", null)
    .order("due_at", { ascending: true });

  if (filters?.assignedTo && filters.assignedTo !== "all") {
    query = query.eq("assigned_to", filters.assignedTo);
  }
  if (filters?.status && filters.status !== "all") {
    query = query.eq("status", filters.status);
  }
  if (filters?.customerId) {
    query = query.eq("customer_id", filters.customerId);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Failed to fetch follow-ups: ${error.message}`);
  }
  return (data ?? []) as unknown as FollowUpView[];
}

export async function createFollowUp(
  ctx: AuthContext,
  input: z.infer<typeof createFollowUpSchema>
): Promise<FollowUpRow> {
  requirePermission(ctx, "crm", "create");
  const supabase = await createServerSupabaseClient();

  const { data: created, error } = await supabase
    .from("follow_ups")
    .insert({
      company_id: ctx.company.id,
      title: input.title,
      description: input.description || null,
      customer_id: input.customerId ?? null,
      lead_id: input.leadId ?? null,
      opportunity_id: input.opportunityId ?? null,
      assigned_to: input.assignedTo,
      due_at: input.dueAt,
      reminder_at: input.reminderAt ?? null,
      priority: input.priority,
      status: "pending",
      created_by: ctx.employee.id,
      updated_by: ctx.employee.id,
    })
    .select("*")
    .single<FollowUpRow>();

  if (error || !created) {
    throw new Error(
      `Failed to create follow-up: ${error?.message ?? "Unknown error"}`
    );
  }

  const supporters = Array.from(
    new Set(input.supportingEmployeeIds.filter((id) => id !== input.assignedTo))
  );
  if (supporters.length > 0) {
    await supabase.from("follow_up_supporters").insert(
      supporters.map((employee_id) => ({
        follow_up_id: created.id,
        employee_id,
      }))
    );
  }

  await Promise.all([
    input.assignedTo !== ctx.employee.id
      ? createNotification({
          companyId: ctx.company.id,
          recipientEmployeeId: input.assignedTo,
          type: "followup_assigned",
          title: `Follow-up Assigned: ${created.title}`,
          body: `${ctx.employee.full_name} scheduled a follow-up for ${new Date(
            created.due_at
          ).toLocaleDateString()}.`,
          entityType: "follow_up",
          entityId: created.id,
          actionUrl: "/crm/follow-ups",
        })
      : Promise.resolve(),
    logActivity(ctx, {
      action: "follow_up.created",
      summary: `Scheduled follow-up "${created.title}"`,
      entityType: "follow_up",
      entityId: created.id,
      customerId: created.customer_id,
    }),
  ]);

  return created;
}

export async function completeFollowUp(
  ctx: AuthContext,
  followUpId: string,
  status: "completed" | "pending" | "cancelled"
): Promise<void> {
  const supabase = await createServerSupabaseClient();
  const { data: existing } = await supabase
    .from("follow_ups")
    .select("*")
    .eq("id", followUpId)
    .eq("company_id", ctx.company.id)
    .is("deleted_at", null)
    .maybeSingle<FollowUpRow>();

  if (!existing) throw new NotFoundError("Follow-up");
  if (
    existing.assigned_to !== ctx.employee.id &&
    !hasPermission(ctx.permissions, "crm", "edit")
  ) {
    throw new PermissionError("crm", "edit");
  }

  await supabase
    .from("follow_ups")
    .update({
      status,
      completed_at: status === "completed" ? new Date().toISOString() : null,
      updated_by: ctx.employee.id,
    })
    .eq("id", followUpId)
    .eq("company_id", ctx.company.id);

  if (status === "completed") {
    await logActivity(ctx, {
      action: "follow_up.completed",
      summary: `Completed follow-up "${existing.title}"`,
      entityType: "follow_up",
      entityId: existing.id,
      customerId: existing.customer_id,
    });
  }
}

export async function snoozeFollowUp(
  ctx: AuthContext,
  followUpId: string,
  nextDueAt: string
): Promise<{ dueAt: string }> {
  const supabase = await createServerSupabaseClient();
  const { data: existing } = await supabase
    .from("follow_ups")
    .select("*")
    .eq("id", followUpId)
    .eq("company_id", ctx.company.id)
    .is("deleted_at", null)
    .maybeSingle<FollowUpRow>();

  if (!existing) throw new NotFoundError("Follow-up");
  if (
    existing.assigned_to !== ctx.employee.id &&
    !hasPermission(ctx.permissions, "crm", "edit")
  ) {
    throw new PermissionError("crm", "edit");
  }

  const { error } = await supabase
    .from("follow_ups")
    .update({
      due_at: nextDueAt,
      status: "pending",
      completed_at: null,
      updated_by: ctx.employee.id,
    })
    .eq("id", followUpId)
    .eq("company_id", ctx.company.id);

  if (error) {
    throw new Error(`Failed to snooze follow-up: ${error.message}`);
  }

  await logActivity(ctx, {
    action: "follow_up.snoozed",
    summary: `Snoozed follow-up "${existing.title}" to ${new Date(nextDueAt).toLocaleDateString()}`,
    entityType: "follow_up",
    entityId: existing.id,
    customerId: existing.customer_id,
  });

  return { dueAt: nextDueAt };
}

export async function getCrmDashboardData(
  ctx: AuthContext,
  filters?: { employeeId?: string; days?: number }
) {
  requirePermission(ctx, "crm", "view");
  const supabase = await createServerSupabaseClient();

  const days = filters?.days ?? 30;
  const sinceIso = new Date(
    Date.now() - days * 24 * 60 * 60 * 1000
  ).toISOString();

  const [leadsRes, oppsRes, followUpsRes, interactionsRes, meetingsRes] =
    await Promise.all([
      supabase
        .from("leads")
        .select("id, status_code, source_code, assigned_to, created_at")
        .eq("company_id", ctx.company.id)
        .is("deleted_at", null)
        .gte("created_at", sinceIso),
      supabase
        .from("sales_opportunities")
        .select("id, stage_code, estimated_value, owner_id, created_at")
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
        .eq("company_id", ctx.company.id)
        .gte("occurred_at", sinceIso),
      supabase
        .from("calendar_events")
        .select("id, category_code, status, start_at, primary_employee_id")
        .eq("company_id", ctx.company.id)
        .is("deleted_at", null)
        .gte("start_at", sinceIso),
    ]);

  const filterByEmp =
    filters?.employeeId && filters.employeeId !== "all"
      ? filters.employeeId
      : null;

  const metrics = computeCrmMetrics({
    leads: (leadsRes.data ?? []).filter(
      (l) => !filterByEmp || l.assigned_to === filterByEmp
    ),
    opportunities: (oppsRes.data ?? []).filter(
      (o) => !filterByEmp || o.owner_id === filterByEmp
    ),
    followUps: (followUpsRes.data ?? []).filter(
      (f) => !filterByEmp || f.assigned_to === filterByEmp
    ),
    interactions: (interactionsRes.data ?? []).filter(
      (i) => !filterByEmp || i.employee_id === filterByEmp
    ),
    meetings: (meetingsRes.data ?? []).filter(
      (m) => !filterByEmp || m.primary_employee_id === filterByEmp
    ),
    now: new Date(),
  });

  return metrics;
}

export async function wonDealHandoff(
  ctx: AuthContext,
  input: z.infer<typeof wonDealHandoffSchema>
): Promise<{
  machineId: string;
  machineCode: string;
  ticketId: string;
  ticketNumber: string;
}> {
  const supabase = await createServerSupabaseClient();
  const { data: opp } = await supabase
    .from("sales_opportunities")
    .select("*")
    .eq("id", input.opportunityId)
    .eq("company_id", ctx.company.id)
    .is("deleted_at", null)
    .maybeSingle<SalesOpportunityRow>();

  if (!opp) throw new NotFoundError("Sales opportunity");

  if (opp.stage_code !== "won") {
    await moveOpportunityStage(ctx, {
      opportunityId: opp.id,
      stageCode: "won",
    });
  }

  const resolvedCustomerId =
    opp.customer_id ?? (await ensureCustomerForWonOpportunity(ctx, opp));

  if (!resolvedCustomerId) {
    throw new ValidationError(
      "Link this opportunity to a Customer or Lead before scheduling installation."
    );
  }
  opp.customer_id = resolvedCustomerId;

  const today = new Date();
  const todayIso = today.toISOString().slice(0, 10);
  const warrantyEnd = new Date(today);
  warrantyEnd.setMonth(warrantyEnd.getMonth() + (input.warrantyMonths ?? 12));
  const warrantyEndIso =
    (input.warrantyMonths ?? 12) > 0 ? warrantyEnd.toISOString().slice(0, 10) : "";

  const machine = await createMachine(ctx, {
    customerId: opp.customer_id,
    productId: input.productId ?? null,
    brand: input.brand,
    modelName: input.modelName,
    serialNumber: input.serialNumber,
    purchaseDate: todayIso,
    installationDate: "",
    warrantyStartDate: todayIso,
    warrantyEndDate: warrantyEndIso,
    installationEngineerId: null,
    operationalStatus: "pending_install",
    notes: `Sold via Won Opportunity ${opp.opportunity_code} (${opp.title}).`,
  });

  const ticket = await createServiceTicket(ctx, {
    customerId: opp.customer_id,
    machineId: machine.id,
    machineSerialSnapshot: machine.serial_number ?? machine.machine_code,
    serviceCategoryCode: "installation",
    priority: opp.priority,
    problemDescription: `New machine installation & commissioning handoff for ${machine.model_name} (${machine.machine_code}) from opportunity ${opp.opportunity_code}.`,
    internalNotes: input.installationNotes,
    supportingEngineerIds: [],
  });

  await logInteraction(ctx, {
    customerId: opp.customer_id,
    leadId: opp.lead_id,
    opportunityId: opp.id,
    interactionType: "note",
    summary: `Sales → Service handoff: registered ${machine.machine_code} and opened ${ticket.ticket_number}`,
    details: input.installationNotes,
  });

  return {
    machineId: machine.id,
    machineCode: machine.machine_code,
    ticketId: ticket.id,
    ticketNumber: ticket.ticket_number,
  };
}

import crypto from "node:crypto";
import type { z } from "zod";
import type { AuthContext } from "@/core/auth/context";
import { requirePermission } from "@/core/auth/context";
import { hasPermission } from "@/core/auth/permissions";
import { logActivity } from "@/core/activity/activity-service";
import { writeAuditLog } from "@/core/audit/audit-service";
import { listEntityComments, type CommentWithAuthor } from "@/core/comments/comments-service";
import {
  createAdminSupabaseClient,
  createServerSupabaseClient,
} from "@/core/db/server";
import { generateNextScopedCode } from "@/core/db/code-generator";
import type {
  AttachmentRow,
  CustomerShareLinkRow,
  ServiceReportRow,
  ServiceTicketRow,
  ServiceVisitRow,
  VisitPartUsedRow,
} from "@/core/db/types";
import {
  ConflictError,
  NotFoundError,
  PermissionError,
} from "@/core/errors/app-error";
import { listEntityAttachments } from "@/core/files/storage-service";
import { createNotification } from "@/core/notifications/notification-service";
import {
  checkEmployeeConflicts,
  createCalendarEvent,
} from "@/modules/calendar/service";
import type { ScheduleConflict } from "@/modules/calendar/conflict-check";
import { listEmployees } from "@/modules/admin/service";
import {
  listDispatchAttendanceSnapshots,
  type DispatchAttendanceSnapshot,
} from "@/modules/attendance/service";
import { computeServiceMetrics } from "./analytics";
import { rankEngineerCandidates } from "./dispatch";
import { buildServiceReportPdf } from "./pdf-report";
import type {
  addVisitPartSchema,
  createShareLinkSchema,
  createTicketSchema,
  dispatchVisitSchema,
  generateReportSchema,
  updateVisitFieldSchema,
} from "./schemas";

export interface ServiceTicketView extends ServiceTicketRow {
  customer: {
    id: string;
    business_name: string;
    customer_code: string;
    primary_phone: string | null;
  } | null;
  contact: { id: string; full_name: string; phones: string[] } | null;
  location: {
    id: string;
    location_name: string;
    city: string;
    address_line1: string;
    lat?: number | null;
    lng?: number | null;
  } | null;
  machine: {
    id: string;
    machine_code: string;
    model_name: string;
    serial_number: string | null;
    product_id?: string | null;
    warranty_end_date?: string | null;
  } | null;
  primary_engineer: { id: string; full_name: string; designation: string } | null;
  supporters: Array<{ employee: { id: string; full_name: string } | null }>;
  visits_count?: number;
}

export interface ServiceVisitView extends ServiceVisitRow {
  lead_engineer: { id: string; full_name: string; designation: string } | null;
  engineers: Array<{ employee: { id: string; full_name: string } | null }>;
  parts_used: VisitPartUsedRow[];
  reports: ServiceReportRow[];
  ticket?: ServiceTicketView;
}

async function generateTicketNumber(companyId: string): Promise<string> {
  const supabase = await createServerSupabaseClient();
  const year = new Date().getFullYear();
  return generateNextScopedCode(supabase, {
    table: "service_tickets",
    column: "ticket_number",
    companyId,
    prefix: `TKT-${year}`,
    padLength: 4,
  });
}

export async function listServiceTickets(
  ctx: AuthContext,
  filters?: {
    status?: string;
    category?: string;
    priority?: string;
    engineerId?: string;
    customerId?: string;
  }
): Promise<ServiceTicketView[]> {
  requirePermission(ctx, "service", "view");
  const supabase = await createServerSupabaseClient();

  let query = supabase
    .from("service_tickets")
    .select(
      `
      *,
      customer:customers!service_tickets_customer_id_fkey (id, business_name, customer_code, primary_phone),
      contact:customer_contacts!service_tickets_contact_id_fkey (id, full_name, phones),
      location:customer_locations!service_tickets_location_id_fkey (id, location_name, city, address_line1, lat, lng),
      machine:machine_instances!service_tickets_machine_id_fkey (id, machine_code, model_name, serial_number, product_id, warranty_end_date),
      primary_engineer:employees!service_tickets_primary_engineer_id_fkey (id, full_name, designation),
      supporters:ticket_supporters (
        employee:employees!ticket_supporters_employee_id_fkey (id, full_name)
      )
    `
    )
    .eq("company_id", ctx.company.id)
    .is("deleted_at", null)
    .order("reported_at", { ascending: false });

  if (filters?.status && filters.status !== "all") {
    query = query.eq("status_code", filters.status);
  }
  if (filters?.category && filters.category !== "all") {
    query = query.eq("service_category_code", filters.category);
  }
  if (filters?.priority && filters.priority !== "all") {
    query = query.eq("priority", filters.priority);
  }
  if (filters?.engineerId && filters.engineerId !== "all") {
    query = query.eq("primary_engineer_id", filters.engineerId);
  }
  if (filters?.customerId) {
    query = query.eq("customer_id", filters.customerId);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Failed to fetch service tickets: ${error.message}`);
  }
  return (data ?? []) as unknown as ServiceTicketView[];
}

export async function getServiceTicketDetail(
  ctx: AuthContext,
  ticketId: string
): Promise<{
  ticket: ServiceTicketView;
  visits: ServiceVisitView[];
  attachments: Array<AttachmentRow & { signedUrl: string | null }>;
  comments: CommentWithAuthor[];
}> {
  requirePermission(ctx, "service", "view");
  const supabase = await createServerSupabaseClient();

  const { data: ticket, error } = await supabase
    .from("service_tickets")
    .select(
      `
      *,
      customer:customers!service_tickets_customer_id_fkey (id, business_name, customer_code, primary_phone),
      contact:customer_contacts!service_tickets_contact_id_fkey (id, full_name, phones),
      location:customer_locations!service_tickets_location_id_fkey (id, location_name, city, address_line1, lat, lng),
      machine:machine_instances!service_tickets_machine_id_fkey (id, machine_code, model_name, serial_number, product_id, warranty_end_date),
      primary_engineer:employees!service_tickets_primary_engineer_id_fkey (id, full_name, designation),
      supporters:ticket_supporters (
        employee:employees!ticket_supporters_employee_id_fkey (id, full_name)
      )
    `
    )
    .eq("id", ticketId)
    .eq("company_id", ctx.company.id)
    .is("deleted_at", null)
    .maybeSingle();

  if (error || !ticket) throw new NotFoundError("Service ticket");

  const [visitsRes, attachments, comments] = await Promise.all([
    supabase
      .from("service_visits")
      .select(
        `
        *,
        lead_engineer:employees!service_visits_lead_engineer_id_fkey (id, full_name, designation),
        engineers:visit_engineers (
          employee:employees!visit_engineers_employee_id_fkey (id, full_name)
        ),
        parts_used:visit_parts_used (*),
        reports:service_reports (*)
      `
      )
      .eq("company_id", ctx.company.id)
      .eq("ticket_id", ticketId)
      .order("visit_number", { ascending: true }),
    listEntityAttachments(ctx.company.id, "service_ticket", ticketId),
    listEntityComments(ctx.company.id, "service_ticket", ticketId),
  ]);

  return {
    ticket: ticket as unknown as ServiceTicketView,
    visits: (visitsRes.data ?? []) as unknown as ServiceVisitView[],
    attachments,
    comments,
  };
}

export async function createServiceTicket(
  ctx: AuthContext,
  input: z.infer<typeof createTicketSchema>
): Promise<ServiceTicketRow> {
  requirePermission(ctx, "service", "create");
  const supabase = await createServerSupabaseClient();
  const ticketNumber = await generateTicketNumber(ctx.company.id);

  let serialSnapshot = input.machineSerialSnapshot || null;
  if (input.machineId && !serialSnapshot) {
    const { data: machine } = await supabase
      .from("machine_instances")
      .select("serial_number")
      .eq("id", input.machineId)
      .maybeSingle();
    serialSnapshot = machine?.serial_number ?? null;
  }

  const { data: created, error } = await supabase
    .from("service_tickets")
    .insert({
      company_id: ctx.company.id,
      ticket_number: ticketNumber,
      customer_id: input.customerId,
      contact_id: input.contactId ?? null,
      location_id: input.locationId ?? null,
      machine_id: input.machineId ?? null,
      machine_serial_snapshot: serialSnapshot,
      service_category_code: input.serviceCategoryCode,
      priority: input.priority,
      status_code: "pending_assignment",
      problem_description: input.problemDescription,
      internal_notes: input.internalNotes || null,
      created_by: ctx.employee.id,
      updated_by: ctx.employee.id,
    })
    .select("*")
    .single<ServiceTicketRow>();

  if (error || !created) {
    throw new Error(
      `Failed to create service ticket: ${error?.message ?? "Unknown error"}`
    );
  }

  if (input.supportingEngineerIds.length > 0) {
    await supabase.from("ticket_supporters").insert(
      Array.from(new Set(input.supportingEngineerIds)).map((employee_id) => ({
        ticket_id: created.id,
        employee_id,
      }))
    );
  }

  await Promise.all([
    logActivity(ctx, {
      action: "service_ticket.created",
      summary: `Opened service ticket ${created.ticket_number} (${created.service_category_code})`,
      entityType: "service_ticket",
      entityId: created.id,
      customerId: created.customer_id,
    }),
    writeAuditLog(ctx, {
      action: "service_ticket.created",
      entityType: "service_ticket",
      entityId: created.id,
      newValues: {
        ticket_number: created.ticket_number,
        category: created.service_category_code,
        priority: created.priority,
      },
    }),
  ]);

  return created;
}

export async function getDispatchSuggestions(
  ctx: AuthContext,
  input: {
    ticketId: string;
    scheduledStartAt: string;
    scheduledEndAt: string;
  }
) {
  requirePermission(ctx, "service", "view");
  const supabase = await createServerSupabaseClient();

  const [{ data: ticket }, allEmployees, openTicketsRes, attendanceRes] =
    await Promise.all([
      supabase
        .from("service_tickets")
        .select(
          `
          id, customer_id, service_category_code, machine_serial_snapshot,
          location:customer_locations!service_tickets_location_id_fkey (lat, lng)
        `
        )
        .eq("id", input.ticketId)
        .eq("company_id", ctx.company.id)
        .maybeSingle(),
      listEmployees(ctx.company.id),
      supabase
        .from("service_tickets")
        .select("primary_engineer_id")
        .eq("company_id", ctx.company.id)
        .is("deleted_at", null)
        .not("status_code", "in", '("resolved","closed")'),
      listDispatchAttendanceSnapshots(ctx).catch(() => ({
        todayDate: "",
        snapshotsByEmployee: {} as Record<string, DispatchAttendanceSnapshot>,
      })),
    ]);

  if (!ticket) throw new NotFoundError("Service ticket");

  const ticketLoc = (
    ticket as unknown as {
      customer_id: string;
      service_category_code: string;
      machine_serial_snapshot: string | null;
      location: { lat: number | null; lng: number | null } | null;
    }
  ).location;

  let targetSite: { lat: number; lng: number } | null =
    ticketLoc?.lat !== null &&
    ticketLoc?.lat !== undefined &&
    ticketLoc?.lng !== null &&
    ticketLoc?.lng !== undefined
      ? { lat: ticketLoc.lat, lng: ticketLoc.lng }
      : null;

  if (!targetSite) {
    const customerId = (ticket as unknown as { customer_id: string }).customer_id;
    const { data: fallbackLoc } = await supabase
      .from("customer_locations")
      .select("lat, lng")
      .eq("company_id", ctx.company.id)
      .eq("customer_id", customerId)
      .is("deleted_at", null)
      .not("lat", "is", null)
      .not("lng", "is", null)
      .order("is_primary", { ascending: false })
      .limit(1)
      .maybeSingle<{ lat: number | null; lng: number | null }>();

    if (
      fallbackLoc?.lat !== null &&
      fallbackLoc?.lat !== undefined &&
      fallbackLoc?.lng !== null &&
      fallbackLoc?.lng !== undefined
    ) {
      targetSite = { lat: fallbackLoc.lat, lng: fallbackLoc.lng };
    }
  }

  const engineers = allEmployees.filter(
    (e) =>
      e.is_field_eligible ||
      e.roles.some((r) =>
        ["field_engineer", "head_engineer"].includes(r.code)
      )
  );

  const conflicts = await checkEmployeeConflicts(ctx, {
    employeeIds: engineers.map((e) => e.id),
    startAt: input.scheduledStartAt,
    endAt: input.scheduledEndAt,
  });

  const conflictsByEmp = new Map<string, ScheduleConflict[]>();
  for (const c of conflicts) {
    const list = conflictsByEmp.get(c.employeeId) ?? [];
    list.push(c);
    conflictsByEmp.set(c.employeeId, list);
  }

  const openLoadMap = new Map<string, number>();
  for (const row of openTicketsRes.data ?? []) {
    if (row.primary_engineer_id) {
      openLoadMap.set(
        row.primary_engineer_id,
        (openLoadMap.get(row.primary_engineer_id) ?? 0) + 1
      );
    }
  }

  return rankEngineerCandidates({
    candidates: engineers.map((e) => {
      const snap = attendanceRes.snapshotsByEmployee[e.id];
      return {
        id: e.id,
        fullName: e.full_name,
        designation: e.designation,
        isFieldEligible: e.is_field_eligible,
        capabilityCodes: e.capabilities.map((c) => c.code),
        openTicketsCount: openLoadMap.get(e.id) ?? 0,
        attendanceStatus: snap?.state ?? null,
        isFieldDuty: snap?.isFieldDuty ?? false,
        latestCheckpoint: snap?.latestCheckpoint ?? null,
      };
    }),
    serviceCategoryCode: ticket.service_category_code,
    machineText: ticket.machine_serial_snapshot ?? "",
    conflictsByEmployee: conflictsByEmp,
    targetSite,
  });
}

export async function dispatchServiceVisit(
  ctx: AuthContext,
  input: z.infer<typeof dispatchVisitSchema>
): Promise<ServiceVisitRow> {
  requirePermission(ctx, "service", "assign");
  const supabase = await createServerSupabaseClient();

  const { data: ticket } = await supabase
    .from("service_tickets")
    .select(
      `
      *,
      customer:customers!service_tickets_customer_id_fkey (business_name),
      location:customer_locations!service_tickets_location_id_fkey (location_name, city, address_line1)
    `
    )
    .eq("id", input.ticketId)
    .eq("company_id", ctx.company.id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!ticket) throw new NotFoundError("Service ticket");

  const supporterIds = Array.from(
    new Set(
      input.supportingEngineerIds.filter((id) => id !== input.leadEngineerId)
    )
  );
  const allEngineers = [input.leadEngineerId, ...supporterIds];

  // Enforce conflict check unless authorized override reason provided
  const conflicts = await checkEmployeeConflicts(ctx, {
    employeeIds: allEngineers,
    startAt: input.scheduledStartAt,
    endAt: input.scheduledEndAt,
  });
  if (conflicts.length > 0 && !input.conflictOverrideReason?.trim()) {
    throw new ConflictError(
      `Schedule conflict for ${conflicts.map((c) => c.employeeName).join(", ")}.`,
      { conflicts }
    );
  }
  if (
    conflicts.length > 0 &&
    !hasPermission(ctx.permissions, "calendar", "override_conflict")
  ) {
    throw new PermissionError("calendar", "override_conflict");
  }

  // Determine next visit_number
  const { data: existingVisits } = await supabase
    .from("service_visits")
    .select("visit_number")
    .eq("ticket_id", ticket.id)
    .order("visit_number", { ascending: false })
    .limit(1);

  const nextVisitNumber = ((existingVisits?.[0]?.visit_number as number) ?? 0) + 1;
  const nowIso = new Date().toISOString();

  const { data: visit, error } = await supabase
    .from("service_visits")
    .insert({
      company_id: ctx.company.id,
      ticket_id: ticket.id,
      visit_number: nextVisitNumber,
      lead_engineer_id: input.leadEngineerId,
      visit_status: "scheduled",
      assigned_at: nowIso,
      scheduled_start_at: input.scheduledStartAt,
      scheduled_end_at: input.scheduledEndAt,
      created_by: ctx.employee.id,
      updated_by: ctx.employee.id,
    })
    .select("*")
    .single<ServiceVisitRow>();

  if (error || !visit) {
    throw new Error(`Failed to schedule service visit: ${error?.message ?? "Unknown error"}`);
  }

  await supabase.from("visit_engineers").insert([
    { visit_id: visit.id, employee_id: input.leadEngineerId },
    ...supporterIds.map((employee_id) => ({ visit_id: visit.id, employee_id })),
  ]);

  // Update ticket assignment & status
  await supabase
    .from("service_tickets")
    .update({
      primary_engineer_id: input.leadEngineerId,
      assigned_at: ticket.assigned_at ?? nowIso,
      scheduled_at: input.scheduledStartAt,
      priority: input.priority ?? ticket.priority,
      status_code: "scheduled",
      updated_by: ctx.employee.id,
    })
    .eq("id", ticket.id);

  // Create unified Calendar Event linked to ticket & visit
  const custName =
    (ticket.customer as { business_name?: string } | null)?.business_name ??
    "Customer";
  const loc = ticket.location as {
    location_name?: string;
    city?: string;
    address_line1?: string;
  } | null;
  const locationText = loc
    ? [loc.location_name, loc.address_line1, loc.city].filter(Boolean).join(", ")
    : "";

  const eventCategory =
    ticket.service_category_code === "installation" ||
    ticket.service_category_code === "commissioning"
      ? "installation"
      : ticket.service_category_code === "maintenance"
        ? "maintenance_visit"
        : "service_call";

  await createCalendarEvent(ctx, {
    title: `${ticket.ticket_number} · ${custName} (Visit #${nextVisitNumber})`,
    categoryCode: eventCategory,
    moduleSource: "service",
    description: ticket.problem_description,
    customerId: ticket.customer_id,
    serviceTicketId: ticket.id,
    serviceVisitId: visit.id,
    locationText,
    startAt: input.scheduledStartAt,
    endAt: input.scheduledEndAt,
    primaryEmployeeId: input.leadEngineerId,
    supportingEmployeeIds: supporterIds,
    priority: input.priority ?? ticket.priority,
    reminderMinutes: 60,
    conflictOverrideReason: input.conflictOverrideReason ?? "",
  });

  // Notify engineers
  await Promise.all([
    ...allEngineers.map((empId) =>
      createNotification({
        companyId: ctx.company.id,
        recipientEmployeeId: empId,
        type: "service_assigned",
        title: `Service Assigned: ${ticket.ticket_number}`,
        body: `Scheduled at ${custName} for ${new Date(
          input.scheduledStartAt
        ).toLocaleString()}.`,
        entityType: "service_ticket",
        entityId: ticket.id,
        actionUrl: `/service/my-day?visit=${visit.id}`,
      })
    ),
    logActivity(ctx, {
      action: "service_visit.dispatched",
      summary: `Scheduled Visit #${nextVisitNumber} for ${ticket.ticket_number}`,
      entityType: "service_ticket",
      entityId: ticket.id,
      customerId: ticket.customer_id,
    }),
  ]);

  return visit;
}

export async function rescheduleServiceVisit(
  ctx: AuthContext,
  input: {
    visitId: string;
    leadEngineerId: string;
    supportingEngineerIds: string[];
    scheduledStartAt: string;
    scheduledEndAt: string;
    conflictOverrideReason?: string;
  }
): Promise<ServiceVisitRow> {
  requirePermission(ctx, "service", "assign");
  const supabase = await createServerSupabaseClient();

  const { data: visit } = await supabase
    .from("service_visits")
    .select("*, ticket:service_tickets!service_visits_ticket_id_fkey (id, ticket_number, customer_id)")
    .eq("id", input.visitId)
    .eq("company_id", ctx.company.id)
    .maybeSingle<ServiceVisitRow & { ticket: { id: string; ticket_number: string; customer_id: string } | null }>();

  if (!visit) throw new NotFoundError("Service visit");

  const supporterIds = Array.from(
    new Set(
      input.supportingEngineerIds.filter((id) => id !== input.leadEngineerId)
    )
  );
  const allEngineers = [input.leadEngineerId, ...supporterIds];

  const { data: linkedEvent } = await supabase
    .from("calendar_events")
    .select("id")
    .eq("company_id", ctx.company.id)
    .eq("service_visit_id", visit.id)
    .is("deleted_at", null)
    .maybeSingle();

  const conflicts = await checkEmployeeConflicts(ctx, {
    employeeIds: allEngineers,
    startAt: input.scheduledStartAt,
    endAt: input.scheduledEndAt,
    excludeEventId: linkedEvent?.id,
  });
  if (conflicts.length > 0 && !input.conflictOverrideReason?.trim()) {
    throw new ConflictError(
      `Schedule conflict for ${conflicts.map((c) => c.employeeName).join(", ")}.`,
      { conflicts }
    );
  }
  if (
    conflicts.length > 0 &&
    !hasPermission(ctx.permissions, "calendar", "override_conflict")
  ) {
    throw new PermissionError("calendar", "override_conflict");
  }

  const { data: updated, error } = await supabase
    .from("service_visits")
    .update({
      lead_engineer_id: input.leadEngineerId,
      scheduled_start_at: input.scheduledStartAt,
      scheduled_end_at: input.scheduledEndAt,
      updated_by: ctx.employee.id,
    })
    .eq("company_id", ctx.company.id)
    .eq("id", visit.id)
    .select("*")
    .single<ServiceVisitRow>();

  if (error || !updated) {
    throw new Error(`Failed to reschedule visit: ${error?.message ?? "Unknown error"}`);
  }

  await supabase.from("visit_engineers").delete().eq("visit_id", visit.id);
  await supabase.from("visit_engineers").insert([
    { visit_id: visit.id, employee_id: input.leadEngineerId },
    ...supporterIds.map((employee_id) => ({ visit_id: visit.id, employee_id })),
  ]);

  await supabase
    .from("service_tickets")
    .update({
      primary_engineer_id: input.leadEngineerId,
      scheduled_at: input.scheduledStartAt,
      updated_by: ctx.employee.id,
    })
    .eq("company_id", ctx.company.id)
    .eq("id", visit.ticket_id);

  if (linkedEvent) {
    await supabase
      .from("calendar_events")
      .update({
        primary_employee_id: input.leadEngineerId,
        start_at: input.scheduledStartAt,
        end_at: input.scheduledEndAt,
        conflict_override_reason: input.conflictOverrideReason?.trim() || null,
        updated_by: ctx.employee.id,
      })
      .eq("company_id", ctx.company.id)
      .eq("id", linkedEvent.id);

    await supabase.from("event_participants").delete().eq("event_id", linkedEvent.id);
    await supabase.from("event_participants").insert([
      {
        event_id: linkedEvent.id,
        employee_id: input.leadEngineerId,
        role_type: "primary",
        invite_status: "accepted",
        responded_at: new Date().toISOString(),
      },
      ...supporterIds.map((employee_id) => ({
        event_id: linkedEvent.id,
        employee_id,
        role_type: "supporting",
        invite_status: "pending",
      })),
    ]);
  }

  await Promise.all([
    logActivity(ctx, {
      action: "service_visit.rescheduled",
      summary: `Reassigned / rescheduled Visit #${visit.visit_number} for ${visit.ticket?.ticket_number ?? "ticket"}`,
      entityType: "service_ticket",
      entityId: visit.ticket_id,
      customerId: visit.ticket?.customer_id ?? null,
    }),
    writeAuditLog(ctx, {
      action: "service_visit.rescheduled",
      entityType: "service_visit",
      entityId: visit.id,
      newValues: {
        lead_engineer_id: input.leadEngineerId,
        scheduled_start_at: input.scheduledStartAt,
        scheduled_end_at: input.scheduledEndAt,
      },
    }),
  ]);

  return updated;
}

export async function listEngineerVisits(
  ctx: AuthContext,
  options?: { engineerId?: string; includeCompleted?: boolean }
): Promise<ServiceVisitView[]> {
  requirePermission(ctx, "service", "view");
  const supabase = await createServerSupabaseClient();

  let query = supabase
    .from("service_visits")
    .select(
      `
      *,
      lead_engineer:employees!service_visits_lead_engineer_id_fkey (id, full_name, designation),
      engineers:visit_engineers (
        employee:employees!visit_engineers_employee_id_fkey (id, full_name)
      ),
      parts_used:visit_parts_used (*),
      reports:service_reports (*),
      ticket:service_tickets!service_visits_ticket_id_fkey (
        *,
        customer:customers!service_tickets_customer_id_fkey (id, business_name, customer_code, primary_phone),
        contact:customer_contacts!service_tickets_contact_id_fkey (id, full_name, phones),
        location:customer_locations!service_tickets_location_id_fkey (id, location_name, city, address_line1, lat, lng),
        machine:machine_instances!service_tickets_machine_id_fkey (id, machine_code, model_name, serial_number, product_id, warranty_end_date)
      )
    `
    )
    .eq("company_id", ctx.company.id)
    .order("scheduled_start_at", { ascending: true });

  if (!options?.includeCompleted) {
    query = query.neq("visit_status", "cancelled");
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Failed to load service visits: ${error.message}`);
  }

  let visits = (data ?? []) as unknown as ServiceVisitView[];
  if (options?.engineerId) {
    visits = visits.filter(
      (v) =>
        v.lead_engineer_id === options.engineerId ||
        v.engineers.some((e) => e.employee?.id === options.engineerId)
    );
  }
  return visits;
}

export async function updateVisitFieldProgress(
  ctx: AuthContext,
  input: z.infer<typeof updateVisitFieldSchema>
): Promise<ServiceVisitRow> {
  const supabase = await createServerSupabaseClient();

  const { data: visit } = await supabase
    .from("service_visits")
    .select("*, ticket:service_tickets(*)")
    .eq("id", input.visitId)
    .eq("company_id", ctx.company.id)
    .maybeSingle();

  if (!visit) throw new NotFoundError("Service visit");

  if (
    visit.lead_engineer_id !== ctx.employee.id &&
    !hasPermission(ctx.permissions, "service", "edit")
  ) {
    throw new PermissionError("service", "edit");
  }

  // Idempotency guard for offline mobile retries
  if (input.clientSyncId && visit.client_sync_id === input.clientSyncId) {
    return visit as unknown as ServiceVisitRow;
  }

  const nowIso = new Date().toISOString();
  const ticket = visit.ticket as ServiceTicketRow;

  const actualArrivalAt =
    input.visitStatus === "arrived" && !visit.actual_arrival_at
      ? nowIso
      : visit.actual_arrival_at;
  const serviceStartAt =
    input.visitStatus === "in_progress" && !visit.service_start_at
      ? nowIso
      : visit.service_start_at;
  const serviceEndAt =
    ["completed", "waiting_parts", "escalated"].includes(input.visitStatus) &&
    !visit.service_end_at
      ? nowIso
      : visit.service_end_at;

  const { data: updated, error } = await supabase
    .from("service_visits")
    .update({
      visit_status: input.visitStatus,
      actual_arrival_at: actualArrivalAt,
      service_start_at: serviceStartAt,
      service_end_at: serviceEndAt,
      diagnosis: input.diagnosis ?? visit.diagnosis,
      work_performed: input.workPerformed ?? visit.work_performed,
      technical_findings: input.technicalFindings ?? visit.technical_findings,
      engineer_notes: input.engineerNotes ?? visit.engineer_notes,
      customer_feedback: input.customerFeedback ?? visit.customer_feedback,
      customer_confirmed: input.customerConfirmed ?? visit.customer_confirmed,
      customer_acknowledged_by:
        input.customerAcknowledgedBy ?? visit.customer_acknowledged_by,
      customer_acknowledged_at:
        input.customerConfirmed && !visit.customer_acknowledged_at
          ? nowIso
          : visit.customer_acknowledged_at,
      customer_signature_data_url:
        input.customerSignatureDataUrl ?? visit.customer_signature_data_url,
      client_sync_id: input.clientSyncId ?? visit.client_sync_id,
      updated_by: ctx.employee.id,
    })
    .eq("id", visit.id)
    .select("*")
    .single<ServiceVisitRow>();

  if (error || !updated) {
    throw new Error(`Failed to update visit: ${error?.message ?? "Unknown error"}`);
  }

  // Synchronize parent ticket status & SLA timestamps
  const ticketPatch: Record<string, unknown> = { updated_by: ctx.employee.id };
  if (input.visitStatus === "arrived" && !ticket.first_response_at) {
    ticketPatch.first_response_at = nowIso;
  }
  if (input.visitStatus === "in_progress") {
    ticketPatch.status_code = "in_progress";
    ticketPatch.resolved_at = null;
  } else if (input.visitStatus === "waiting_parts") {
    ticketPatch.status_code = "waiting_parts";
    ticketPatch.resolved_at = null;
  } else if (input.visitStatus === "escalated") {
    ticketPatch.status_code = "escalated";
    ticketPatch.resolved_at = null;
  } else if (input.visitStatus === "completed") {
    ticketPatch.status_code = "resolved";
    ticketPatch.resolved_at = ticket.resolved_at ?? nowIso;
  }

  await supabase
    .from("service_tickets")
    .update(ticketPatch)
    .eq("id", ticket.id);

  // Sync linked Central Calendar service event status on completion/cancellation
  if (input.visitStatus === "completed" || input.visitStatus === "cancelled") {
    await supabase
      .from("calendar_events")
      .update({
        status: input.visitStatus,
        updated_by: ctx.employee.id,
      })
      .eq("company_id", ctx.company.id)
      .eq("service_ticket_id", ticket.id)
      .eq("module_source", "service")
      .eq("status", "scheduled");
  }

  await logActivity(ctx, {
    action: `service_visit.${input.visitStatus}`,
    summary: `Visit #${visit.visit_number} for ${ticket.ticket_number} → ${input.visitStatus.replace(
      "_",
      " "
    )}`,
    entityType: "service_ticket",
    entityId: ticket.id,
    customerId: ticket.customer_id,
  });

  return updated;
}

export async function addVisitPartUsed(
  ctx: AuthContext,
  input: z.infer<typeof addVisitPartSchema>
): Promise<VisitPartUsedRow> {
  requirePermission(ctx, "service", "edit");
  const supabase = await createServerSupabaseClient();

  const { data: visit } = await supabase
    .from("service_visits")
    .select("id")
    .eq("id", input.visitId)
    .eq("company_id", ctx.company.id)
    .maybeSingle();

  if (!visit) {
    throw new NotFoundError("Service visit");
  }

  if (input.clientSyncId) {
    const { data: existingSynced } = await supabase
      .from("visit_parts_used")
      .select("*")
      .eq("company_id", ctx.company.id)
      .eq("client_sync_id", input.clientSyncId)
      .maybeSingle<VisitPartUsedRow>();
    if (existingSynced) {
      return existingSynced;
    }
  }

  const { data, error } = await supabase
    .from("visit_parts_used")
    .insert({
      company_id: ctx.company.id,
      visit_id: input.visitId,
      product_id: input.productId ?? null,
      part_name: input.partName,
      part_number: input.partNumber || null,
      quantity: input.quantity,
      notes: input.notes || null,
      ...(input.clientSyncId ? { client_sync_id: input.clientSyncId } : {}),
    })
    .select("*")
    .single<VisitPartUsedRow>();

  if (error || !data) {
    throw new Error(`Failed to add part used: ${error?.message ?? "Unknown error"}`);
  }

  return data;
}

export async function generateAndArchiveServiceReport(
  ctx: AuthContext,
  input: z.infer<typeof generateReportSchema>
): Promise<{ report: ServiceReportRow; pdfBytes: Uint8Array }> {
  requirePermission(ctx, "service", "edit");
  const supabase = await createServerSupabaseClient();

  const { data: visit } = await supabase
    .from("service_visits")
    .select(
      `
      *,
      lead_engineer:employees!service_visits_lead_engineer_id_fkey (id, full_name, designation),
      parts_used:visit_parts_used (*),
      ticket:service_tickets!service_visits_ticket_id_fkey (
        *,
        customer:customers!service_tickets_customer_id_fkey (id, business_name),
        contact:customer_contacts!service_tickets_contact_id_fkey (full_name),
        location:customer_locations!service_tickets_location_id_fkey (location_name, address_line1, city),
        machine:machine_instances!service_tickets_machine_id_fkey (brand, model_name, serial_number)
      )
    `
    )
    .eq("id", input.visitId)
    .eq("company_id", ctx.company.id)
    .maybeSingle();

  if (!visit) throw new NotFoundError("Service visit");

  const ticket = visit.ticket as unknown as ServiceTicketRow & {
    customer: { id: string; business_name: string } | null;
    contact: { full_name: string } | null;
    location: { location_name: string; address_line1: string; city: string } | null;
    machine: { brand: string; model_name: string; serial_number: string | null } | null;
  };
  const eng = visit.lead_engineer as { full_name: string; designation: string } | null;
  const parts = (visit.parts_used ?? []) as VisitPartUsedRow[];

  const reportNumber = await generateNextScopedCode(supabase, {
    table: "service_reports",
    column: "report_number",
    companyId: ctx.company.id,
    prefix: `SR-${new Date().getFullYear()}`,
    padLength: 4,
  });

  const locStr = ticket.location
    ? [ticket.location.location_name, ticket.location.address_line1, ticket.location.city]
        .filter(Boolean)
        .join(", ")
    : "Customer Site";

  const companyContactParts = [
    ctx.company.contact_email,
    ctx.company.contact_phone,
    ctx.company.address,
  ].filter(Boolean);

  const pdfBytes = await buildServiceReportPdf({
    companyName: ctx.company.name,
    companyContactLine: companyContactParts.join("  |  "),
    reportNumber,
    ticketNumber: ticket.ticket_number,
    visitNumber: visit.visit_number,
    generatedAt: new Date().toLocaleString("en-IN", { timeZone: ctx.company.timezone }),
    customerName: ticket.customer?.business_name ?? "Customer",
    customerLocation: locStr,
    contactPerson: ticket.contact?.full_name ?? "—",
    machineLabel: ticket.machine
      ? `${ticket.machine.brand} ${ticket.machine.model_name}`.trim()
      : "Unlinked Machine",
    serialNumber:
      ticket.machine?.serial_number ?? ticket.machine_serial_snapshot ?? "—",
    serviceCategory: ticket.service_category_code.replace(/_/g, " "),
    engineerName: eng?.full_name ?? ctx.employee.full_name,
    engineerDesignation: eng?.designation ?? "Service Engineer",
    scheduledAt: new Date(visit.scheduled_start_at).toLocaleString("en-IN", {
      timeZone: ctx.company.timezone,
    }),
    arrivalAt: visit.actual_arrival_at
      ? new Date(visit.actual_arrival_at).toLocaleString("en-IN", {
          timeZone: ctx.company.timezone,
        })
      : "—",
    serviceStartAt: visit.service_start_at
      ? new Date(visit.service_start_at).toLocaleString("en-IN", {
          timeZone: ctx.company.timezone,
        })
      : "—",
    serviceEndAt: visit.service_end_at
      ? new Date(visit.service_end_at).toLocaleString("en-IN", {
          timeZone: ctx.company.timezone,
        })
      : "—",
    reportedProblem: ticket.problem_description,
    diagnosis: visit.diagnosis ?? "—",
    technicalFindings: visit.technical_findings ?? "—",
    workPerformed: visit.work_performed ?? "—",
    partsUsed: parts.map((p) => ({
      partName: p.part_name,
      partNumber: p.part_number ?? "",
      quantity: Number(p.quantity),
    })),
    resolutionStatus: input.resolutionStatus,
    recommendations: input.recommendations,
    customerAcknowledgedBy: visit.customer_acknowledged_by ?? "",
    customerFeedback: visit.customer_feedback ?? "",
    customerSignatureDataUrl: visit.customer_signature_data_url ?? "",
  });

  const storagePath = `${ctx.company.id}/service_ticket/${ticket.id}/${reportNumber}.pdf`;
  let storedPath: string | null = null;

  try {
    const admin = createAdminSupabaseClient();
    const { error: uploadErr } = await admin.storage
      .from("company-attachments")
      .upload(storagePath, pdfBytes, {
        contentType: "application/pdf",
        upsert: true,
      });
    if (!uploadErr) {
      storedPath = storagePath;
    }
  } catch {
    // If SUPABASE_SECRET_KEY is not set in local dev, fallback to user-scoped upload
    const { error: userUploadErr } = await supabase.storage
      .from("company-attachments")
      .upload(storagePath, pdfBytes, {
        contentType: "application/pdf",
        upsert: true,
      });
    if (!userUploadErr) storedPath = storagePath;
  }

  const { data: report, error: repErr } = await supabase
    .from("service_reports")
    .insert({
      company_id: ctx.company.id,
      ticket_id: ticket.id,
      visit_id: visit.id,
      report_number: reportNumber,
      resolution_status: input.resolutionStatus,
      recommendations: input.recommendations || null,
      pdf_storage_path: storedPath,
      generated_by: ctx.employee.id,
    })
    .select("*")
    .single<ServiceReportRow>();

  if (repErr || !report) {
    throw new Error(`Failed to save service report: ${repErr?.message ?? "Unknown error"}`);
  }

  if (storedPath) {
    await supabase.from("attachments").insert([
      {
        company_id: ctx.company.id,
        entity_type: "service_ticket",
        entity_id: ticket.id,
        bucket_name: "company-attachments",
        storage_path: storedPath,
        file_name: `${reportNumber}.pdf`,
        mime_type: "application/pdf",
        size_bytes: pdfBytes.byteLength,
        uploaded_by: ctx.employee.id,
      },
      {
        company_id: ctx.company.id,
        entity_type: "customer",
        entity_id: ticket.customer_id,
        bucket_name: "company-attachments",
        storage_path: storedPath,
        file_name: `${reportNumber}_${ticket.ticket_number}.pdf`,
        mime_type: "application/pdf",
        size_bytes: pdfBytes.byteLength,
        uploaded_by: ctx.employee.id,
      },
    ]);
  }

  await logActivity(ctx, {
    action: "service_report.generated",
    summary: `Generated Service Report ${reportNumber} for ${ticket.ticket_number}`,
    entityType: "service_ticket",
    entityId: ticket.id,
    customerId: ticket.customer_id,
  });

  return { report, pdfBytes };
}

export async function getServiceDashboardData(ctx: AuthContext) {
  requirePermission(ctx, "service", "view");
  const supabase = await createServerSupabaseClient();

  const [ticketsRes, visitsRes] = await Promise.all([
    supabase
      .from("service_tickets")
      .select(
        "id, status_code, priority, service_category_code, primary_engineer_id, machine_id, machine_serial_snapshot, reported_at, assigned_at, first_response_at, resolved_at, scheduled_at"
      )
      .eq("company_id", ctx.company.id)
      .is("deleted_at", null),
    supabase
      .from("service_visits")
      .select(
        "id, ticket_id, lead_engineer_id, visit_status, scheduled_start_at, actual_arrival_at, service_start_at, service_end_at"
      )
      .eq("company_id", ctx.company.id),
  ]);

  return computeServiceMetrics({
    tickets: ticketsRes.data ?? [],
    visits: visitsRes.data ?? [],
    now: new Date(),
  });
}

export async function createCustomerShareLink(
  ctx: AuthContext,
  input: z.infer<typeof createShareLinkSchema>
): Promise<{
  link: CustomerShareLinkRow;
  sharePath: string;
}> {
  requirePermission(ctx, "service", "view");
  const supabase = await createServerSupabaseClient();

  let customerId: string | null = null;
  if (input.entityType === "service_visit_report") {
    const { data: visit } = await supabase
      .from("service_visits")
      .select("id, ticket_id")
      .eq("company_id", ctx.company.id)
      .eq("id", input.entityId)
      .maybeSingle<{ id: string; ticket_id: string }>();
    if (!visit) throw new NotFoundError("Service visit");
    const { data: ticket } = await supabase
      .from("service_tickets")
      .select("customer_id")
      .eq("id", visit.ticket_id)
      .maybeSingle<{ customer_id: string }>();
    customerId = ticket?.customer_id ?? null;
  } else {
    const { data: ticket } = await supabase
      .from("service_tickets")
      .select("id, customer_id")
      .eq("company_id", ctx.company.id)
      .eq("id", input.entityId)
      .maybeSingle<{ id: string; customer_id: string }>();
    if (!ticket) throw new NotFoundError("Service ticket");
    customerId = ticket.customer_id;
  }

  const token = crypto.randomBytes(24).toString("base64url");
  const expiresAt = new Date(
    Date.now() + (input.expiresInDays ?? 14) * 24 * 60 * 60 * 1000
  ).toISOString();

  const { data: link, error } = await supabase
    .from("customer_share_links")
    .insert({
      company_id: ctx.company.id,
      entity_type: input.entityType,
      entity_id: input.entityId,
      token,
      expires_at: expiresAt,
      created_by: ctx.employee.id,
    })
    .select("*")
    .single<CustomerShareLinkRow>();

  if (error || !link) {
    throw new Error(`Failed to create customer share link: ${error?.message ?? "Unknown"}`);
  }

  await logActivity(ctx, {
    action: "customer_share_link.created",
    summary: `Generated external customer link for ${input.entityType.replace("_", " ")}`,
    entityType: input.entityType,
    entityId: input.entityId,
    customerId: customerId ?? undefined,
  });

  return { link, sharePath: `/share/${link.token}` };
}

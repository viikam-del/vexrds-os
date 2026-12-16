import crypto from "node:crypto";
import type { z } from "zod";
import type { AuthContext } from "@/core/auth/context";
import { requirePermission } from "@/core/auth/context";
import { hasPermission } from "@/core/auth/permissions";
import { logActivity } from "@/core/activity/activity-service";
import { writeAuditLog } from "@/core/audit/audit-service";
import { createServerSupabaseClient } from "@/core/db/server";
import type {
  CalendarEventRow,
  EmployeeUnavailabilityRow,
} from "@/core/db/types";
import {
  ConflictError,
  NotFoundError,
  PermissionError,
} from "@/core/errors/app-error";
import { createNotification } from "@/core/notifications/notification-service";
import {
  detectScheduleOverlaps,
  type ExistingEventSlot,
  type ExistingUnavailabilitySlot,
  type ScheduleConflict,
} from "./conflict-check";
import { expandRecurrenceSeries } from "./recurrence";
import type {
  createCalendarEventSchema,
  createUnavailabilitySchema,
  respondEventInviteSchema,
  updateCalendarEventSchema,
} from "./schemas";

export interface CalendarEventView extends CalendarEventRow {
  customer: { id: string; business_name: string; customer_code: string } | null;
  primary_employee: { id: string; full_name: string; designation: string } | null;
  participants: Array<{
    employee_id: string;
    role_type: "primary" | "supporting";
    invite_status: "pending" | "accepted" | "declined" | "suggested_reschedule";
    suggested_start_at: string | null;
    suggested_end_at: string | null;
    response_note: string | null;
    responded_at: string | null;
    employee: { id: string; full_name: string; designation: string } | null;
  }>;
}

export async function listCalendarEvents(
  ctx: AuthContext,
  options?: {
    rangeStart?: string;
    rangeEnd?: string;
    employeeId?: string;
    customerId?: string;
    categoryCode?: string;
    status?: string;
  }
): Promise<CalendarEventView[]> {
  requirePermission(ctx, "calendar", "view");
  const supabase = await createServerSupabaseClient();

  let query = supabase
    .from("calendar_events")
    .select(
      `
      *,
      customer:customers!calendar_events_customer_id_fkey (id, business_name, customer_code),
      primary_employee:employees!calendar_events_primary_employee_id_fkey (id, full_name, designation),
      participants:event_participants (
        employee_id, role_type, invite_status, suggested_start_at, suggested_end_at, response_note, responded_at,
        employee:employees!event_participants_employee_id_fkey (id, full_name, designation)
      )
    `
    )
    .eq("company_id", ctx.company.id)
    .is("deleted_at", null)
    .order("start_at", { ascending: true });

  if (options?.rangeStart) {
    query = query.gte("end_at", options.rangeStart);
  }
  if (options?.rangeEnd) {
    query = query.lte("start_at", options.rangeEnd);
  }
  if (options?.customerId) {
    query = query.eq("customer_id", options.customerId);
  }
  if (options?.categoryCode && options.categoryCode !== "all") {
    query = query.eq("category_code", options.categoryCode);
  }
  if (options?.status && options.status !== "all") {
    query = query.eq("status", options.status);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Failed to fetch calendar events: ${error.message}`);
  }

  let events = (data ?? []) as unknown as CalendarEventView[];
  if (options?.employeeId && options.employeeId !== "all") {
    events = events.filter(
      (ev) =>
        ev.primary_employee_id === options.employeeId ||
        ev.participants.some((p) => p.employee_id === options.employeeId)
    );
  }

  return events;
}

export async function listPendingEventInvites(
  ctx: AuthContext
): Promise<CalendarEventView[]> {
  requirePermission(ctx, "calendar", "view");
  const events = await listCalendarEvents(ctx, {
    rangeStart: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
  });

  return events.filter(
    (ev) =>
      ev.status === "scheduled" &&
      ev.participants.some(
        (p) =>
          p.employee_id === ctx.employee.id &&
          p.role_type === "supporting" &&
          p.invite_status === "pending"
      )
  );
}

export async function listUnavailabilities(
  ctx: AuthContext,
  options?: { employeeId?: string; rangeStart?: string; rangeEnd?: string }
): Promise<
  Array<
    EmployeeUnavailabilityRow & {
      employee: { id: string; full_name: string } | null;
    }
  >
> {
  requirePermission(ctx, "calendar", "view");
  const supabase = await createServerSupabaseClient();
  let query = supabase
    .from("employee_unavailability")
    .select(
      `
      *,
      employee:employees!employee_unavailability_employee_id_fkey (id, full_name)
    `
    )
    .eq("company_id", ctx.company.id)
    .order("start_at", { ascending: true });

  if (options?.employeeId && options.employeeId !== "all") {
    query = query.eq("employee_id", options.employeeId);
  }
  if (options?.rangeStart) {
    query = query.gte("end_at", options.rangeStart);
  }
  if (options?.rangeEnd) {
    query = query.lte("start_at", options.rangeEnd);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Failed to fetch unavailability: ${error.message}`);
  }
  return (data ?? []) as unknown as Array<
    EmployeeUnavailabilityRow & {
      employee: { id: string; full_name: string } | null;
    }
  >;
}

export async function checkEmployeeConflicts(
  ctx: AuthContext,
  input: {
    employeeIds: string[];
    startAt: string;
    endAt: string;
    excludeEventId?: string;
  }
): Promise<ScheduleConflict[]> {
  const uniqueIds = Array.from(new Set(input.employeeIds));
  if (uniqueIds.length === 0) return [];

  const supabase = await createServerSupabaseClient();

  const [empRes, eventsRes, unavailRes] = await Promise.all([
    supabase
      .from("employees")
      .select("id, full_name")
      .eq("company_id", ctx.company.id)
      .in("id", uniqueIds),
    supabase
      .from("calendar_events")
      .select(
        `
        id, title, category_code, start_at, end_at, status, primary_employee_id,
        participants:event_participants (employee_id, invite_status)
      `
      )
      .eq("company_id", ctx.company.id)
      .is("deleted_at", null)
      .neq("status", "cancelled")
      .lt("start_at", input.endAt)
      .gt("end_at", input.startAt),
    supabase
      .from("employee_unavailability")
      .select("id, employee_id, type, start_at, end_at, reason")
      .eq("company_id", ctx.company.id)
      .in("employee_id", uniqueIds)
      .lt("start_at", input.endAt)
      .gt("end_at", input.startAt),
  ]);

  const nameMap = new Map<string, string>();
  for (const emp of empRes.data ?? []) {
    nameMap.set(emp.id, emp.full_name);
  }

  return detectScheduleOverlaps({
    startAt: input.startAt,
    endAt: input.endAt,
    employeeIds: uniqueIds,
    employeeNames: nameMap,
    existingEvents: (eventsRes.data ?? []) as unknown as ExistingEventSlot[],
    unavailabilities: (unavailRes.data ?? []) as ExistingUnavailabilitySlot[],
    excludeEventId: input.excludeEventId,
  });
}

export async function createCalendarEvent(
  ctx: AuthContext,
  input: Omit<
    z.infer<typeof createCalendarEventSchema>,
    "recurrenceRule" | "recurrenceCount"
  > & {
    recurrenceRule?: "none" | "weekly" | "monthly";
    recurrenceCount?: number;
  }
): Promise<CalendarEventRow> {
  requirePermission(ctx, "calendar", "create");

  const supporterIds = Array.from(
    new Set(
      input.supportingEmployeeIds.filter((id) => id !== input.primaryEmployeeId)
    )
  );
  const allEmployees = [input.primaryEmployeeId, ...supporterIds];

  if (
    (supporterIds.length > 0 || input.primaryEmployeeId !== ctx.employee.id) &&
    !hasPermission(ctx.permissions, "calendar", "assign")
  ) {
    throw new PermissionError("calendar", "assign");
  }

  const recurrenceRule = input.recurrenceRule ?? "none";
  const occurrences = expandRecurrenceSeries({
    startAt: input.startAt,
    endAt: input.endAt,
    recurrenceRule,
    recurrenceCount: input.recurrenceCount ?? 1,
  });

  const allConflicts: ScheduleConflict[] = [];
  for (const occ of occurrences) {
    const c = await checkEmployeeConflicts(ctx, {
      employeeIds: allEmployees,
      startAt: occ.startAt,
      endAt: occ.endAt,
    });
    allConflicts.push(...c);
  }

  let overrideReason: string | null = null;
  let overriddenBy: string | null = null;

  if (allConflicts.length > 0) {
    if (!input.conflictOverrideReason?.trim()) {
      throw new ConflictError(
        `Scheduling conflict detected for ${Array.from(
          new Set(allConflicts.map((c) => c.employeeName))
        ).join(", ")}.`,
        { conflicts: allConflicts }
      );
    }
    if (!hasPermission(ctx.permissions, "calendar", "override_conflict")) {
      throw new PermissionError("calendar", "override_conflict");
    }
    overrideReason = input.conflictOverrideReason.trim();
    overriddenBy = ctx.employee.id;
  }

  const recurrenceGroupId =
    recurrenceRule !== "none" && occurrences.length > 1
      ? crypto.randomUUID()
      : null;

  const supabase = await createServerSupabaseClient();
  const { data: createdList, error } = await supabase
    .from("calendar_events")
    .insert(
      occurrences.map((occ) => ({
        company_id: ctx.company.id,
        title: input.title,
        category_code: input.categoryCode,
        module_source: input.moduleSource,
        description: input.description || null,
        customer_id: input.customerId ?? null,
        opportunity_id: input.opportunityId ?? null,
        service_ticket_id: input.serviceTicketId ?? null,
        service_visit_id: input.serviceVisitId ?? null,
        location_text: input.locationText || null,
        start_at: occ.startAt,
        end_at: occ.endAt,
        primary_employee_id: input.primaryEmployeeId,
        priority: input.priority,
        reminder_minutes: input.reminderMinutes,
        status: "scheduled" as const,
        conflict_override_reason: overrideReason,
        conflict_overridden_by: overriddenBy,
        recurrence_rule: recurrenceRule,
        recurrence_group_id: recurrenceGroupId,
        created_by: ctx.employee.id,
        updated_by: ctx.employee.id,
      }))
    )
    .select("*")
    .returns<CalendarEventRow[]>();

  const created = createdList?.[0];
  if (error || !created || !createdList) {
    throw new Error(
      `Failed to create calendar event: ${error?.message ?? "Unknown error"}`
    );
  }

  const nowResponded = new Date().toISOString();
  const participantRows = createdList.flatMap((ev) => [
    {
      event_id: ev.id,
      employee_id: input.primaryEmployeeId,
      role_type: "primary" as const,
      invite_status: "accepted" as const,
      responded_at: nowResponded,
    },
    ...supporterIds.map((empId) => ({
      event_id: ev.id,
      employee_id: empId,
      role_type: "supporting" as const,
      invite_status: "pending" as const,
      responded_at: null,
    })),
  ]);

  await supabase.from("event_participants").insert(participantRows);

  const conflicts = allConflicts;

  // Notify supporting invitees & primary assignee (if assigned by someone else)
  const notificationsToSend = [
    ...(input.primaryEmployeeId !== ctx.employee.id
      ? [
          createNotification({
            companyId: ctx.company.id,
            recipientEmployeeId: input.primaryEmployeeId,
            type: "event_assigned",
            title: `Scheduled: ${created.title}`,
            body:
              createdList.length > 1
                ? `${ctx.employee.full_name} scheduled ${createdList.length} recurring ${recurrenceRule} sessions.`
                : `${ctx.employee.full_name} scheduled you as primary owner.`,
            entityType: "calendar_event",
            entityId: created.id,
            actionUrl: `/calendar?event=${created.id}`,
          }),
        ]
      : []),
    ...supporterIds.map((empId) =>
      createNotification({
        companyId: ctx.company.id,
        recipientEmployeeId: empId,
        type: "meeting_invite",
        title: `Invitation: ${created.title}`,
        body: `${ctx.employee.full_name} invited you to join this event. Please accept or suggest another time.`,
        entityType: "calendar_event",
        entityId: created.id,
        actionUrl: `/calendar?event=${created.id}`,
      })
    ),
  ];

  await Promise.all([
    ...notificationsToSend,
    logActivity(ctx, {
      action: "calendar_event.created",
      summary:
        createdList.length > 1
          ? `Scheduled ${createdList.length} ${recurrenceRule} events for "${created.title}"`
          : `Scheduled "${created.title}" (${created.category_code})`,
      entityType: "calendar_event",
      entityId: created.id,
      customerId: created.customer_id,
    }),
    overrideReason
      ? supabase.from("approval_requests").insert({
          company_id: ctx.company.id,
          request_type: "conflict_override",
          entity_type: "calendar_event",
          entity_id: created.id,
          requested_by: ctx.employee.id,
          approver_id: ctx.employee.id,
          payload: { conflicts },
          reason: overrideReason,
          status: "approved",
          decided_at: new Date().toISOString(),
        })
      : Promise.resolve(),
    writeAuditLog(ctx, {
      action: overrideReason
        ? "calendar_event.created_with_conflict_override"
        : "calendar_event.created",
      entityType: "calendar_event",
      entityId: created.id,
      newValues: {
        title: created.title,
        start_at: created.start_at,
        end_at: created.end_at,
        recurrence_rule: recurrenceRule,
        occurrences: createdList.length,
        conflict_override_reason: overrideReason,
      },
    }),
  ]);

  return created;
}

export async function updateCalendarEvent(
  ctx: AuthContext,
  input: z.infer<typeof updateCalendarEventSchema>
): Promise<CalendarEventRow> {
  const supabase = await createServerSupabaseClient();
  const { data: existing } = await supabase
    .from("calendar_events")
    .select("*")
    .eq("id", input.eventId)
    .eq("company_id", ctx.company.id)
    .is("deleted_at", null)
    .maybeSingle<CalendarEventRow>();

  if (!existing) {
    throw new NotFoundError("Calendar event");
  }

  if (
    existing.primary_employee_id !== ctx.employee.id &&
    !hasPermission(ctx.permissions, "calendar", "edit")
  ) {
    throw new PermissionError("calendar", "edit");
  }

  const supporterIds = Array.from(
    new Set(
      input.supportingEmployeeIds.filter((id) => id !== input.primaryEmployeeId)
    )
  );
  const allEmployees = [input.primaryEmployeeId, ...supporterIds];

  let overrideReason: string | null = existing.conflict_override_reason;
  let overriddenBy: string | null = existing.conflict_overridden_by;

  if (input.status !== "cancelled") {
    const conflicts = await checkEmployeeConflicts(ctx, {
      employeeIds: allEmployees,
      startAt: input.startAt,
      endAt: input.endAt,
      excludeEventId: existing.id,
    });

    if (conflicts.length > 0) {
      if (!input.conflictOverrideReason?.trim()) {
        throw new ConflictError(
          `Scheduling conflict detected for ${conflicts.map((c) => c.employeeName).join(", ")}.`,
          { conflicts }
        );
      }
      if (!hasPermission(ctx.permissions, "calendar", "override_conflict")) {
        throw new PermissionError("calendar", "override_conflict");
      }
      overrideReason = input.conflictOverrideReason.trim();
      overriddenBy = ctx.employee.id;
    }
  }

  const { data: updated, error } = await supabase
    .from("calendar_events")
    .update({
      title: input.title,
      category_code: input.categoryCode,
      description: input.description || null,
      customer_id: input.customerId ?? null,
      location_text: input.locationText || null,
      start_at: input.startAt,
      end_at: input.endAt,
      primary_employee_id: input.primaryEmployeeId,
      priority: input.priority,
      reminder_minutes: input.reminderMinutes,
      status: input.status,
      conflict_override_reason: overrideReason,
      conflict_overridden_by: overriddenBy,
      updated_by: ctx.employee.id,
    })
    .eq("id", existing.id)
    .eq("company_id", ctx.company.id)
    .select("*")
    .single<CalendarEventRow>();

  if (error || !updated) {
    throw new Error(
      `Failed to update calendar event: ${error?.message ?? "Unknown error"}`
    );
  }

  // Replace participants if user has calendar.edit (or is primary)
  await supabase.from("event_participants").delete().eq("event_id", updated.id);
  await supabase.from("event_participants").insert([
    {
      event_id: updated.id,
      employee_id: input.primaryEmployeeId,
      role_type: "primary",
      invite_status: "accepted",
      responded_at: new Date().toISOString(),
    },
    ...supporterIds.map((empId) => ({
      event_id: updated.id,
      employee_id: empId,
      role_type: "supporting",
      invite_status: "pending",
      responded_at: null,
    })),
  ]);

  const timeChanged =
    existing.start_at !== updated.start_at || existing.end_at !== updated.end_at;
  const assigneeChanged =
    existing.primary_employee_id !== updated.primary_employee_id;

  // Two-way sync: rescheduling/cancelling a Service event updates linked visit & ticket
  if (
    updated.module_source === "service" &&
    (updated.service_visit_id || updated.service_ticket_id) &&
    (timeChanged || assigneeChanged || updated.status === "cancelled")
  ) {
    const visitQuery = updated.service_visit_id
      ? supabase
          .from("service_visits")
          .select("id, ticket_id, visit_status")
          .eq("company_id", ctx.company.id)
          .eq("id", updated.service_visit_id)
          .maybeSingle()
      : supabase
          .from("service_visits")
          .select("id, ticket_id, visit_status")
          .eq("company_id", ctx.company.id)
          .eq("ticket_id", updated.service_ticket_id!)
          .neq("visit_status", "completed")
          .neq("visit_status", "cancelled")
          .order("visit_number", { ascending: false })
          .limit(1)
          .maybeSingle();

    const { data: linkedVisit } = await visitQuery;
    if (linkedVisit) {
      await supabase
        .from("service_visits")
        .update({
          scheduled_start_at: updated.start_at,
          scheduled_end_at: updated.end_at,
          lead_engineer_id: updated.primary_employee_id,
          ...(updated.status === "cancelled"
            ? { visit_status: "cancelled" as const }
            : {}),
          updated_by: ctx.employee.id,
        })
        .eq("company_id", ctx.company.id)
        .eq("id", linkedVisit.id);

      await supabase
        .from("service_tickets")
        .update({
          scheduled_at: updated.status === "cancelled" ? null : updated.start_at,
          primary_engineer_id: updated.primary_employee_id,
          updated_by: ctx.employee.id,
        })
        .eq("company_id", ctx.company.id)
        .eq("id", linkedVisit.ticket_id);
    }
  }

  if (timeChanged || updated.status === "cancelled") {
    await Promise.all(
      supporterIds.map((empId) =>
        createNotification({
          companyId: ctx.company.id,
          recipientEmployeeId: empId,
          type:
            updated.status === "cancelled"
              ? "event_cancelled"
              : "event_rescheduled",
          title:
            updated.status === "cancelled"
              ? `Cancelled: ${updated.title}`
              : `Rescheduled: ${updated.title}`,
          body: `${ctx.employee.full_name} updated this event.`,
          entityType: "calendar_event",
          entityId: updated.id,
          actionUrl: `/calendar?event=${updated.id}`,
        })
      )
    );
  }

  await writeAuditLog(ctx, {
    action: "calendar_event.updated",
    entityType: "calendar_event",
    entityId: updated.id,
    previousValues: {
      start_at: existing.start_at,
      end_at: existing.end_at,
      status: existing.status,
    },
    newValues: {
      start_at: updated.start_at,
      end_at: updated.end_at,
      status: updated.status,
    },
  });

  return updated;
}

export async function respondToEventInvite(
  ctx: AuthContext,
  input: z.infer<typeof respondEventInviteSchema>
): Promise<void> {
  const supabase = await createServerSupabaseClient();

  const { data: event } = await supabase
    .from("calendar_events")
    .select("id, title, primary_employee_id, customer_id")
    .eq("id", input.eventId)
    .eq("company_id", ctx.company.id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!event) {
    throw new NotFoundError("Calendar event");
  }

  const { error } = await supabase
    .from("event_participants")
    .update({
      invite_status: input.inviteStatus,
      suggested_start_at: input.suggestedStartAt ?? null,
      suggested_end_at: input.suggestedEndAt ?? null,
      response_note: input.responseNote || null,
      responded_at: new Date().toISOString(),
    })
    .eq("event_id", input.eventId)
    .eq("employee_id", ctx.employee.id);

  if (error) {
    throw new Error(`Failed to save response: ${error.message}`);
  }

  const statusText =
    input.inviteStatus === "accepted"
      ? "accepted"
      : input.inviteStatus === "declined"
        ? "declined"
        : "suggested another time for";

  if (event.primary_employee_id !== ctx.employee.id) {
    await createNotification({
      companyId: ctx.company.id,
      recipientEmployeeId: event.primary_employee_id,
      type: "invite_response",
      title: `Invite Response: ${event.title}`,
      body: `${ctx.employee.full_name} ${statusText} "${event.title}".${
        input.responseNote ? ` Note: ${input.responseNote}` : ""
      }`,
      entityType: "calendar_event",
      entityId: event.id,
      actionUrl: `/calendar?event=${event.id}`,
    });
  }

  await logActivity(ctx, {
    action: `calendar_invite.${input.inviteStatus}`,
    summary: `${ctx.employee.full_name} ${statusText} "${event.title}"`,
    entityType: "calendar_event",
    entityId: event.id,
    customerId: event.customer_id,
  });
}

export async function createUnavailability(
  ctx: AuthContext,
  input: z.infer<typeof createUnavailabilitySchema>
): Promise<EmployeeUnavailabilityRow> {
  if (
    input.employeeId !== ctx.employee.id &&
    !hasPermission(ctx.permissions, "admin", "edit")
  ) {
    throw new PermissionError("admin", "edit");
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("employee_unavailability")
    .insert({
      company_id: ctx.company.id,
      employee_id: input.employeeId,
      type: input.type,
      start_at: input.startAt,
      end_at: input.endAt,
      reason: input.reason || null,
      approved_by: ctx.employee.id,
    })
    .select("*")
    .single<EmployeeUnavailabilityRow>();

  if (error || !data) {
    throw new Error(
      `Failed to record unavailability: ${error?.message ?? "Unknown error"}`
    );
  }

  await writeAuditLog(ctx, {
    action: "employee_unavailability.created",
    entityType: "employee_unavailability",
    entityId: data.id,
    newValues: {
      employee_id: data.employee_id,
      type: data.type,
      start_at: data.start_at,
      end_at: data.end_at,
    },
  });

  return data;
}

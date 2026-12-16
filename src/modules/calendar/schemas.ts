import { z } from "zod";

export const createCalendarEventSchema = z
  .object({
    title: z.string().trim().min(2, "Event title is required").max(180),
    categoryCode: z.string().trim().min(1).max(60),
    moduleSource: z
      .enum(["calendar", "crm", "service", "tasks", "internal"])
      .default("calendar"),
    description: z.string().trim().max(4000).optional().default(""),
    customerId: z.string().uuid().nullable().optional(),
    opportunityId: z.string().uuid().nullable().optional(),
    serviceTicketId: z.string().uuid().nullable().optional(),
    serviceVisitId: z.string().uuid().nullable().optional(),
    locationText: z.string().trim().max(240).optional().default(""),
    startAt: z.string().datetime({ offset: true }),
    endAt: z.string().datetime({ offset: true }),
    primaryEmployeeId: z.string().uuid(),
    supportingEmployeeIds: z.array(z.string().uuid()).default([]),
    priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
    reminderMinutes: z.number().int().min(0).max(10080).nullable().default(30),
    conflictOverrideReason: z.string().trim().max(500).optional().default(""),
    recurrenceRule: z.enum(["none", "weekly", "monthly"]).optional().default("none"),
    recurrenceCount: z.number().int().min(1).max(12).optional().default(1),
  })
  .refine((data) => new Date(data.endAt) > new Date(data.startAt), {
    message: "End time must be after start time.",
    path: ["endAt"],
  });

export const updateCalendarEventSchema = createCalendarEventSchema.extend({
  eventId: z.string().uuid(),
  status: z
    .enum(["scheduled", "completed", "cancelled", "rescheduled"])
    .default("scheduled"),
});

export const respondEventInviteSchema = z
  .object({
    eventId: z.string().uuid(),
    inviteStatus: z.enum(["accepted", "declined", "suggested_reschedule"]),
    suggestedStartAt: z.string().datetime({ offset: true }).nullable().optional(),
    suggestedEndAt: z.string().datetime({ offset: true }).nullable().optional(),
    responseNote: z.string().trim().max(500).optional().default(""),
  })
  .refine(
    (data) =>
      data.inviteStatus !== "suggested_reschedule" ||
      Boolean(data.suggestedStartAt && data.suggestedEndAt),
    {
      message: "Provide a suggested start and end time.",
      path: ["suggestedStartAt"],
    }
  );

export const createUnavailabilitySchema = z
  .object({
    employeeId: z.string().uuid(),
    type: z.enum(["leave", "training", "blocked"]),
    startAt: z.string().datetime({ offset: true }),
    endAt: z.string().datetime({ offset: true }),
    reason: z.string().trim().max(400).optional().default(""),
  })
  .refine((data) => new Date(data.endAt) > new Date(data.startAt), {
    message: "End time must be after start time.",
    path: ["endAt"],
  });

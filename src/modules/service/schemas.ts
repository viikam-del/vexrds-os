import { z } from "zod";

export const createTicketSchema = z.object({
  customerId: z.string().uuid("Select a customer"),
  contactId: z.string().uuid().nullable().optional(),
  locationId: z.string().uuid().nullable().optional(),
  machineId: z.string().uuid().nullable().optional(),
  machineSerialSnapshot: z.string().trim().max(120).optional().default(""),
  serviceCategoryCode: z.string().trim().min(1).max(60).default("breakdown"),
  priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
  problemDescription: z
    .string()
    .trim()
    .min(5, "Describe the reported problem")
    .max(4000),
  internalNotes: z.string().trim().max(4000).optional().default(""),
  supportingEngineerIds: z.array(z.string().uuid()).default([]),
});

export const dispatchVisitSchema = z
  .object({
    ticketId: z.string().uuid(),
    leadEngineerId: z.string().uuid("Select a primary engineer"),
    supportingEngineerIds: z.array(z.string().uuid()).default([]),
    scheduledStartAt: z.string().datetime({ offset: true }),
    scheduledEndAt: z.string().datetime({ offset: true }),
    priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
    conflictOverrideReason: z.string().trim().max(400).optional().default(""),
  })
  .refine(
    (d) => new Date(d.scheduledEndAt) > new Date(d.scheduledStartAt),
    {
      message: "Visit end time must be after start time.",
      path: ["scheduledEndAt"],
    }
  );

export const updateVisitFieldSchema = z.object({
  visitId: z.string().uuid(),
  visitStatus: z.enum([
    "scheduled",
    "accepted",
    "en_route",
    "arrived",
    "in_progress",
    "waiting_parts",
    "escalated",
    "completed",
    "cancelled",
  ]),
  diagnosis: z.string().trim().max(4000).optional(),
  workPerformed: z.string().trim().max(4000).optional(),
  technicalFindings: z.string().trim().max(4000).optional(),
  engineerNotes: z.string().trim().max(4000).optional(),
  customerFeedback: z.string().trim().max(2000).optional(),
  customerConfirmed: z.boolean().optional(),
  customerAcknowledgedBy: z.string().trim().max(140).optional(),
  customerSignatureDataUrl: z.string().max(500_000).optional(),
  clientSyncId: z.string().uuid().optional(),
});

export const addVisitPartSchema = z.object({
  visitId: z.string().uuid(),
  productId: z.string().uuid().nullable().optional(),
  partName: z.string().trim().min(2, "Part name is required").max(160),
  partNumber: z.string().trim().max(80).optional().default(""),
  quantity: z.number().positive("Quantity must be greater than 0"),
  notes: z.string().trim().max(500).optional().default(""),
  clientSyncId: z.string().uuid().optional(),
});

export const generateReportSchema = z.object({
  visitId: z.string().uuid(),
  resolutionStatus: z.string().trim().min(2).max(100),
  recommendations: z.string().trim().max(3000).optional().default(""),
});

export const createShareLinkSchema = z.object({
  entityType: z.enum(["service_visit_report", "service_ticket"]),
  entityId: z.string().uuid(),
  expiresInDays: z.number().int().min(1).max(90).optional().default(14),
});

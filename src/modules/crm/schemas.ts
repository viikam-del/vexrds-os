import { z } from "zod";

export const createLeadSchema = z.object({
  leadName: z.string().trim().min(2, "Lead name is required").max(180),
  businessName: z.string().trim().max(180).optional().default(""),
  contactPerson: z.string().trim().max(140).optional().default(""),
  phone: z.string().trim().max(40).optional().default(""),
  email: z.string().trim().email("Enter a valid email").or(z.literal("")).optional().default(""),
  address: z.string().trim().max(300).optional().default(""),
  city: z.string().trim().max(100).optional().default(""),
  locationLabel: z.string().trim().max(120).optional().default(""),
  businessCategory: z.string().trim().max(80).optional().default(""),
  productInterest: z.string().trim().max(240).optional().default(""),
  requirements: z.string().trim().max(4000).optional().default(""),
  estimatedValue: z.number().min(0).nullable().optional(),
  sourceCode: z.string().trim().min(1).max(60).default("manual"),
  priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
  assignedTo: z.string().uuid(),
  supportingEmployeeIds: z.array(z.string().uuid()).default([]),
  nextFollowupAt: z.string().datetime({ offset: true }).nullable().optional(),
  notes: z.string().trim().max(4000).optional().default(""),
});

export const updateLeadSchema = createLeadSchema.extend({
  leadId: z.string().uuid(),
  statusCode: z
    .enum(["new", "contacted", "qualified", "converted", "archived"])
    .default("new"),
});

export const setLeadStatusSchema = z.object({
  leadId: z.string().uuid(),
  statusCode: z.enum(["new", "contacted", "qualified", "converted", "archived"]),
});

export const convertLeadSchema = z.object({
  leadId: z.string().uuid(),
  existingCustomerId: z.string().uuid().nullable().optional(),
  createCustomerNow: z.boolean().optional().default(false),
  customerBusinessName: z.string().trim().max(180).optional().default(""),
  customerCategory: z.string().trim().min(1).max(80).optional().default("commercial_print"),
  opportunityTitle: z.string().trim().min(2, "Opportunity title is required").max(180),
  stageCode: z.string().trim().min(1).max(60).default("interested"),
  estimatedValue: z.number().min(0).default(0),
  ownerId: z.string().uuid(),
  nextAction: z.string().trim().min(2, "Next action is required").max(300),
  nextActionDueAt: z.string().datetime({ offset: true }).nullable().optional(),
  confirmNotDuplicate: z.boolean().optional().default(false),
});

export const opportunitySchema = z
  .object({
    title: z.string().trim().min(2, "Opportunity title is required").max(180),
    customerId: z.string().uuid().nullable().optional(),
    leadId: z.string().uuid().nullable().optional(),
    stageCode: z.string().trim().min(1).max(60).default("new_lead"),
    estimatedValue: z.number().min(0).default(0),
    currency: z.string().trim().min(3).max(6).default("INR"),
    probability: z.number().int().min(0).max(100).default(25),
    priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
    ownerId: z.string().uuid(),
    supportingEmployeeIds: z.array(z.string().uuid()).default([]),
    nextAction: z.string().trim().max(300).optional().default(""),
    nextActionDueAt: z.string().datetime({ offset: true }).nullable().optional(),
    noFurtherActionReason: z.string().trim().max(400).optional().default(""),
    expectedCloseDate: z.string().optional().default(""),
    lostReason: z.string().trim().max(400).optional().default(""),
    notes: z.string().trim().max(4000).optional().default(""),
  })
  .refine(
    (data) =>
      data.stageCode === "won" ||
      data.stageCode === "lost" ||
      Boolean(data.nextAction?.trim()) ||
      Boolean(data.noFurtherActionReason?.trim()),
    {
      message:
        "Active opportunities require a Next Action or a documented No Further Action Reason.",
      path: ["nextAction"],
    }
  )
  .refine(
    (data) => data.stageCode !== "lost" || Boolean(data.lostReason?.trim()),
    {
      message: "Please record a reason when marking an opportunity as Lost.",
      path: ["lostReason"],
    }
  );

export const moveOpportunityStageSchema = z
  .object({
    opportunityId: z.string().uuid(),
    stageCode: z.string().trim().min(1).max(60),
    nextAction: z.string().trim().max(300).optional(),
    noFurtherActionReason: z.string().trim().max(400).optional(),
    lostReason: z.string().trim().max(400).optional(),
  })
  .refine(
    (data) => data.stageCode !== "lost" || Boolean(data.lostReason?.trim()),
    {
      message: "Lost reason is required when moving to Lost.",
      path: ["lostReason"],
    }
  );

export const createInteractionSchema = z.object({
  customerId: z.string().uuid().nullable().optional(),
  leadId: z.string().uuid().nullable().optional(),
  opportunityId: z.string().uuid().nullable().optional(),
  interactionType: z.enum([
    "call",
    "meeting",
    "visit",
    "demo",
    "discussion",
    "note",
  ]),
  summary: z.string().trim().min(2, "Summary is required").max(220),
  details: z.string().trim().max(4000).optional().default(""),
  occurredAt: z.string().datetime({ offset: true }).optional(),
});

export const createFollowUpSchema = z.object({
  title: z.string().trim().min(2, "Follow-up title is required").max(180),
  description: z.string().trim().max(2000).optional().default(""),
  customerId: z.string().uuid().nullable().optional(),
  leadId: z.string().uuid().nullable().optional(),
  opportunityId: z.string().uuid().nullable().optional(),
  assignedTo: z.string().uuid(),
  supportingEmployeeIds: z.array(z.string().uuid()).default([]),
  dueAt: z.string().datetime({ offset: true }),
  reminderAt: z.string().datetime({ offset: true }).nullable().optional(),
  priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
});

export const wonDealHandoffSchema = z.object({
  opportunityId: z.string().uuid(),
  productId: z.string().uuid().nullable().optional(),
  brand: z.string().trim().max(120).optional().default(""),
  modelName: z.string().trim().min(2, "Machine model name is required").max(160),
  serialNumber: z.string().trim().max(120).optional().default(""),
  warrantyMonths: z.number().int().min(0).max(60).optional().default(12),
  installationNotes: z.string().trim().max(1000).optional().default(""),
});

export const salesQuoteItemSchema = z.object({
  productId: z.string().uuid().nullable().optional(),
  itemName: z.string().trim().min(2, "Item name is required").max(180),
  skuSnapshot: z.string().trim().max(80).optional().default(""),
  description: z.string().trim().max(400).optional().default(""),
  quantity: z.number().positive("Quantity must be greater than 0").max(100000),
  unitPrice: z.number().min(0, "Price cannot be negative").max(1000000000),
  discountPct: z.number().min(0).max(100).default(0),
});

export const createSalesQuoteSchema = z.object({
  opportunityId: z.string().uuid(),
  title: z.string().trim().min(2, "Quote title is required").max(180),
  validUntil: z.string().trim().max(20).optional().default(""),
  taxRate: z.number().min(0).max(100).default(18),
  termsNotes: z.string().trim().max(2000).optional().default(""),
  syncOpportunityValue: z.boolean().default(true),
  items: z.array(salesQuoteItemSchema).min(1, "Add at least one line item"),
});

export const updateSalesQuoteStatusSchema = z.object({
  quoteId: z.string().uuid(),
  status: z.enum(["draft", "sent", "accepted", "rejected", "expired"]),
});

export function calculateQuoteTotals(
  items: Array<{ quantity: number; unitPrice: number; discountPct?: number }>,
  taxRate: number
): {
  lineTotals: number[];
  subtotal: number;
  taxAmount: number;
  totalAmount: number;
} {
  const lineTotals = items.map((item) => {
    const gross = Number(item.quantity) * Number(item.unitPrice);
    const discount = Math.min(100, Math.max(0, Number(item.discountPct ?? 0)));
    const net = gross * (1 - discount / 100);
    return Math.round(net * 100) / 100;
  });

  const subtotal =
    Math.round(lineTotals.reduce((acc, v) => acc + v, 0) * 100) / 100;
  const clampedTax = Math.min(100, Math.max(0, Number(taxRate)));
  const taxAmount = Math.round(subtotal * (clampedTax / 100) * 100) / 100;
  const totalAmount = Math.round((subtotal + taxAmount) * 100) / 100;

  return { lineTotals, subtotal, taxAmount, totalAmount };
}

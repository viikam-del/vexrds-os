import { z } from "zod";

export const PRODUCT_TYPE_OPTIONS = [
  { value: "machine", label: "Printer / Machine" },
  { value: "consumable", label: "Printing Consumable" },
  { value: "spare_part", label: "Spare Part" },
  { value: "accessory", label: "Accessory" },
] as const;

export const MACHINE_STATUS_OPTIONS = [
  { value: "pending_install", label: "Pending Installation" },
  { value: "active", label: "Active" },
  { value: "under_repair", label: "Under Repair" },
  { value: "decommissioned", label: "Decommissioned" },
] as const;

export const KB_ARTICLE_TYPE_OPTIONS = [
  { value: "manual", label: "Machine Manual" },
  { value: "installation_guide", label: "Installation Guide" },
  { value: "troubleshooting", label: "Troubleshooting Guide" },
  { value: "technical_pdf", label: "Technical PDF / Spec" },
  { value: "brochure", label: "Product Brochure" },
  { value: "video", label: "Training / Service Video" },
  { value: "error_code_ref", label: "Error Code Reference" },
  { value: "sop", label: "Internal SOP" },
  { value: "technical_note", label: "Technical Note" },
] as const;

export const createProductSchema = z.object({
  sku: z.string().trim().min(2, "SKU is required").max(80),
  name: z.string().trim().min(2, "Product name is required").max(180),
  brand: z.string().trim().max(100).optional().default(""),
  model: z.string().trim().max(120).optional().default(""),
  categoryCode: z.string().trim().min(1).max(60).default("dtf_printers"),
  productType: z
    .enum(["machine", "consumable", "spare_part", "accessory"])
    .default("machine"),
  description: z.string().trim().max(4000).optional().default(""),
  specifications: z
    .record(z.string(), z.union([z.string(), z.number(), z.boolean()]))
    .default({}),
  stockQty: z.number().min(0).default(0),
  reorderLevel: z.number().min(0).default(2),
  unitOfMeasure: z.string().trim().min(1).max(30).default("pcs"),
  unitPrice: z.number().min(0).default(0),
  isActive: z.boolean().default(true),
});

export const updateProductSchema = createProductSchema.partial().extend({
  id: z.string().uuid(),
});

export const adjustStockSchema = z.object({
  productId: z.string().uuid(),
  delta: z.number().refine((v) => v !== 0, "Adjustment cannot be zero"),
  reason: z.string().trim().max(240).optional().default(""),
});

export const linkCompatibilitySchema = z
  .object({
    machineProductId: z.string().uuid("Select a machine model"),
    compatibleProductId: z.string().uuid("Select a compatible item"),
    compatibilityType: z
      .enum(["consumable", "spare_part", "accessory"])
      .default("consumable"),
    notes: z.string().trim().max(400).optional().default(""),
  })
  .refine((d) => d.machineProductId !== d.compatibleProductId, {
    message: "A product cannot be linked to itself.",
    path: ["compatibleProductId"],
  });

export const createMachineSchema = z.object({
  customerId: z.string().uuid("Select a customer"),
  customerLocationId: z.string().uuid().nullable().optional(),
  productId: z.string().uuid().nullable().optional(),
  brand: z.string().trim().max(100).optional().default(""),
  modelName: z.string().trim().min(2, "Model name is required").max(160),
  serialNumber: z.string().trim().max(120).optional().default(""),
  purchaseDate: z.string().trim().optional().default(""),
  installationDate: z.string().trim().optional().default(""),
  warrantyStartDate: z.string().trim().optional().default(""),
  warrantyEndDate: z.string().trim().optional().default(""),
  installationEngineerId: z.string().uuid().nullable().optional(),
  operationalStatus: z
    .enum(["pending_install", "active", "under_repair", "decommissioned"])
    .default("active"),
  notes: z.string().trim().max(4000).optional().default(""),
});

export const updateMachineSchema = createMachineSchema.partial().extend({
  id: z.string().uuid(),
});

export const kbMediaLinkSchema = z.object({
  label: z.string().trim().min(1, "Link label is required").max(120),
  url: z
    .string()
    .trim()
    .refine(
      (v) => /^https?:\/\//i.test(v),
      "URL must start with http:// or https://"
    ),
  kind: z.enum(["google_drive", "video", "brochure", "other"]).default("google_drive"),
});

export const createKbArticleSchema = z.object({
  title: z.string().trim().min(3, "Article title is required").max(220),
  articleType: z
    .enum([
      "manual",
      "installation_guide",
      "troubleshooting",
      "technical_pdf",
      "brochure",
      "video",
      "error_code_ref",
      "sop",
      "technical_note",
    ])
    .default("troubleshooting"),
  productCategoryCode: z.string().trim().max(60).optional().default(""),
  brand: z.string().trim().max(100).optional().default(""),
  productId: z.string().uuid().nullable().optional(),
  problemCategory: z.string().trim().max(100).optional().default(""),
  errorCode: z.string().trim().max(80).optional().default(""),
  technicalTopic: z.string().trim().max(140).optional().default(""),
  summary: z.string().trim().max(600).optional().default(""),
  contentMarkdown: z.string().trim().max(40000).optional().default(""),
  videoUrl: z
    .string()
    .trim()
    .refine(
      (v) => v === "" || /^https?:\/\//i.test(v),
      "Video URL must start with http:// or https://"
    )
    .optional()
    .default(""),
  mediaLinks: z.array(kbMediaLinkSchema).max(20).optional().default([]),
  tags: z.array(z.string().trim().max(50)).default([]),
  isPublished: z.boolean().default(true),
});

export const updateKbArticleSchema = createKbArticleSchema.partial().extend({
  id: z.string().uuid(),
});

export const createKbShareLinkSchema = z.object({
  articleId: z.string().uuid(),
  expiresInDays: z.number().int().min(1).max(90).optional().default(30),
});

export type WarrantyStatus =
  | "active"
  | "expiring_soon"
  | "expired"
  | "not_recorded";

export function getWarrantyStatus(
  warrantyEndDate: string | null | undefined,
  now: Date = new Date()
): { status: WarrantyStatus; daysRemaining: number | null } {
  if (!warrantyEndDate) {
    return { status: "not_recorded", daysRemaining: null };
  }
  const end = new Date(`${warrantyEndDate}T23:59:59Z`);
  if (Number.isNaN(end.getTime())) {
    return { status: "not_recorded", daysRemaining: null };
  }
  const diffDays = Math.ceil(
    (end.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
  );
  if (diffDays < 0) {
    return { status: "expired", daysRemaining: diffDays };
  }
  if (diffDays <= 30) {
    return { status: "expiring_soon", daysRemaining: diffDays };
  }
  return { status: "active", daysRemaining: diffDays };
}

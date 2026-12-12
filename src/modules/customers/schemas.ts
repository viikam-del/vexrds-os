import { z } from "zod";

export const addressSchema = z.object({
  line1: z.string().trim().max(200).optional().default(""),
  line2: z.string().trim().max(200).optional().default(""),
  city: z.string().trim().max(100).optional().default(""),
  state: z.string().trim().max(100).optional().default(""),
  postalCode: z.string().trim().max(20).optional().default(""),
  country: z.string().trim().max(100).optional().default("India"),
});

export const createCustomerSchema = z.object({
  businessName: z.string().trim().min(2, "Business name is required").max(180),
  category: z.string().trim().min(1, "Category is required").max(80),
  status: z.enum(["active", "prospect", "inactive", "archived"]).default("active"),
  relationshipManagerId: z.string().uuid().nullable().optional(),
  primaryPhone: z.string().trim().max(40).optional().default(""),
  primaryEmail: z
    .string()
    .trim()
    .email("Enter a valid email")
    .or(z.literal(""))
    .optional()
    .default(""),
  gstTaxId: z.string().trim().max(60).optional().default(""),
  billingAddress: addressSchema.optional(),
  shippingAddress: addressSchema.optional(),
  notes: z.string().trim().max(4000).optional().default(""),
  primaryContactName: z.string().trim().max(140).optional().default(""),
  primaryContactDesignation: z.string().trim().max(120).optional().default(""),
  confirmNotDuplicate: z.boolean().optional().default(false),
});

export const updateCustomerSchema = createCustomerSchema
  .omit({ primaryContactName: true, primaryContactDesignation: true, confirmNotDuplicate: true })
  .partial()
  .extend({
    businessName: z.string().trim().min(2).max(180),
    category: z.string().trim().min(1).max(80),
    status: z.enum(["active", "prospect", "inactive", "archived"]),
  });

export const customerContactSchema = z.object({
  customerId: z.string().uuid(),
  fullName: z.string().trim().min(2, "Contact name is required").max(140),
  designation: z.string().trim().max(120).optional().default(""),
  department: z.string().trim().max(120).optional().default(""),
  phones: z
    .array(z.string().trim().min(5).max(40))
    .min(1, "At least one phone number is required"),
  emails: z.array(z.string().trim().email("Invalid email format")).default([]),
  isPrimary: z.boolean().default(false),
  notes: z.string().trim().max(1000).optional().default(""),
});

export const customerLocationSchema = z.object({
  customerId: z.string().uuid(),
  locationName: z.string().trim().min(2, "Location name is required").max(140),
  addressLine1: z.string().trim().min(2, "Address is required").max(220),
  addressLine2: z.string().trim().max(220).optional().default(""),
  city: z.string().trim().min(2, "City is required").max(100),
  state: z.string().trim().max(100).optional().default(""),
  postalCode: z.string().trim().max(20).optional().default(""),
  country: z.string().trim().min(2).max(100).default("India"),
  siteContactId: z.string().uuid().nullable().optional(),
  isPrimary: z.boolean().default(false),
  notes: z.string().trim().max(1000).optional().default(""),
});

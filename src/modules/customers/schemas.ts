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

const latSchema = z
  .number()
  .finite()
  .min(-90, "Latitude must be between -90 and 90")
  .max(90, "Latitude must be between -90 and 90");

const lngSchema = z
  .number()
  .finite()
  .min(-180, "Longitude must be between -180 and 180")
  .max(180, "Longitude must be between -180 and 180");

export const customerGeoSourceSchema = z.enum([
  "manual",
  "gps_capture",
  "map_link",
  "geocoded",
]);

const geofenceRadiusSchema = z
  .number()
  .int("Geofence radius must be a whole number of meters")
  .min(20, "Geofence radius must be at least 20m")
  .max(5000, "Geofence radius must be at most 5000m");

const customerLocationBaseSchema = z.object({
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
  lat: latSchema.nullable().optional(),
  lng: lngSchema.nullable().optional(),
  geofenceRadiusM: geofenceRadiusSchema.optional(),
  geoSource: customerGeoSourceSchema.nullable().optional(),
});

export const customerLocationSchema = customerLocationBaseSchema
  .extend({
    geofenceRadiusM: geofenceRadiusSchema.optional().default(150),
  })
  .refine((data) => (data.lat != null) === (data.lng != null), {
    message: "Provide both latitude and longitude, or leave both empty.",
    path: ["lng"],
  });

export const updateCustomerLocationSchema = customerLocationBaseSchema
  .extend({
    locationId: z.string().uuid(),
  })
  .refine((data) => (data.lat != null) === (data.lng != null), {
    message: "Provide both latitude and longitude, or leave both empty.",
    path: ["lng"],
  });

import { z } from "zod";

export const updateCompanySchema = z.object({
  name: z.string().trim().min(2, "Company name is required").max(160),
  industry: z.string().trim().min(2).max(160),
  currency: z.string().trim().min(3).max(6),
  timezone: z.string().trim().min(2).max(80),
  contactEmail: z.string().trim().email().or(z.literal("")).optional().default(""),
  contactPhone: z.string().trim().max(40).optional().default(""),
  workingHours: z.record(
    z.string(),
    z.object({
      enabled: z.boolean(),
      start: z.string().nullable(),
      end: z.string().nullable(),
    })
  ),
});

export const systemConfigSchema = z.object({
  id: z.string().uuid().optional(),
  configType: z.string().trim().min(2).max(60),
  code: z
    .string()
    .trim()
    .min(2)
    .max(60)
    .regex(/^[a-z0-9_]+$/, "Code must be lowercase letters, numbers, or underscores"),
  label: z.string().trim().min(1).max(100),
  color: z.string().trim().min(2).max(30).default("slate"),
  sortOrder: z.number().int().min(0).max(999).default(0),
  isDefault: z.boolean().default(false),
  isActive: z.boolean().default(true),
});

export const inviteEmployeeSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required").max(140),
  email: z.string().trim().email("Valid email is required"),
  phone: z.string().trim().max(40).optional().default(""),
  designation: z.string().trim().min(2, "Designation is required").max(120),
  reportingManagerId: z.string().uuid().nullable().optional(),
  isFieldEligible: z.boolean().default(false),
  roleIds: z.array(z.string().uuid()).min(1, "Select at least one role"),
  capabilityIds: z.array(z.string().uuid()).default([]),
});

export const updateEmployeeSchema = z.object({
  employeeId: z.string().uuid(),
  fullName: z.string().trim().min(2).max(140),
  phone: z.string().trim().max(40).optional().default(""),
  designation: z.string().trim().min(2).max(120),
  reportingManagerId: z.string().uuid().nullable().optional(),
  isFieldEligible: z.boolean().default(false),
  status: z.enum(["invited", "active", "inactive"]),
  roleIds: z.array(z.string().uuid()).min(1, "At least one role is required"),
  capabilityIds: z.array(z.string().uuid()).default([]),
});

export const createRoleSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(50)
    .regex(/^[a-z0-9_]+$/, "Lowercase letters, numbers, and underscores only"),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).optional().default(""),
});

export const setEmployeePermissionOverrideSchema = z.object({
  employeeId: z.string().uuid(),
  permissionId: z.string().uuid(),
  effect: z.enum(["inherit", "allow", "deny"]),
});

export const updateOwnProfileSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required").max(140),
  phone: z.string().trim().max(40).optional().default(""),
});

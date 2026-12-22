"use server";

import { revalidatePath } from "next/cache";
import { requireActionAuthContext } from "@/core/auth/context";
import { toActionError, type ActionResult } from "@/core/errors/app-error";
import {
  createRoleSchema,
  inviteEmployeeSchema,
  setEmployeePermissionOverrideSchema,
  systemConfigSchema,
  updateCompanySchema,
  updateEmployeeSchema,
  updateOwnProfileSchema,
} from "./schemas";
import {
  createRole,
  generateEmployeeSetupLink,
  inviteEmployee,
  resendEmployeeInvite,
  setEmployeePermissionOverride,
  toggleRolePermission,
  updateCompanyProfile,
  updateEmployee,
  updateOwnProfile,
  upsertSystemConfig,
} from "./service";
import { seedCompanyDemoData } from "./seed-demo";

export async function updateCompanyProfileAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = updateCompanySchema.parse(raw);
    const updated = await updateCompanyProfile(ctx, parsed);
    revalidatePath("/admin/company");
    revalidatePath("/", "layout");
    return { ok: true, data: { id: updated.id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function upsertSystemConfigAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = systemConfigSchema.parse(raw);
    const saved = await upsertSystemConfig(ctx, parsed);
    revalidatePath("/admin/company");
    revalidatePath("/customers");
    return { ok: true, data: { id: saved.id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function inviteEmployeeAction(
  raw: unknown
): Promise<ActionResult<{ id: string; inviteSent: boolean }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = inviteEmployeeSchema.parse(raw);
    const res = await inviteEmployee(ctx, parsed);
    revalidatePath("/admin/employees");
    return { ok: true, data: { id: res.employee.id, inviteSent: res.inviteSent } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function updateEmployeeAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = updateEmployeeSchema.parse(raw);
    const updated = await updateEmployee(ctx, parsed);
    revalidatePath("/admin/employees");
    return { ok: true, data: { id: updated.id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function toggleRolePermissionAction(input: {
  roleId: string;
  permissionId: string;
  enabled: boolean;
}): Promise<ActionResult<void>> {
  try {
    const ctx = await requireActionAuthContext();
    await toggleRolePermission(ctx, input);
    revalidatePath("/admin/roles");
    return { ok: true, data: undefined };
  } catch (err) {
    return toActionError(err);
  }
}

export async function createRoleAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = createRoleSchema.parse(raw);
    const created = await createRole(ctx, parsed);
    revalidatePath("/admin/roles");
    return { ok: true, data: { id: created.id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function seedDemoDataAction(): Promise<
  ActionResult<{ summary: string; seededCounts: Record<string, number> }>
> {
  try {
    const ctx = await requireActionAuthContext();
    const res = await seedCompanyDemoData(ctx);
    revalidatePath("/", "layout");
    revalidatePath("/admin/employees");
    revalidatePath("/customers");
    revalidatePath("/catalog");
    revalidatePath("/machines");
    revalidatePath("/service/tickets");
    revalidatePath("/crm");
    revalidatePath("/knowledge");
    return { ok: true, data: res };
  } catch (err) {
    return toActionError(err);
  }
}

export async function setEmployeePermissionOverrideAction(
  raw: unknown
): Promise<ActionResult<void>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = setEmployeePermissionOverrideSchema.parse(raw);
    await setEmployeePermissionOverride(ctx, parsed);
    revalidatePath("/admin/employees");
    revalidatePath("/", "layout");
    return { ok: true, data: undefined };
  } catch (err) {
    return toActionError(err);
  }
}

export async function updateOwnProfileAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = updateOwnProfileSchema.parse(raw);
    const updated = await updateOwnProfile(ctx, parsed);
    revalidatePath("/settings");
    revalidatePath("/", "layout");
    return { ok: true, data: { id: updated.id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function generateEmployeeSetupLinkAction(
  employeeId: string
): Promise<ActionResult<{ setupUrl: string; email: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const result = await generateEmployeeSetupLink(ctx, employeeId);
    revalidatePath("/admin/employees");
    return { ok: true, data: result };
  } catch (err) {
    return toActionError(err);
  }
}

export async function resendEmployeeInviteAction(
  employeeId: string
): Promise<ActionResult<{ email: string; method: "invite" | "recovery" }>> {
  try {
    const ctx = await requireActionAuthContext();
    const result = await resendEmployeeInvite(ctx, employeeId);
    revalidatePath("/admin/employees");
    return { ok: true, data: result };
  } catch (err) {
    return toActionError(err);
  }
}

import type { z } from "zod";
import type { AuthContext } from "@/core/auth/context";
import { requirePermission } from "@/core/auth/context";
import { writeAuditLog } from "@/core/audit/audit-service";
import {
  createAdminSupabaseClient,
  createServerSupabaseClient,
} from "@/core/db/server";
import { generateNextScopedCode } from "@/core/db/code-generator";
import type {
  AuditLogRow,
  CapabilityRow,
  CompanyRow,
  EmployeeRow,
  PermissionRow,
  RoleRow,
  SystemConfigRow,
} from "@/core/db/types";
import { NotFoundError, ValidationError } from "@/core/errors/app-error";
import type {
  createRoleSchema,
  inviteEmployeeSchema,
  setEmployeePermissionOverrideSchema,
  systemConfigSchema,
  updateCompanySchema,
  updateEmployeeSchema,
  updateOwnProfileSchema,
} from "./schemas";

export interface EmployeeDirectoryItem extends EmployeeRow {
  roles: Array<{ id: string; code: string; name: string }>;
  capabilities: Array<{ id: string; code: string; name: string }>;
  reporting_manager: { id: string; full_name: string } | null;
}

export async function listEmployees(
  companyId: string,
  options?: { includeInactive?: boolean; search?: string }
): Promise<EmployeeDirectoryItem[]> {
  const supabase = await createServerSupabaseClient();

  let query = supabase
    .from("employees")
    .select(
      `
      *,
      employee_roles (role:roles (id, code, name)),
      employee_capabilities (capability:capabilities (id, code, name))
    `
    )
    .eq("company_id", companyId)
    .is("deleted_at", null)
    .order("full_name", { ascending: true });

  if (!options?.includeInactive) {
    query = query.neq("status", "inactive");
  }
  if (options?.search?.trim()) {
    const pattern = `%${options.search.trim()}%`;
    query = query.or(
      `full_name.ilike.${pattern},email.ilike.${pattern},designation.ilike.${pattern},employee_code.ilike.${pattern}`
    );
  }

  const [{ data, error }, { data: allNames }] = await Promise.all([
    query,
    supabase
      .from("employees")
      .select("id, full_name")
      .eq("company_id", companyId)
      .is("deleted_at", null),
  ]);
  if (error) {
    throw new Error(`Failed to fetch employees: ${error.message}`);
  }

  const managerLookup = new Map<string, { id: string; full_name: string }>();
  for (const m of (allNames ?? []) as Array<{ id: string; full_name: string }>) {
    managerLookup.set(m.id, { id: m.id, full_name: m.full_name });
  }

  return ((data ?? []) as Array<Record<string, unknown>>).map((row) => {
    const roleJoins = (row.employee_roles ?? []) as Array<{
      role: { id: string; code: string; name: string } | null;
    }>;
    const capJoins = (row.employee_capabilities ?? []) as Array<{
      capability: { id: string; code: string; name: string } | null;
    }>;
    const empRow = row as unknown as EmployeeRow;

    return {
      ...empRow,
      reporting_manager: empRow.reporting_manager_id
        ? (managerLookup.get(empRow.reporting_manager_id) ?? null)
        : null,
      roles: roleJoins.map((r) => r.role).filter(Boolean) as Array<{
        id: string;
        code: string;
        name: string;
      }>,
      capabilities: capJoins
        .map((c) => c.capability)
        .filter(Boolean) as Array<{ id: string; code: string; name: string }>,
    };
  });
}

export async function listSystemConfigs(
  companyId: string,
  configType?: string
): Promise<SystemConfigRow[]> {
  const supabase = await createServerSupabaseClient();
  let query = supabase
    .from("system_configs")
    .select("*")
    .eq("company_id", companyId)
    .order("config_type", { ascending: true })
    .order("sort_order", { ascending: true });

  if (configType) {
    query = query.eq("config_type", configType);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Failed to load system configs: ${error.message}`);
  }
  return (data ?? []) as SystemConfigRow[];
}

export async function updateCompanyProfile(
  ctx: AuthContext,
  input: z.infer<typeof updateCompanySchema>
): Promise<CompanyRow> {
  requirePermission(ctx, "admin", "edit");
  const supabase = await createServerSupabaseClient();

  const { data, error } = await supabase
    .from("companies")
    .update({
      name: input.name,
      industry: input.industry,
      currency: input.currency,
      timezone: input.timezone,
      contact_email: input.contactEmail || null,
      contact_phone: input.contactPhone || null,
      working_hours: input.workingHours,
    })
    .eq("id", ctx.company.id)
    .select("*")
    .single<CompanyRow>();

  if (error || !data) {
    throw new Error(`Failed to update company settings: ${error?.message ?? "Unknown error"}`);
  }

  await writeAuditLog(ctx, {
    action: "company.updated",
    entityType: "company",
    entityId: ctx.company.id,
    previousValues: {
      name: ctx.company.name,
      currency: ctx.company.currency,
      timezone: ctx.company.timezone,
    },
    newValues: {
      name: data.name,
      currency: data.currency,
      timezone: data.timezone,
    },
  });

  return data;
}

export async function upsertSystemConfig(
  ctx: AuthContext,
  input: z.infer<typeof systemConfigSchema>
): Promise<SystemConfigRow> {
  requirePermission(ctx, "admin", "edit");
  const supabase = await createServerSupabaseClient();

  if (input.isDefault) {
    await supabase
      .from("system_configs")
      .update({ is_default: false })
      .eq("company_id", ctx.company.id)
      .eq("config_type", input.configType);
  }

  const payload = {
    company_id: ctx.company.id,
    config_type: input.configType,
    code: input.code,
    label: input.label,
    color: input.color,
    sort_order: input.sortOrder,
    is_default: input.isDefault,
    is_active: input.isActive,
  };

  const query = input.id
    ? supabase
        .from("system_configs")
        .update(payload)
        .eq("id", input.id)
        .eq("company_id", ctx.company.id)
    : supabase.from("system_configs").insert(payload);

  const { data, error } = await query.select("*").single<SystemConfigRow>();
  if (error || !data) {
    throw new Error(`Failed to save configuration: ${error?.message ?? "Unknown error"}`);
  }

  await writeAuditLog(ctx, {
    action: input.id ? "system_config.updated" : "system_config.created",
    entityType: "system_config",
    entityId: data.id,
    newValues: payload,
  });

  return data;
}

async function generateEmployeeCode(companyId: string): Promise<string> {
  const supabase = await createServerSupabaseClient();
  return generateNextScopedCode(supabase, {
    table: "employees",
    column: "employee_code",
    companyId,
    prefix: "EMP",
    padLength: 3,
  });
}

export async function inviteEmployee(
  ctx: AuthContext,
  input: z.infer<typeof inviteEmployeeSchema>
): Promise<{ employee: EmployeeRow; inviteSent: boolean }> {
  requirePermission(ctx, "admin", "create");
  const supabase = await createServerSupabaseClient();
  const email = input.email.trim().toLowerCase();

  const { data: existing } = await supabase
    .from("employees")
    .select("id")
    .eq("company_id", ctx.company.id)
    .eq("email", email)
    .is("deleted_at", null)
    .maybeSingle();

  if (existing) {
    throw new ValidationError(`An employee with email ${email} already exists.`);
  }

  const employeeCode = await generateEmployeeCode(ctx.company.id);

  const { data: employee, error: insertError } = await supabase
    .from("employees")
    .insert({
      company_id: ctx.company.id,
      employee_code: employeeCode,
      full_name: input.fullName,
      email,
      phone: input.phone || null,
      designation: input.designation,
      reporting_manager_id: input.reportingManagerId ?? null,
      is_field_eligible: input.isFieldEligible,
      status: "invited",
      created_by: ctx.employee.id,
      updated_by: ctx.employee.id,
    })
    .select("*")
    .single<EmployeeRow>();

  if (insertError || !employee) {
    throw new Error(
      `Failed to create employee record: ${insertError?.message ?? "Unknown error"}`
    );
  }

  await Promise.all([
    supabase.from("employee_roles").insert(
      input.roleIds.map((roleId) => ({
        employee_id: employee.id,
        role_id: roleId,
      }))
    ),
    input.capabilityIds.length > 0
      ? supabase.from("employee_capabilities").insert(
          input.capabilityIds.map((capabilityId) => ({
            employee_id: employee.id,
            capability_id: capabilityId,
            proficiency_level: 3,
          }))
        )
      : Promise.resolve(),
  ]);

  let inviteSent = false;
  try {
    const adminClient = createAdminSupabaseClient();
    const redirectTo = `${
      process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"
    }/auth/callback?next=/auth/accept-invite`;

    const { data: inviteData, error: inviteError } =
      await adminClient.auth.admin.inviteUserByEmail(email, {
        redirectTo,
      });

    if (!inviteError && inviteData.user) {
      inviteSent = true;
      await adminClient.auth.admin.updateUserById(inviteData.user.id, {
        app_metadata: {
          company_id: ctx.company.id,
          employee_id: employee.id,
        },
      });
      await supabase
        .from("employees")
        .update({ auth_user_id: inviteData.user.id })
        .eq("id", employee.id)
        .eq("company_id", ctx.company.id);
    }
  } catch (err) {
    console.warn("[inviteEmployee] Auth invite skipped or failed:", err);
  }

  await writeAuditLog(ctx, {
    action: "employee.invited",
    entityType: "employee",
    entityId: employee.id,
    newValues: {
      employee_code: employee.employee_code,
      email: employee.email,
      designation: employee.designation,
      invite_sent: inviteSent,
    },
  });

  return { employee, inviteSent };
}

export async function updateEmployee(
  ctx: AuthContext,
  input: z.infer<typeof updateEmployeeSchema>
): Promise<EmployeeRow> {
  requirePermission(ctx, "admin", "edit");
  const supabase = await createServerSupabaseClient();

  const { data: existing } = await supabase
    .from("employees")
    .select("*")
    .eq("id", input.employeeId)
    .eq("company_id", ctx.company.id)
    .is("deleted_at", null)
    .maybeSingle<EmployeeRow>();

  if (!existing) {
    throw new NotFoundError("Employee");
  }

  if (input.employeeId === ctx.employee.id && input.status === "inactive") {
    throw new ValidationError("You cannot deactivate your own active account.");
  }

  const { data: updated, error } = await supabase
    .from("employees")
    .update({
      full_name: input.fullName,
      phone: input.phone || null,
      designation: input.designation,
      reporting_manager_id: input.reportingManagerId ?? null,
      is_field_eligible: input.isFieldEligible,
      status: input.status,
      updated_by: ctx.employee.id,
    })
    .eq("id", input.employeeId)
    .eq("company_id", ctx.company.id)
    .select("*")
    .single<EmployeeRow>();

  if (error || !updated) {
    throw new Error(`Failed to update employee: ${error?.message ?? "Unknown error"}`);
  }

  // Replace role and capability assignments
  await supabase
    .from("employee_roles")
    .delete()
    .eq("employee_id", input.employeeId);
  await supabase.from("employee_roles").insert(
    input.roleIds.map((roleId) => ({
      employee_id: input.employeeId,
      role_id: roleId,
    }))
  );

  await supabase
    .from("employee_capabilities")
    .delete()
    .eq("employee_id", input.employeeId);
  if (input.capabilityIds.length > 0) {
    await supabase.from("employee_capabilities").insert(
      input.capabilityIds.map((capabilityId) => ({
        employee_id: input.employeeId,
        capability_id: capabilityId,
        proficiency_level: 3,
      }))
    );
  }

  await writeAuditLog(ctx, {
    action: "employee.updated",
    entityType: "employee",
    entityId: updated.id,
    previousValues: {
      status: existing.status,
      designation: existing.designation,
    },
    newValues: {
      status: updated.status,
      designation: updated.designation,
      roleIds: input.roleIds,
      capabilityIds: input.capabilityIds,
    },
  });

  return updated;
}

export async function listRolesAndMatrix(ctx: AuthContext): Promise<{
  roles: Array<RoleRow & { permissionIds: string[] }>;
  permissions: PermissionRow[];
  capabilities: CapabilityRow[];
}> {
  requirePermission(ctx, "admin", "view");
  const supabase = await createServerSupabaseClient();

  const [rolesRes, permsRes, rolePermsRes, capsRes] = await Promise.all([
    supabase
      .from("roles")
      .select("*")
      .eq("company_id", ctx.company.id)
      .order("is_system", { ascending: false })
      .order("name", { ascending: true }),
    supabase
      .from("permissions")
      .select("*")
      .order("module", { ascending: true })
      .order("action", { ascending: true }),
    supabase.from("role_permissions").select("role_id, permission_id"),
    supabase
      .from("capabilities")
      .select("*")
      .eq("company_id", ctx.company.id)
      .order("category", { ascending: true })
      .order("name", { ascending: true }),
  ]);

  const rolePermMap = new Map<string, string[]>();
  for (const rp of rolePermsRes.data ?? []) {
    const list = rolePermMap.get(rp.role_id) ?? [];
    list.push(rp.permission_id);
    rolePermMap.set(rp.role_id, list);
  }

  const roles = ((rolesRes.data ?? []) as RoleRow[]).map((role) => ({
    ...role,
    permissionIds: rolePermMap.get(role.id) ?? [],
  }));

  return {
    roles,
    permissions: (permsRes.data ?? []) as PermissionRow[],
    capabilities: (capsRes.data ?? []) as CapabilityRow[],
  };
}

export async function toggleRolePermission(
  ctx: AuthContext,
  input: { roleId: string; permissionId: string; enabled: boolean }
): Promise<void> {
  requirePermission(ctx, "admin", "edit");
  const supabase = await createServerSupabaseClient();

  const { data: role } = await supabase
    .from("roles")
    .select("id, code, name")
    .eq("id", input.roleId)
    .eq("company_id", ctx.company.id)
    .maybeSingle<RoleRow>();

  if (!role) {
    throw new NotFoundError("Role");
  }

  if (role.code === "management_admin" && !input.enabled) {
    // Prevent accidentally locking out all admins from admin.edit / admin.view
    const { data: perm } = await supabase
      .from("permissions")
      .select("module, action")
      .eq("id", input.permissionId)
      .maybeSingle<PermissionRow>();

    if (perm?.module === "admin" && (perm.action === "edit" || perm.action === "view")) {
      throw new ValidationError(
        "Core administrative permissions cannot be removed from Management / Admin."
      );
    }
  }

  if (input.enabled) {
    await supabase.from("role_permissions").upsert({
      role_id: input.roleId,
      permission_id: input.permissionId,
    });
  } else {
    await supabase
      .from("role_permissions")
      .delete()
      .eq("role_id", input.roleId)
      .eq("permission_id", input.permissionId);
  }

  await writeAuditLog(ctx, {
    action: input.enabled ? "role_permission.granted" : "role_permission.revoked",
    entityType: "role",
    entityId: input.roleId,
    newValues: {
      role_name: role.name,
      permission_id: input.permissionId,
      enabled: input.enabled,
    },
  });
}

export async function createRole(
  ctx: AuthContext,
  input: z.infer<typeof createRoleSchema>
): Promise<RoleRow> {
  requirePermission(ctx, "admin", "create");
  const supabase = await createServerSupabaseClient();

  const { data, error } = await supabase
    .from("roles")
    .insert({
      company_id: ctx.company.id,
      code: input.code,
      name: input.name,
      description: input.description || null,
      is_system: false,
    })
    .select("*")
    .single<RoleRow>();

  if (error || !data) {
    throw new Error(`Failed to create role: ${error?.message ?? "Unknown error"}`);
  }

  await writeAuditLog(ctx, {
    action: "role.created",
    entityType: "role",
    entityId: data.id,
    newValues: { code: data.code, name: data.name },
  });

  return data;
}

export async function listAuditLogs(
  ctx: AuthContext,
  filters?: { entityType?: string; limit?: number }
): Promise<
  Array<
    AuditLogRow & {
      actor: { id: string; full_name: string; email: string } | null;
    }
  >
> {
  requirePermission(ctx, "admin", "audit_view");
  const supabase = await createServerSupabaseClient();

  let query = supabase
    .from("audit_logs")
    .select("*")
    .eq("company_id", ctx.company.id)
    .order("created_at", { ascending: false })
    .limit(filters?.limit ?? 100);

  if (filters?.entityType && filters.entityType !== "all") {
    query = query.eq("entity_type", filters.entityType);
  }

  const [logsRes, employeesRes] = await Promise.all([
    query,
    supabase
      .from("employees")
      .select("id, full_name, email")
      .eq("company_id", ctx.company.id),
  ]);

  if (logsRes.error) {
    throw new Error(`Failed to load audit logs: ${logsRes.error.message}`);
  }

  const empMap = new Map<string, { id: string; full_name: string; email: string }>();
  for (const emp of employeesRes.data ?? []) {
    empMap.set(emp.id, emp);
  }

  return ((logsRes.data ?? []) as AuditLogRow[]).map((log) => ({
    ...log,
    actor: log.actor_employee_id ? empMap.get(log.actor_employee_id) ?? null : null,
  }));
}

export async function listEmployeePermissionOverridesMap(
  ctx: AuthContext
): Promise<Record<string, Record<string, "allow" | "deny">>> {
  requirePermission(ctx, "admin", "view");
  const supabase = await createServerSupabaseClient();

  const { data: employees } = await supabase
    .from("employees")
    .select("id")
    .eq("company_id", ctx.company.id)
    .is("deleted_at", null);

  const empIds = (employees ?? []).map((e) => e.id);
  if (empIds.length === 0) return {};

  const { data: rows, error } = await supabase
    .from("employee_permission_overrides")
    .select("employee_id, permission_id, effect")
    .in("employee_id", empIds);

  if (error) {
    throw new Error(`Failed to fetch permission overrides: ${error.message}`);
  }

  const result: Record<string, Record<string, "allow" | "deny">> = {};
  for (const r of (rows ?? []) as Array<{
    employee_id: string;
    permission_id: string;
    effect: "allow" | "deny";
  }>) {
    if (!result[r.employee_id]) result[r.employee_id] = {};
    result[r.employee_id][r.permission_id] = r.effect;
  }
  return result;
}

export async function setEmployeePermissionOverride(
  ctx: AuthContext,
  input: z.infer<typeof setEmployeePermissionOverrideSchema>
): Promise<void> {
  requirePermission(ctx, "admin", "edit");
  const supabase = await createServerSupabaseClient();

  const { data: targetEmp } = await supabase
    .from("employees")
    .select("id, full_name")
    .eq("id", input.employeeId)
    .eq("company_id", ctx.company.id)
    .is("deleted_at", null)
    .maybeSingle<{ id: string; full_name: string }>();

  if (!targetEmp) {
    throw new NotFoundError("Employee");
  }

  if (input.effect === "inherit") {
    const { error } = await supabase
      .from("employee_permission_overrides")
      .delete()
      .eq("employee_id", input.employeeId)
      .eq("permission_id", input.permissionId);
    if (error) {
      throw new Error(`Failed to clear permission override: ${error.message}`);
    }
  } else {
    const { error } = await supabase
      .from("employee_permission_overrides")
      .upsert(
        {
          employee_id: input.employeeId,
          permission_id: input.permissionId,
          effect: input.effect,
        },
        { onConflict: "employee_id,permission_id" }
      );
    if (error) {
      throw new Error(`Failed to save permission override: ${error.message}`);
    }
  }

  await writeAuditLog(ctx, {
    action: "employee_permission_override.updated",
    entityType: "employee",
    entityId: input.employeeId,
    newValues: {
      employee_name: targetEmp.full_name,
      permission_id: input.permissionId,
      effect: input.effect,
    },
  });
}

export async function updateOwnProfile(
  ctx: AuthContext,
  input: z.infer<typeof updateOwnProfileSchema>
): Promise<EmployeeRow> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("employees")
    .update({
      full_name: input.fullName,
      phone: input.phone || null,
      updated_by: ctx.employee.id,
    })
    .eq("id", ctx.employee.id)
    .eq("company_id", ctx.company.id)
    .select("*")
    .single<EmployeeRow>();

  if (error || !data) {
    throw new Error(`Failed to update profile: ${error?.message ?? "Unknown"}`);
  }

  return data;
}

import { redirect } from "next/navigation";
import { cache } from "react";
import {
  createServerSupabaseClient,
  isSupabaseConfigured,
} from "@/core/db/server";
import type { CompanyRow, EmployeeRow } from "@/core/db/types";
import {
  PermissionError,
  UnauthorizedError,
} from "@/core/errors/app-error";
import {
  hasPermission,
  inferWorkspacePersona,
  resolveEffectivePermissions,
  type PermissionGrantInput,
  type PermissionKey,
  type PermissionOverrideInput,
  type WorkspacePersona,
} from "./permissions";

export interface AuthContext {
  authUserId: string;
  email: string;
  company: CompanyRow;
  employee: EmployeeRow;
  roles: Array<{ id: string; code: string; name: string }>;
  capabilities: Array<{
    id: string;
    code: string;
    name: string;
    category: string;
    proficiency_level: number;
  }>;
  permissions: PermissionKey[];
  persona: WorkspacePersona;
}

export const getCurrentAuthContext = cache(
  async (): Promise<AuthContext | null> => {
    if (!isSupabaseConfigured()) {
      return null;
    }

    const supabase = await createServerSupabaseClient();
    const { data: claimsData, error: claimsError } =
      await supabase.auth.getClaims();

    const authUserId = claimsData?.claims?.sub;
    const authEmail =
      typeof claimsData?.claims?.email === "string"
        ? claimsData.claims.email
        : undefined;

    if (claimsError || !authUserId) {
      return null;
    }

    const { data: employee, error: empError } = await supabase
      .from("employees")
      .select("*")
      .eq("auth_user_id", authUserId)
      .is("deleted_at", null)
      .maybeSingle<EmployeeRow>();

    if (empError || !employee || employee.status !== "active") {
      return null;
    }

    const [companyRes, rolesRes, capsRes, overridesRes] = await Promise.all([
      supabase
        .from("companies")
        .select("*")
        .eq("id", employee.company_id)
        .single<CompanyRow>(),
      supabase
        .from("employee_roles")
        .select(
          `
          role:roles (
            id,
            code,
            name,
            role_permissions (
              permission:permissions (module, action)
            )
          )
        `
        )
        .eq("employee_id", employee.id),
      supabase
        .from("employee_capabilities")
        .select(
          `
          proficiency_level,
          capability:capabilities (id, code, name, category)
        `
        )
        .eq("employee_id", employee.id),
      supabase
        .from("employee_permission_overrides")
        .select(
          `
          effect,
          permission:permissions (module, action)
        `
        )
        .eq("employee_id", employee.id),
    ]);

    if (companyRes.error || !companyRes.data) {
      return null;
    }

    const unwrapOne = <T>(val: T | T[] | null | undefined): T | null =>
      Array.isArray(val) ? (val[0] ?? null) : (val ?? null);

    const roles: AuthContext["roles"] = [];
    const roleGrants: PermissionGrantInput[] = [];

    for (const row of (rolesRes.data ?? []) as unknown as Array<{
      role:
        | {
            id: string;
            code: string;
            name: string;
            role_permissions?: Array<{
              permission:
                | { module: string; action: string }
                | Array<{ module: string; action: string }>
                | null;
            }>;
          }
        | Array<{
            id: string;
            code: string;
            name: string;
            role_permissions?: Array<{
              permission:
                | { module: string; action: string }
                | Array<{ module: string; action: string }>
                | null;
            }>;
          }>
        | null;
    }>) {
      const role = unwrapOne(row.role);
      if (!role) continue;
      roles.push({ id: role.id, code: role.code, name: role.name });
      for (const rp of role.role_permissions ?? []) {
        const perm = unwrapOne(rp.permission);
        if (perm) {
          roleGrants.push({
            module: perm.module,
            action: perm.action,
          });
        }
      }
    }

    const capabilities: AuthContext["capabilities"] = [];
    for (const row of (capsRes.data ?? []) as unknown as Array<{
      proficiency_level: number;
      capability:
        | { id: string; code: string; name: string; category: string }
        | Array<{ id: string; code: string; name: string; category: string }>
        | null;
    }>) {
      const cap = unwrapOne(row.capability);
      if (!cap) continue;
      capabilities.push({
        id: cap.id,
        code: cap.code,
        name: cap.name,
        category: cap.category,
        proficiency_level: row.proficiency_level,
      });
    }

    const overrides: PermissionOverrideInput[] = [];
    for (const row of (overridesRes.data ?? []) as unknown as Array<{
      effect: "allow" | "deny";
      permission:
        | { module: string; action: string }
        | Array<{ module: string; action: string }>
        | null;
    }>) {
      const perm = unwrapOne(row.permission);
      if (perm) {
        overrides.push({
          module: perm.module,
          action: perm.action,
          effect: row.effect,
        });
      }
    }

    const effectiveSet = resolveEffectivePermissions({
      employeeStatus: employee.status,
      deletedAt: employee.deleted_at,
      roleGrants,
      overrides,
    });

    const persona = inferWorkspacePersona({
      roleCodes: roles.map((r) => r.code),
      capabilityCodes: capabilities.map((c) => c.code),
      permissions: effectiveSet,
    });

    return {
      authUserId,
      email: authEmail ?? employee.email,
      company: companyRes.data,
      employee,
      roles,
      capabilities,
      permissions: Array.from(effectiveSet),
      persona,
    };
  }
);

export async function requirePageAuthContext(): Promise<AuthContext> {
  const ctx = await getCurrentAuthContext();
  if (!ctx) {
    redirect("/login");
  }
  return ctx;
}

export async function requireActionAuthContext(): Promise<AuthContext> {
  const ctx = await getCurrentAuthContext();
  if (!ctx) {
    throw new UnauthorizedError("Your session has expired or your account is inactive.");
  }
  return ctx;
}

export function requirePermission(
  ctx: AuthContext,
  module: string,
  action: string
): void {
  if (!hasPermission(ctx.permissions, module, action)) {
    throw new PermissionError(module, action);
  }
}

export function can(ctx: AuthContext, module: string, action: string): boolean {
  return hasPermission(ctx.permissions, module, action);
}

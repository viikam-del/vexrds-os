import type { OverrideEffect } from "@/core/db/types";

export const APP_MODULES = [
  "customers",
  "crm",
  "service",
  "calendar",
  "tasks",
  "catalog",
  "analytics",
  "attendance",
  "admin",
] as const;

export type AppModule = (typeof APP_MODULES)[number];

export type PermissionKey = `${string}.${string}`;

export interface PermissionGrantInput {
  module: string;
  action: string;
}

export interface PermissionOverrideInput extends PermissionGrantInput {
  effect: OverrideEffect;
}

export function permissionKey(module: string, action: string): PermissionKey {
  return `${module}.${action}`;
}

/**
 * Pure permission resolution matching PostgreSQL `private.has_permission()`:
 * 1. Inactive or deleted employees receive zero permissions.
 * 2. Role permissions are unioned across all assigned roles.
 * 3. Explicit per-employee overrides (`allow` / `deny`) take precedence;
 *    `deny` always wins over `allow` or role grants.
 */
export function resolveEffectivePermissions(params: {
  employeeStatus: string;
  deletedAt: string | null;
  roleGrants: PermissionGrantInput[];
  overrides: PermissionOverrideInput[];
}): Set<PermissionKey> {
  if (params.employeeStatus !== "active" || params.deletedAt !== null) {
    return new Set();
  }

  const effective = new Set<PermissionKey>();

  for (const grant of params.roleGrants) {
    effective.add(permissionKey(grant.module, grant.action));
  }

  // Apply explicit allows first, then explicit denies so deny always wins
  for (const override of params.overrides) {
    if (override.effect === "allow") {
      effective.add(permissionKey(override.module, override.action));
    }
  }
  for (const override of params.overrides) {
    if (override.effect === "deny") {
      effective.delete(permissionKey(override.module, override.action));
    }
  }

  return effective;
}

export function hasPermission(
  permissions: Iterable<PermissionKey> | ReadonlySet<PermissionKey>,
  module: string,
  action: string
): boolean {
  const key = permissionKey(module, action);
  if (permissions instanceof Set) {
    return permissions.has(key);
  }
  for (const item of permissions) {
    if (item === key) return true;
  }
  return false;
}

export type WorkspacePersona =
  | "management"
  | "head_engineer"
  | "engineer"
  | "sales"
  | "operations";

export function inferWorkspacePersona(params: {
  roleCodes: string[];
  capabilityCodes: string[];
  permissions: ReadonlySet<PermissionKey>;
}): WorkspacePersona {
  const roles = new Set(params.roleCodes);
  if (
    roles.has("management_admin") ||
    hasPermission(params.permissions, "admin", "audit_view")
  ) {
    return "management";
  }
  if (
    roles.has("head_engineer") ||
    params.capabilityCodes.includes("dispatch_lead")
  ) {
    return "head_engineer";
  }
  if (
    roles.has("field_engineer") ||
    params.capabilityCodes.some((c) =>
      [
        "dtf_specialist",
        "sublimation_specialist",
        "uv_specialist",
        "installation_commissioning",
      ].includes(c)
    )
  ) {
    return "engineer";
  }
  if (roles.has("sales_rep") || hasPermission(params.permissions, "crm", "assign")) {
    return "sales";
  }
  return "operations";
}

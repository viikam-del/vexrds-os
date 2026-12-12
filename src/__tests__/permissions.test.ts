import { describe, expect, it } from "vitest";
import {
  hasPermission,
  inferWorkspacePersona,
  resolveEffectivePermissions,
} from "@/core/auth/permissions";

describe("resolveEffectivePermissions", () => {
  it("denies all permissions when employee is inactive or soft-deleted", () => {
    const inactive = resolveEffectivePermissions({
      employeeStatus: "inactive",
      deletedAt: null,
      roleGrants: [{ module: "customers", action: "view" }],
      overrides: [{ module: "admin", action: "view", effect: "allow" }],
    });
    expect(inactive.size).toBe(0);

    const deleted = resolveEffectivePermissions({
      employeeStatus: "active",
      deletedAt: "2026-12-01T00:00:00Z",
      roleGrants: [{ module: "customers", action: "view" }],
      overrides: [],
    });
    expect(deleted.size).toBe(0);
  });

  it("unions multi-role grants and applies allow/deny overrides with deny winning", () => {
    const perms = resolveEffectivePermissions({
      employeeStatus: "active",
      deletedAt: null,
      roleGrants: [
        { module: "service", action: "view" },
        { module: "service", action: "edit" },
        { module: "customers", action: "view" },
      ],
      overrides: [
        { module: "crm", action: "create", effect: "allow" },
        { module: "service", action: "edit", effect: "deny" },
      ],
    });

    expect(hasPermission(perms, "service", "view")).toBe(true);
    expect(hasPermission(perms, "crm", "create")).toBe(true);
    expect(hasPermission(perms, "service", "edit")).toBe(false);
    expect(hasPermission(perms, "admin", "delete")).toBe(false);
  });
});

describe("inferWorkspacePersona", () => {
  it("routes hybrid roles to the most appropriate primary workspace", () => {
    const engPerms = resolveEffectivePermissions({
      employeeStatus: "active",
      deletedAt: null,
      roleGrants: [{ module: "service", action: "view" }],
      overrides: [],
    });

    expect(
      inferWorkspacePersona({
        roleCodes: ["field_engineer"],
        capabilityCodes: ["dtf_specialist", "technical_demo"],
        permissions: engPerms,
      })
    ).toBe("engineer");

    expect(
      inferWorkspacePersona({
        roleCodes: ["management_admin"],
        capabilityCodes: [],
        permissions: engPerms,
      })
    ).toBe("management");
  });
});

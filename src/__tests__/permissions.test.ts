import { describe, expect, it } from "vitest";
import {
  hasPermission,
  inferWorkspacePersona,
  resolveEffectivePermissions,
} from "@/core/auth/permissions";
import { getMobileBottomNavItems } from "@/components/layout/nav-config";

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

describe("getMobileBottomNavItems", () => {
  it("avoids duplicate service tabs for hybrid/admin users and surfaces Sales + Tickets", () => {
    const items = getMobileBottomNavItems([
      "crm.view",
      "service.view",
      "service.assign",
      "catalog.view",
      "calendar.view",
      "customers.view",
    ]);

    expect(items.map((i) => ({ label: i.label, href: i.href }))).toEqual([
      { label: "Home", href: "/" },
      { label: "Sales", href: "/crm" },
      { label: "Tickets", href: "/service/tickets" },
      { label: "KB", href: "/knowledge" },
    ]);
  });

  it("gives pure field engineers Calendar + Field + KB and pure sales reps Sales + Pipeline + Customers", () => {
    const fieldOnly = getMobileBottomNavItems([
      "service.view",
      "calendar.view",
      "catalog.view",
    ]);
    expect(fieldOnly.map((i) => ({ label: i.label, href: i.href }))).toEqual([
      { label: "Home", href: "/" },
      { label: "Calendar", href: "/calendar" },
      { label: "Field", href: "/service/my-day" },
      { label: "KB", href: "/knowledge" },
    ]);

    const salesOnly = getMobileBottomNavItems([
      "crm.view",
      "customers.view",
      "calendar.view",
    ]);
    expect(salesOnly.map((i) => ({ label: i.label, href: i.href }))).toEqual([
      { label: "Home", href: "/" },
      { label: "Sales", href: "/crm" },
      { label: "Pipeline", href: "/crm/pipeline" },
      { label: "Customers", href: "/customers" },
    ]);
  });

  it("surfaces one-tap Attendance on mobile bottom nav across personas when attendance permissions are granted", () => {
    const fieldWithAttendance = getMobileBottomNavItems([
      "service.view",
      "calendar.view",
      "catalog.view",
      "attendance.view_own",
      "attendance.punch",
    ]);
    expect(
      fieldWithAttendance.map((i) => ({ label: i.label, href: i.href }))
    ).toEqual([
      { label: "Home", href: "/" },
      { label: "Field", href: "/service/my-day" },
      { label: "Calendar", href: "/calendar" },
      { label: "Attendance", href: "/attendance" },
    ]);

    const salesWithAttendance = getMobileBottomNavItems([
      "crm.view",
      "customers.view",
      "calendar.view",
      "attendance.view_own",
      "attendance.punch",
    ]);
    expect(
      salesWithAttendance.map((i) => ({ label: i.label, href: i.href }))
    ).toEqual([
      { label: "Home", href: "/" },
      { label: "Sales", href: "/crm" },
      { label: "Pipeline", href: "/crm/pipeline" },
      { label: "Attendance", href: "/attendance" },
    ]);
  });
});

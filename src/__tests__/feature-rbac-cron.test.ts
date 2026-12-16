import { describe, expect, it, vi } from "vitest";
import { hasPermission, resolveEffectivePermissions } from "@/core/auth/permissions";
import { GET as cronGet } from "@/app/api/cron/automation/route";

describe("Multi-persona RBAC permission boundaries", () => {
  const salesPerms = resolveEffectivePermissions({
    employeeStatus: "active",
    deletedAt: null,
    roleGrants: [
      { module: "crm", action: "view" },
      { module: "crm", action: "create" },
      { module: "crm", action: "edit" },
      { module: "calendar", action: "view" },
      { module: "calendar", action: "create" },
      { module: "customers", action: "view" },
    ],
    overrides: [],
  });

  const fieldEngineerPerms = resolveEffectivePermissions({
    employeeStatus: "active",
    deletedAt: null,
    roleGrants: [
      { module: "service", action: "view" },
      { module: "service", action: "edit" },
      { module: "calendar", action: "view" },
      { module: "catalog", action: "view" },
    ],
    overrides: [],
  });

  const headEngineerPerms = resolveEffectivePermissions({
    employeeStatus: "active",
    deletedAt: null,
    roleGrants: [
      { module: "service", action: "view" },
      { module: "service", action: "create" },
      { module: "service", action: "assign" },
      { module: "service", action: "edit" },
      { module: "calendar", action: "view" },
      { module: "calendar", action: "override_conflict" },
      { module: "admin", action: "approve" },
    ],
    overrides: [],
  });

  it("enforces conflict override & approval privileges between field engineer and head engineer", () => {
    expect(hasPermission(fieldEngineerPerms, "calendar", "override_conflict")).toBe(false);
    expect(hasPermission(fieldEngineerPerms, "admin", "approve")).toBe(false);
    expect(hasPermission(headEngineerPerms, "calendar", "override_conflict")).toBe(true);
    expect(hasPermission(headEngineerPerms, "admin", "approve")).toBe(true);
  });

  it("enforces inventory editing and AMC creation restrictions for sales vs service", () => {
    expect(hasPermission(salesPerms, "crm", "edit")).toBe(true);
    expect(hasPermission(salesPerms, "service", "assign")).toBe(false);
    expect(hasPermission(fieldEngineerPerms, "service", "view")).toBe(true);
    expect(hasPermission(fieldEngineerPerms, "catalog", "edit")).toBe(false);
  });
});

describe("Vercel Cron Automation endpoint security", () => {
  it("rejects unauthenticated requests without valid CRON_SECRET", async () => {
    vi.stubEnv("CRON_SECRET", "super-secret-cron-token-2026");

    const noAuthReq = new Request("http://localhost:3000/api/cron/automation");
    const resMissing = await cronGet(noAuthReq);
    expect(resMissing.status).toBe(401);

    const wrongAuthReq = new Request("http://localhost:3000/api/cron/automation", {
      headers: { Authorization: "Bearer wrong-token" },
    });
    const resWrong = await cronGet(wrongAuthReq);
    expect(resWrong.status).toBe(401);

    vi.unstubAllEnvs();
  });
});

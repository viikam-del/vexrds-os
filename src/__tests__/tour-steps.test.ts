import { describe, expect, it } from "vitest";
import type { AuthContext } from "@/core/auth/context";
import { buildPlatformTourSteps } from "@/lib/tour-steps";

function makeAuth(overrides: Partial<AuthContext>): AuthContext {
  return {
    authUserId: "auth-1",
    email: "rajesh@vexrds.com",
    company: {
      id: "comp-1",
      name: "VEXRDS Print Tech",
      slug: "vexrds",
      industry: "Printing Machinery",
      currency: "INR",
      timezone: "Asia/Kolkata",
      contact_email: null,
      contact_phone: null,
      working_hours: {},
      address: {},
      logo_storage_path: null,
      settings: {},
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    },
    employee: {
      id: "emp-1",
      company_id: "comp-1",
      auth_user_id: "auth-1",
      employee_code: "EMP-0001",
      full_name: "Rajesh Mehta",
      email: "rajesh@vexrds.com",
      phone: null,
      designation: "Engineer",
      reporting_manager_id: null,
      avatar_storage_path: null,
      is_field_eligible: true,
      status: "active",
      working_hours_override: null,
      notification_preferences: {},
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
      deleted_at: null,
    },
    roles: [],
    capabilities: [],
    permissions: [],
    persona: "operations",
    ...overrides,
  };
}

describe("buildPlatformTourSteps", () => {
  it("tailors steps for a field engineer without admin or CRM modules", () => {
    const steps = buildPlatformTourSteps(
      makeAuth({
        persona: "engineer",
        permissions: ["service.view", "catalog.view", "calendar.view"],
      })
    );

    const ids = steps.map((s) => s.id);
    expect(ids).toContain("welcome");
    expect(ids).toContain("service-field");
    expect(ids).toContain("machines-catalog");
    expect(ids).toContain("calendar-tasks");
    expect(ids).not.toContain("crm-pipeline");
    expect(ids).not.toContain("admin-setup");
    expect(ids).not.toContain("management");
  });

  it("includes CRM, Management, and Admin steps for full management users", () => {
    const steps = buildPlatformTourSteps(
      makeAuth({
        persona: "management",
        permissions: [
          "crm.view",
          "service.view",
          "calendar.view",
          "catalog.view",
          "analytics.view",
          "admin.view",
        ],
      })
    );

    const ids = steps.map((s) => s.id);
    expect(ids).toContain("crm-pipeline");
    expect(ids).toContain("management");
    expect(ids).toContain("admin-setup");
    expect(steps[0].title).toContain("Rajesh");
    expect(steps[0].title).toContain("VEXRDS Print Tech");
  });
});

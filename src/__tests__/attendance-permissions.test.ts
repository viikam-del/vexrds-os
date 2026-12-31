import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  APP_MODULES,
  hasPermission,
  resolveEffectivePermissions,
} from "@/core/auth/permissions";

const ATTENDANCE_ACTIONS = [
  "view_own",
  "punch",
  "view_team",
  "view_all",
  "view_pii",
  "manage",
  "approve",
  "export",
] as const;

const HEAD_ENGINEER_ATTENDANCE_ACTIONS = [
  "view_own",
  "punch",
  "view_team",
  "approve",
] as const;

const HEAD_ENGINEER_DENIED_ACTIONS = [
  "view_pii",
  "view_all",
  "manage",
  "export",
] as const;

const MIGRATION_PATH = resolve(
  process.cwd(),
  "supabase/migrations/0019_attendance_and_geo.sql"
);

describe("Attendance permissions & RBAC contract", () => {
  it("registers attendance in APP_MODULES", () => {
    expect(APP_MODULES).toContain("attendance");
  });

  it("grants management_admin all 8 attendance permissions", () => {
    const adminPerms = resolveEffectivePermissions({
      employeeStatus: "active",
      deletedAt: null,
      roleGrants: ATTENDANCE_ACTIONS.map((action) => ({
        module: "attendance",
        action,
      })),
      overrides: [],
    });

    for (const action of ATTENDANCE_ACTIONS) {
      expect(hasPermission(adminPerms, "attendance", action)).toBe(true);
    }
    expect(adminPerms.size).toBe(8);
  });

  it("grants head_engineer only view_own, punch, view_team, and approve (no PII/all/manage/export)", () => {
    const headEngPerms = resolveEffectivePermissions({
      employeeStatus: "active",
      deletedAt: null,
      roleGrants: HEAD_ENGINEER_ATTENDANCE_ACTIONS.map((action) => ({
        module: "attendance",
        action,
      })),
      overrides: [],
    });

    for (const action of HEAD_ENGINEER_ATTENDANCE_ACTIONS) {
      expect(hasPermission(headEngPerms, "attendance", action)).toBe(true);
    }
    for (const action of HEAD_ENGINEER_DENIED_ACTIONS) {
      expect(hasPermission(headEngPerms, "attendance", action)).toBe(false);
    }
  });

  it("removes attendance.view_pii when an explicit deny override is applied", () => {
    const perms = resolveEffectivePermissions({
      employeeStatus: "active",
      deletedAt: null,
      roleGrants: ATTENDANCE_ACTIONS.map((action) => ({
        module: "attendance",
        action,
      })),
      overrides: [{ module: "attendance", action: "view_pii", effect: "deny" }],
    });

    expect(hasPermission(perms, "attendance", "view_pii")).toBe(false);
    expect(hasPermission(perms, "attendance", "view_all")).toBe(true);
    expect(hasPermission(perms, "attendance", "manage")).toBe(true);
  });

  it("seeds all 8 permissions, role defaults, RPC grants, and storage isolation in migration 0019", () => {
    const sql = readFileSync(MIGRATION_PATH, "utf8");

    for (const action of ATTENDANCE_ACTIONS) {
      expect(sql).toContain(`('attendance', '${action}'`);
    }

    // Check role grants match spec in migration 0019
    expect(sql).toMatch(
      /v_role_head_eng[\s\S]*?'attendance'[\s\S]*?'view_own',\s*'punch',\s*'view_team',\s*'approve'/
    );
    expect(sql).toMatch(
      /v_role_eng[\s\S]*?'attendance'[\s\S]*?'view_own',\s*'punch'/
    );
    expect(sql).toMatch(
      /v_role_sales[\s\S]*?'attendance'[\s\S]*?'view_own',\s*'punch'/
    );
    expect(sql).toMatch(
      /v_role_ops[\s\S]*?'attendance'[\s\S]*?'view_own',\s*'punch'/
    );

    // Ensure all 7 new tables enable RLS
    const tables = [
      "attendance_policies",
      "employee_attendance_profiles",
      "attendance_days",
      "location_checkpoints",
      "company_holidays",
      "leave_requests",
      "leave_balances",
    ];
    for (const table of tables) {
      expect(sql).toContain(`CREATE TABLE public.${table}`);
      expect(sql).toContain(
        `ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`
      );
    }

    // Ensure all 3 RPCs revoke from PUBLIC, anon and grant to authenticated
    const rpcs = [
      "pin_customer_location_coords(UUID, DOUBLE PRECISION, DOUBLE PRECISION, TEXT)",
      "decide_leave_request(UUID, TEXT, TEXT)",
      "decide_attendance_regularization(UUID, TEXT, TEXT)",
    ];
    for (const sig of rpcs) {
      expect(sql).toContain(`REVOKE ALL ON FUNCTION public.${sig} FROM PUBLIC, anon;`);
      expect(sql).toContain(`GRANT EXECUTE ON FUNCTION public.${sig} TO authenticated;`);
    }

    // Ensure private attendance-selfies bucket exists with no UPDATE/DELETE/ALL policy on storage.objects
    expect(sql).toContain("'attendance-selfies', 'attendance-selfies', false, 5242880");
    expect(sql).not.toMatch(
      /ON\s+storage\.objects\s+FOR\s+(?:UPDATE|DELETE|ALL)[^;]*'attendance-selfies'/i
    );

    // Ensure location_checkpoints is append-only (no UPDATE/DELETE/ALL policies)
    expect(sql).not.toMatch(
      /FOR\s+(?:UPDATE|DELETE|ALL)\s+ON\s+public\.location_checkpoints/i
    );
  });
});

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

    // Ensure all 4 RPCs (3 mutating + checkpoint PII reader) revoke from PUBLIC, anon and grant to authenticated
    const rpcs = [
      "pin_customer_location_coords(UUID, DOUBLE PRECISION, DOUBLE PRECISION, TEXT)",
      "decide_leave_request(UUID, TEXT, TEXT)",
      "decide_attendance_regularization(UUID, TEXT, TEXT)",
      "get_checkpoint_pii(UUID[])",
    ];
    for (const sig of rpcs) {
      expect(sql).toContain(`REVOKE ALL ON FUNCTION public.${sig} FROM PUBLIC, anon;`);
      expect(sql).toContain(`GRANT EXECUTE ON FUNCTION public.${sig} TO authenticated;`);
    }

    // Ensure confused-deputy protections on leave_requests -> approval_requests link
    expect(sql).toMatch(
      /CREATE POLICY "leave_requests_insert_self"[\s\S]*?approval_request_id IS NULL/
    );
    const approvalSyncMatches = sql.match(
      /AND request_type = 'leave_request'\s+AND entity_type = 'leave_request'\s+AND entity_id = v_lr\.id\s+AND requested_by = v_lr\.employee_id/g
    );
    expect(approvalSyncMatches?.length).toBe(3);

    // Ensure guard_approval_request_update and guard_leave_request_update are SECURITY INVOKER
    const approvalGuardBlock = sql.match(
      /CREATE OR REPLACE FUNCTION private\.guard_approval_request_update\(\)[\s\S]*?\$\$;/
    )?.[0];
    expect(approvalGuardBlock).toBeDefined();
    expect(approvalGuardBlock?.split("AS $$")[0]).not.toContain("SECURITY DEFINER");
    expect(approvalGuardBlock).toContain("current_user IN ('authenticated', 'anon')");
    expect(approvalGuardBlock).toContain("OLD.status = 'approved'");
    expect(approvalGuardBlock).toContain("private.has_permission('attendance', 'manage')");

    const leaveGuardBlock = sql.match(
      /CREATE OR REPLACE FUNCTION private\.guard_leave_request_update\(\)[\s\S]*?\$\$;/
    )?.[0];
    expect(leaveGuardBlock).toBeDefined();
    expect(leaveGuardBlock?.split("AS $$")[0]).not.toContain("SECURITY DEFINER");
    expect(leaveGuardBlock).toContain("NEW.employee_id = v_emp_id");
    expect(leaveGuardBlock).toContain("current_user IN ('authenticated', 'anon')");

    // Ensure attendance_days self-insert blocks leave/holiday/week_off and self-update locks computed_status
    expect(sql).toMatch(
      /attendance_days_insert_manage_or_self[\s\S]*?status NOT IN \('paid_leave', 'unpaid_leave', 'holiday', 'week_off'\)[\s\S]*?leave_portion = 'none'[\s\S]*?leave_pay_type IS NULL/
    );
    expect(sql).toContain("NEW.computed_status IS DISTINCT FROM OLD.computed_status");

    // Ensure location_checkpoints blocks SELECT on PII columns at DB boundary
    expect(sql).toContain("REVOKE SELECT ON public.location_checkpoints FROM PUBLIC, anon, authenticated;");
    const grantSelectCols = sql.match(
      /GRANT SELECT \(([\s\S]*?)\) ON public\.location_checkpoints TO authenticated;/
    )?.[1];
    expect(grantSelectCols).toBeDefined();
    expect(grantSelectCols).not.toContain("distance_from_home_m");
    expect(grantSelectCols).not.toContain("selfie_storage_path");

    // Ensure location_checkpoints_insert_self validates selfie path, verification fields, and FK ownership
    expect(sql).toMatch(
      /location_checkpoints_insert_self[\s\S]*?selfie_storage_path LIKE[\s\S]*?verification_status = 'not_checked'[\s\S]*?verification_score IS NULL[\s\S]*?public\.attendance_days[\s\S]*?public\.service_visits[\s\S]*?public\.calendar_events/
    );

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

import type { AuthContext } from "@/core/auth/context";
import { requirePermission } from "@/core/auth/context";
import { hasPermission } from "@/core/auth/permissions";
import { logActivity } from "@/core/activity/activity-service";
import { writeAuditLog } from "@/core/audit/audit-service";
import { createAdminSupabaseClient, createServerSupabaseClient } from "@/core/db/server";
import type { AutomationRuleRow } from "@/core/db/types";
import { PermissionError } from "@/core/errors/app-error";
import { createNotification } from "@/core/notifications/notification-service";
import { dispatchWebPushForNotifications } from "@/core/notifications/push-service";
import {
  runAttendanceAlertsNow,
  runAttendanceAlertsWithClient,
} from "@/modules/attendance/alerts-runner";
import {
  computePredictiveMaintenance,
  type MachinePredictiveAssessment,
} from "./predictive";

export async function getPredictiveAndAutomationOverview(ctx: AuthContext): Promise<{
  assessments: MachinePredictiveAssessment[];
  rules: AutomationRuleRow[];
  canManageRules: boolean;
  canRunRules: boolean;
}> {
  const canViewService = hasPermission(ctx.permissions, "service", "view");
  const canViewAnalytics = hasPermission(ctx.permissions, "analytics", "view");
  const canViewCatalog = hasPermission(ctx.permissions, "catalog", "view");

  if (!canViewService && !canViewAnalytics && !canViewCatalog) {
    throw new PermissionError("service", "view");
  }

  const supabase = await createServerSupabaseClient();
  const canSeeRules =
    canViewAnalytics || hasPermission(ctx.permissions, "admin", "view");

  const [machinesRes, ticketsRes, visitsRes, rulesRes] = await Promise.all([
    supabase
      .from("machine_instances")
      .select(
        "id, machine_code, model_name, brand, serial_number, customer_id, installation_date, warranty_end_date, operational_status, customer:customers!machine_instances_customer_id_fkey (business_name)"
      )
      .eq("company_id", ctx.company.id)
      .is("deleted_at", null),
    supabase
      .from("service_tickets")
      .select(
        "id, machine_id, machine_serial_snapshot, service_category_code, status_code, priority, reported_at"
      )
      .eq("company_id", ctx.company.id)
      .is("deleted_at", null),
    supabase
      .from("service_visits")
      .select(
        "id, ticket_id, visit_status, service_end_at, parts_used:visit_parts_used (id)"
      )
      .eq("company_id", ctx.company.id),
    canSeeRules
      ? supabase
          .from("automation_rules")
          .select("*")
          .eq("company_id", ctx.company.id)
          .order("rule_code", { ascending: true })
      : Promise.resolve({ data: [] }),
  ]);

  const machines = ((machinesRes.data ?? []) as unknown as Array<{
    id: string;
    machine_code: string;
    model_name: string;
    brand: string;
    serial_number: string | null;
    customer_id: string;
    installation_date: string | null;
    warranty_end_date: string | null;
    operational_status: string;
    customer: { business_name: string } | null;
  }>).map((m) => ({
    ...m,
    customer_name: m.customer?.business_name ?? "Customer",
  }));

  const visits = ((visitsRes.data ?? []) as unknown as Array<{
    id: string;
    ticket_id: string;
    visit_status: string;
    service_end_at: string | null;
    parts_used: Array<{ id: string }>;
  }>).map((v) => ({
    id: v.id,
    ticket_id: v.ticket_id,
    visit_status: v.visit_status,
    service_end_at: v.service_end_at,
    parts_count: v.parts_used?.length ?? 0,
  }));

  const assessments = computePredictiveMaintenance({
    machines,
    tickets: (ticketsRes.data ?? []) as Array<{
      id: string;
      machine_id: string | null;
      machine_serial_snapshot: string | null;
      service_category_code: string;
      status_code: string;
      priority: string;
      reported_at: string;
    }>,
    visits,
  });

  return {
    assessments,
    rules: (rulesRes.data ?? []) as AutomationRuleRow[],
    canManageRules: hasPermission(ctx.permissions, "admin", "edit"),
    canRunRules:
      hasPermission(ctx.permissions, "admin", "edit") ||
      hasPermission(ctx.permissions, "analytics", "export"),
  };
}

export async function toggleAutomationRule(
  ctx: AuthContext,
  id: string,
  isActive: boolean
): Promise<AutomationRuleRow> {
  requirePermission(ctx, "admin", "edit");
  const supabase = await createServerSupabaseClient();

  const { data, error } = await supabase
    .from("automation_rules")
    .update({ is_active: isActive, updated_by: ctx.employee.id })
    .eq("company_id", ctx.company.id)
    .eq("id", id)
    .select("*")
    .single<AutomationRuleRow>();

  if (error || !data) {
    throw new Error(`Failed to toggle automation rule: ${error?.message ?? "Not found"}`);
  }

  await writeAuditLog(ctx, {
    action: "automation_rule.toggled",
    entityType: "automation_rule",
    entityId: data.id,
    newValues: { rule_code: data.rule_code, is_active: data.is_active },
  });

  return data;
}

export async function runAutomationRulesNow(
  ctx: AuthContext
): Promise<{ rulesEvaluated: number; notificationsCreated: number }> {
  const canRun =
    hasPermission(ctx.permissions, "admin", "edit") ||
    hasPermission(ctx.permissions, "analytics", "export");
  if (!canRun) {
    throw new PermissionError("analytics", "export");
  }

  const supabase = await createServerSupabaseClient();
  const { data: rulesData } = await supabase
    .from("automation_rules")
    .select("*")
    .eq("company_id", ctx.company.id)
    .eq("is_active", true);

  const rules = (rulesData ?? []) as AutomationRuleRow[];
  const attendanceAlertRes = await runAttendanceAlertsNow(ctx);
  if (rules.length === 0) {
    return {
      rulesEvaluated: 0,
      notificationsCreated: attendanceAlertRes.notificationsCreated,
    };
  }

  const overview = await getPredictiveAndAutomationOverview(ctx);
  const now = new Date();
  const sinceIso = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();

  const [{ data: existingNotifs }, { data: openTickets }, { data: followUps }] =
    await Promise.all([
      supabase
        .from("notifications")
        .select("type, entity_id")
        .eq("company_id", ctx.company.id)
        .gte("created_at", sinceIso),
      supabase
        .from("service_tickets")
        .select("id, ticket_number, priority, status_code, primary_engineer_id, reported_at")
        .eq("company_id", ctx.company.id)
        .is("deleted_at", null)
        .is("primary_engineer_id", null)
        .in("priority", ["urgent", "high"]),
      supabase
        .from("follow_ups")
        .select("id, title, assigned_to, due_at, status")
        .eq("company_id", ctx.company.id)
        .eq("status", "pending")
        .is("deleted_at", null)
        .lt("due_at", now.toISOString()),
    ]);

  const dedup = new Set(
    (existingNotifs ?? []).map((n) => `${n.type}:${n.entity_id ?? ""}`)
  );
  let notificationsCreated = 0;

  async function notifyOnce(
    recipientEmployeeId: string,
    type: string,
    title: string,
    body: string,
    entityType: string,
    entityId: string
  ) {
    const key = `${type}:${entityId}`;
    if (dedup.has(key)) return;
    dedup.add(key);
    await createNotification({
      companyId: ctx.company.id,
      recipientEmployeeId,
      type,
      title,
      body,
      entityType,
      entityId,
    });
    notificationsCreated += 1;
  }

  for (const rule of rules) {
    if (rule.trigger_type === "repeat_machine_breakdown") {
      for (const m of overview.assessments) {
        if (m.breakdownsLast60d >= rule.threshold_count) {
          await notifyOnce(
            ctx.employee.id,
            "auto_repeat_breakdown",
            `Repeat Breakdown: ${m.machineCode}`,
            `${m.customerName} (${m.modelName}) logged ${m.breakdownsLast60d} breakdowns in 60 days.`,
            "machine",
            m.machineId
          );
        }
      }
    } else if (rule.trigger_type === "warranty_expiry_followup") {
      for (const m of overview.assessments) {
        if (
          m.warrantyDaysRemaining !== null &&
          m.warrantyDaysRemaining >= 0 &&
          m.warrantyDaysRemaining <= rule.threshold_days
        ) {
          await notifyOnce(
            ctx.employee.id,
            "auto_warranty_expiry",
            `Warranty Expiring: ${m.machineCode}`,
            `${m.customerName} warranty ends in ${m.warrantyDaysRemaining} day(s).`,
            "machine",
            m.machineId
          );
        }
      }
    } else if (rule.trigger_type === "urgent_ticket_unassigned") {
      for (const t of openTickets ?? []) {
        await notifyOnce(
          ctx.employee.id,
          "auto_urgent_unassigned",
          `Unassigned ${t.priority.toUpperCase()} Ticket: ${t.ticket_number}`,
          `Ticket ${t.ticket_number} is still waiting for engineer dispatch.`,
          "service_ticket",
          t.id
        );
      }
    } else if (rule.trigger_type === "overdue_followup_digest") {
      for (const f of followUps ?? []) {
        await notifyOnce(
          f.assigned_to,
          "auto_overdue_followup",
          `Overdue Follow-up: ${f.title}`,
          `Sales follow-up was due ${new Date(f.due_at).toLocaleDateString()}.`,
          "follow_up",
          f.id
        );
      }
    }

    await supabase
      .from("automation_rules")
      .update({
        last_run_at: now.toISOString(),
        runs_count: rule.runs_count + 1,
        updated_by: ctx.employee.id,
      })
      .eq("id", rule.id);
  }

  await logActivity(ctx, {
    action: "ran_automation_rules",
    entityType: "automation_rule",
    entityId: rules[0].id,
    summary: `Executed ${rules.length} workflow automation rule(s); sent ${notificationsCreated} new alert(s)`,
  });

  return {
    rulesEvaluated: rules.length,
    notificationsCreated:
      notificationsCreated + attendanceAlertRes.notificationsCreated,
  };
}

export async function runAutomationRulesForAllCompanies(): Promise<{
  ok: boolean;
  companiesChecked: number;
  notificationsCreated: number;
  reason?: string;
}> {
  let admin;
  try {
    admin = createAdminSupabaseClient();
  } catch {
    return {
      ok: false,
      companiesChecked: 0,
      notificationsCreated: 0,
      reason: "SUPABASE_SECRET_KEY is not configured for scheduled cron runs.",
    };
  }

  const now = new Date();
  const todayIso = now.toISOString().slice(0, 10);
  const in14Days = new Date(now.getTime() + 14 * 86400_000)
    .toISOString()
    .slice(0, 10);

  const { data: companies } = await admin
    .from("companies")
    .select("id")
    .limit(50);

  let notificationsCreated = 0;

  for (const company of companies ?? []) {
    const attendanceRes = await runAttendanceAlertsWithClient(admin, company.id, now);
    notificationsCreated += attendanceRes.notificationsCreated;

    const [{ data: approverRoleRows }, { data: fallbackRows }, { data: dueAmcs }] =
      await Promise.all([
        admin
          .from("employees")
          .select(
            "id, employee_roles!inner(role:roles!inner(role_permissions!inner(permission:permissions!inner(module, action))))"
          )
          .eq("company_id", company.id)
          .eq("status", "active")
          .is("deleted_at", null)
          .eq("employee_roles.role.role_permissions.permission.module", "admin")
          .eq("employee_roles.role.role_permissions.permission.action", "approve")
          .limit(3),
        admin
          .from("employees")
          .select("id")
          .eq("company_id", company.id)
          .eq("status", "active")
          .is("deleted_at", null)
          .limit(1),
        admin
          .from("amc_contracts")
          .select("id, contract_number, next_pm_due_date, end_date")
          .eq("company_id", company.id)
          .eq("status", "active")
          .is("deleted_at", null)
          .lte("next_pm_due_date", in14Days),
      ]);

    const recipientIds = Array.from(
      new Set(
        [
          ...((approverRoleRows ?? []).map((r) => r.id)),
          ...((approverRoleRows?.length ? [] : (fallbackRows ?? []).map((r) => r.id))),
        ].filter(Boolean)
      )
    );
    if (recipientIds.length === 0) continue;

    for (const amc of dueAmcs ?? []) {
      const { count } = await admin
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("company_id", company.id)
        .eq("type", "amc_pm_due")
        .eq("entity_id", amc.id)
        .gte("created_at", `${todayIso}T00:00:00Z`);
      if ((count ?? 0) === 0) {
        await admin.from("notifications").insert(
          recipientIds.map((recipientId) => ({
            company_id: company.id,
            recipient_employee_id: recipientId,
            type: "amc_pm_due",
            title: `PM Visit Due: ${amc.contract_number}`,
            body: `Preventive maintenance visit is due on or before ${amc.next_pm_due_date}.`,
            entity_type: "amc_contract",
            entity_id: amc.id,
            action_url: "/intelligence/amc",
          }))
        );
        await dispatchWebPushForNotifications(
          recipientIds.map((recipientId) => ({
            companyId: company.id,
            recipientEmployeeId: recipientId,
            type: "amc_pm_due",
            title: `PM Visit Due: ${amc.contract_number}`,
            body: `Preventive maintenance visit is due on or before ${amc.next_pm_due_date}.`,
            entityId: amc.id,
            actionUrl: "/intelligence/amc",
          }))
        ).catch(() => {});
        notificationsCreated += recipientIds.length;
      }
    }
  }

  return {
    ok: true,
    companiesChecked: (companies ?? []).length,
    notificationsCreated,
  };
}

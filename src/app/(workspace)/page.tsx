import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  Calendar,
  CheckSquare,
  Clock,
  Shield,
  Users,
  Wrench,
} from "lucide-react";
import { can, requirePageAuthContext } from "@/core/auth/context";
import { listRecentCompanyActivity } from "@/core/activity/activity-service";
import { createServerSupabaseClient } from "@/core/db/server";
import {
  listCalendarEvents,
  listPendingEventInvites,
} from "@/modules/calendar/service";
import { listFollowUps, listOpportunities } from "@/modules/crm/service";
import {
  listEngineerVisits,
  listServiceTickets,
} from "@/modules/service/service";
import { listTasks } from "@/modules/tasks/service";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EntityTimeline } from "@/components/shared/entity-timeline";
import { formatDateTime } from "@/lib/utils";

const PERSONA_SUBTITLES: Record<string, string> = {
  management:
    "Management Overview — live company schedule, overdue alerts, team activity, and customer operations.",
  head_engineer:
    "Engineering Lead Workspace — today's technical schedule, team tasks, and customer site coordination.",
  engineer:
    "Engineer Workspace — today's schedule, technical demo invites, and assigned tasks.",
  sales:
    "Sales Workspace — today's customer meetings, demos, follow-up tasks, and central customer accounts.",
  operations:
    "Operations Workspace — assigned coordination tasks, shared calendar, and customer records.",
};

export default async function HomeWorkspacePage() {
  const auth = await requirePageAuthContext();
  const supabase = await createServerSupabaseClient();

  const canViewCustomers = can(auth, "customers", "view");
  const canViewCrm = can(auth, "crm", "view");
  const canViewService = can(auth, "service", "view");
  const canViewCalendar = can(auth, "calendar", "view");
  const canViewTasks = can(auth, "tasks", "view");
  const canViewAdmin = can(auth, "admin", "view");
  const canViewAnalytics = can(auth, "analytics", "view");
  const canApprove = can(auth, "admin", "approve");
  const isManager =
    auth.persona === "management" || auth.persona === "head_engineer";

  const now = new Date();
  const nowMs = now.getTime();
  const dayStart = new Date(now);
  dayStart.setHours(0, 0, 0, 0);
  const dayEnd = new Date(now);
  dayEnd.setHours(23, 59, 59, 999);

  const [
    customersCountRes,
    employeesCountRes,
    pendingApprovalsRes,
    todayEvents,
    pendingInvites,
    allTasks,
    opportunities,
    pendingFollowUps,
    serviceTickets,
    engineerVisits,
    recentActivity,
  ] = await Promise.all([
    canViewCustomers
      ? supabase
          .from("customers")
          .select("id", { count: "exact", head: true })
          .eq("company_id", auth.company.id)
          .is("deleted_at", null)
      : Promise.resolve({ count: null }),
    supabase
      .from("employees")
      .select("id", { count: "exact", head: true })
      .eq("company_id", auth.company.id)
      .eq("status", "active")
      .is("deleted_at", null),
    canApprove
      ? supabase
          .from("approval_requests")
          .select("id", { count: "exact", head: true })
          .eq("company_id", auth.company.id)
          .eq("status", "pending")
      : Promise.resolve({ count: 0 }),
    canViewCalendar
      ? listCalendarEvents(auth, {
          rangeStart: dayStart.toISOString(),
          rangeEnd: dayEnd.toISOString(),
        })
      : Promise.resolve([]),
    canViewCalendar ? listPendingEventInvites(auth) : Promise.resolve([]),
    canViewTasks ? listTasks(auth) : Promise.resolve([]),
    canViewCrm ? listOpportunities(auth) : Promise.resolve([]),
    canViewCrm ? listFollowUps(auth, { status: "pending" }) : Promise.resolve([]),
    canViewService ? listServiceTickets(auth) : Promise.resolve([]),
    canViewService
      ? listEngineerVisits(auth, {
          engineerId: isManager ? undefined : auth.employee.id,
        })
      : Promise.resolve([]),
    listRecentCompanyActivity(auth.company.id, 8),
  ]);

  const closedTicketStatuses = new Set(["resolved", "closed"]);
  const openServiceTickets = serviceTickets.filter(
    (t) => !closedTicketStatuses.has(t.status_code)
  );
  const pendingAssignmentTickets = openServiceTickets.filter(
    (t) => t.status_code === "new" || t.status_code === "pending_assignment"
  );
  const escalatedServiceTickets = openServiceTickets.filter(
    (t) => t.status_code === "escalated"
  );
  const activeFieldVisits = engineerVisits.filter(
    (v) => v.visit_status !== "completed" && v.visit_status !== "cancelled"
  );

  const myActiveOpps = opportunities.filter(
    (o) =>
      o.stage_code !== "won" &&
      o.stage_code !== "lost" &&
      (isManager || o.owner_id === auth.employee.id)
  );
  const myPendingFollowUps = pendingFollowUps.filter(
    (f) => isManager || f.assigned_to === auth.employee.id
  );

  const myTodayEvents = todayEvents.filter(
    (ev) =>
      ev.status !== "cancelled" &&
      (ev.primary_employee_id === auth.employee.id ||
        ev.participants.some((p) => p.employee_id === auth.employee.id))
  );

  const myOpenTasks = allTasks.filter(
    (t) =>
      t.status !== "done" &&
      t.status !== "cancelled" &&
      (t.owner_id === auth.employee.id ||
        t.supporters.some((s) => s.employee?.id === auth.employee.id))
  );

  const myOverdueTasks = myOpenTasks.filter(
    (t) => t.due_at && new Date(t.due_at).getTime() < nowMs
  );

  const companyOverdueTasks = allTasks.filter(
    (t) =>
      t.due_at &&
      new Date(t.due_at).getTime() < nowMs &&
      t.status !== "done" &&
      t.status !== "cancelled"
  );

  return (
    <div>
      <PageHeader
        title={`Welcome back, ${auth.employee.full_name.split(" ")[0]}`}
        description={
          PERSONA_SUBTITLES[auth.persona] ?? "Your Company OS operational home."
        }
        actions={
          <div className="flex flex-wrap gap-1.5">
            {auth.roles.map((r) => (
              <Badge key={r.id} tone="blue">
                {r.name}
              </Badge>
            ))}
          </div>
        }
      />

      {/* Live Workspace KPIs */}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link href="/calendar" className="group">
          <Card className="transition-colors group-hover:border-border-strong">
            <CardContent className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-text-secondary">
                  {isManager ? "Company Events Today" : "My Schedule Today"}
                </p>
                <p className="mt-1 text-2xl font-semibold text-text-primary">
                  {isManager ? todayEvents.length : myTodayEvents.length}
                </p>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                <Calendar className="h-5 w-5" />
              </div>
            </CardContent>
          </Card>
        </Link>

        <Link href="/tasks" className="group">
          <Card className="transition-colors group-hover:border-border-strong">
            <CardContent className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-text-secondary">
                  My Pending Tasks
                </p>
                <p className="mt-1 text-2xl font-semibold text-text-primary">
                  {myOpenTasks.length}
                </p>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
                <CheckSquare className="h-5 w-5" />
              </div>
            </CardContent>
          </Card>
        </Link>

        <Link href="/tasks" className="group">
          <Card className="transition-colors group-hover:border-border-strong">
            <CardContent className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-text-secondary">
                  {isManager ? "Company Overdue Tasks" : "My Overdue Tasks"}
                </p>
                <p
                  className={`mt-1 text-2xl font-semibold ${
                    (isManager
                      ? companyOverdueTasks.length
                      : myOverdueTasks.length) > 0
                      ? "text-red-600"
                      : "text-text-primary"
                  }`}
                >
                  {isManager
                    ? companyOverdueTasks.length
                    : myOverdueTasks.length}
                </p>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-rose-50 text-rose-700">
                <AlertTriangle className="h-5 w-5" />
              </div>
            </CardContent>
          </Card>
        </Link>

        {canViewCustomers ? (
          <Link href="/customers" className="group">
            <Card className="transition-colors group-hover:border-border-strong">
              <CardContent className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium text-text-secondary">
                    Central Customers
                  </p>
                  <p className="mt-1 text-2xl font-semibold text-text-primary">
                    {customersCountRes.count ?? 0}
                  </p>
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                  <Building2 className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>
          </Link>
        ) : (
          <Card>
            <CardContent className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-text-secondary">
                  Active Team
                </p>
                <p className="mt-1 text-2xl font-semibold text-text-primary">
                  {employeesCountRes.count ?? 0}
                </p>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                <Users className="h-5 w-5" />
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left 2 Columns */}
        <div className="space-y-6 lg:col-span-2">
          {pendingInvites.length > 0 ? (
            <Card className="border-blue-200 bg-blue-50/40">
              <CardHeader>
                <CardTitle>
                  Meeting Invitations Awaiting Your Response (
                  {pendingInvites.length})
                </CardTitle>
                <Link
                  href="/calendar"
                  className="text-xs font-medium text-brand-accent hover:underline"
                >
                  Respond in Calendar
                </Link>
              </CardHeader>
              <CardContent className="space-y-2">
                {pendingInvites.map((inv) => (
                  <Link
                    key={inv.id}
                    href={`/calendar?event=${inv.id}`}
                    className="flex items-center justify-between rounded-md border border-blue-200 bg-surface px-3.5 py-2.5 text-xs hover:bg-subtle/60"
                  >
                    <div>
                      <p className="font-semibold text-text-primary">
                        {inv.title}
                      </p>
                      <p className="text-text-secondary">
                        {formatDateTime(inv.start_at, auth.company.timezone)} ·
                        Invited by {inv.primary_employee?.full_name}
                      </p>
                    </div>
                    <Badge tone="amber">Pending</Badge>
                  </Link>
                ))}
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>Today&apos;s Schedule</CardTitle>
              <Link
                href="/calendar"
                className="text-xs font-medium text-brand-accent hover:underline"
              >
                Open Calendar
              </Link>
            </CardHeader>
            <CardContent>
              {myTodayEvents.length === 0 ? (
                <p className="py-4 text-xs text-text-muted">
                  No meetings or service calls on your calendar today.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {myTodayEvents.map((ev) => (
                    <Link
                      key={ev.id}
                      href={`/calendar?event=${ev.id}`}
                      className="flex items-center justify-between gap-3 rounded-md border border-border-default p-3 text-xs hover:bg-subtle/60"
                    >
                      <div className="flex items-center gap-3">
                        <Clock className="h-4 w-4 text-brand-accent" />
                        <div>
                          <p className="font-semibold text-text-primary">
                            {ev.title}
                          </p>
                          <p className="text-text-secondary">
                            {formatDateTime(ev.start_at, auth.company.timezone)}
                            {ev.customer
                              ? ` · ${ev.customer.business_name}`
                              : ""}
                          </p>
                        </div>
                      </div>
                      <StatusBadge status={ev.status} />
                    </Link>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>My Pending & Overdue Tasks</CardTitle>
              <Link
                href="/tasks"
                className="text-xs font-medium text-brand-accent hover:underline"
              >
                Open Tasks
              </Link>
            </CardHeader>
            <CardContent>
              {myOpenTasks.length === 0 ? (
                <p className="py-4 text-xs text-text-muted">
                  No pending tasks assigned to you.
                </p>
              ) : (
                <div className="space-y-2">
                  {myOpenTasks.slice(0, 6).map((t) => {
                    const isOverdue =
                      Boolean(t.due_at) && new Date(t.due_at!).getTime() < nowMs;
                    return (
                      <Link
                        key={t.id}
                        href={`/tasks?task=${t.id}`}
                        className="flex items-center justify-between gap-3 rounded-md border border-border-default p-3 text-xs hover:bg-subtle/60"
                      >
                        <div>
                          <p className="font-semibold text-text-primary">
                            {t.title}
                          </p>
                          <p
                            className={
                              isOverdue
                                ? "font-medium text-red-600"
                                : "text-text-secondary"
                            }
                          >
                            {t.due_at
                              ? `Due ${formatDateTime(
                                  t.due_at,
                                  auth.company.timezone
                                )}`
                              : "No due date"}
                            {t.customer
                              ? ` · ${t.customer.business_name}`
                              : ""}
                          </p>
                        </div>
                        <StatusBadge status={t.status} />
                      </Link>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {canViewCrm && (auth.persona === "sales" || auth.persona === "management") ? (
            <Card>
              <CardHeader>
                <CardTitle>
                  {isManager ? "Active Sales Pipeline & Follow-ups" : "My Active Opportunities & Follow-ups"}
                </CardTitle>
                <Link
                  href="/crm/pipeline"
                  className="text-xs font-medium text-brand-accent hover:underline"
                >
                  Open Pipeline
                </Link>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-md border border-border-default bg-canvas p-3">
                    <p className="text-text-muted">Active Deals</p>
                    <p className="mt-1 text-lg font-semibold text-text-primary">
                      {myActiveOpps.length}
                    </p>
                  </div>
                  <div className="rounded-md border border-border-default bg-canvas p-3">
                    <p className="text-text-muted">Pending Follow-ups</p>
                    <p className="mt-1 text-lg font-semibold text-text-primary">
                      {myPendingFollowUps.length}
                    </p>
                  </div>
                </div>
                {myActiveOpps.slice(0, 4).map((opp) => (
                  <Link
                    key={opp.id}
                    href={`/crm/pipeline?opp=${opp.id}`}
                    className="flex items-center justify-between rounded-md border border-border-default px-3 py-2 hover:bg-subtle/60"
                  >
                    <div>
                      <p className="font-semibold text-text-primary">
                        {opp.title}
                      </p>
                      <p className="text-text-muted">
                        {opp.customer?.business_name ?? "No customer"} ·{" "}
                        {opp.next_action ?? "Next action set"}
                      </p>
                    </div>
                    <StatusBadge status={opp.stage_code} />
                  </Link>
                ))}
              </CardContent>
            </Card>
          ) : null}

          {canViewService &&
          (auth.persona === "engineer" ||
            auth.persona === "head_engineer" ||
            auth.persona === "management") ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Wrench className="h-4 w-4 text-text-muted" />
                  {isManager
                    ? "Service & Engineering Operations"
                    : "My Field Service Calls"}
                </CardTitle>
                <div className="flex items-center gap-3 text-xs font-medium">
                  <Link
                    href="/service/my-day"
                    className="text-brand-accent hover:underline"
                  >
                    My Field Day
                  </Link>
                  {can(auth, "service", "assign") ? (
                    <Link
                      href="/service/dispatch"
                      className="text-brand-accent hover:underline"
                    >
                      Dispatch Board
                    </Link>
                  ) : null}
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-md border border-border-default bg-canvas p-3">
                    <p className="text-text-muted">Open Tickets</p>
                    <p className="mt-1 text-lg font-semibold text-text-primary">
                      {openServiceTickets.length}
                    </p>
                  </div>
                  <div className="rounded-md border border-border-default bg-canvas p-3">
                    <p className="text-text-muted">
                      {isManager ? "Pending Assignment" : "Active Field Visits"}
                    </p>
                    <p className="mt-1 text-lg font-semibold text-text-primary">
                      {isManager
                        ? pendingAssignmentTickets.length
                        : activeFieldVisits.length}
                    </p>
                  </div>
                  <div className="rounded-md border border-border-default bg-canvas p-3">
                    <p className="text-text-muted">Escalated</p>
                    <p
                      className={`mt-1 text-lg font-semibold ${
                        escalatedServiceTickets.length > 0
                          ? "text-red-600"
                          : "text-text-primary"
                      }`}
                    >
                      {escalatedServiceTickets.length}
                    </p>
                  </div>
                </div>
                {activeFieldVisits.slice(0, 4).map((v) => (
                  <Link
                    key={v.id}
                    href={
                      auth.persona === "engineer"
                        ? "/service/my-day"
                        : `/service/tickets?ticket=${v.ticket_id}`
                    }
                    className="flex items-center justify-between gap-3 rounded-md border border-border-default px-3 py-2 hover:bg-subtle/60"
                  >
                    <div>
                      <p className="font-semibold text-text-primary">
                        {v.ticket?.ticket_number ?? "Visit"} ·{" "}
                        {v.ticket?.customer?.business_name ?? "Customer"}
                      </p>
                      <p className="text-text-muted">
                        Visit #{v.visit_number} ·{" "}
                        {formatDateTime(
                          v.scheduled_start_at,
                          auth.company.timezone
                        )}
                      </p>
                    </div>
                    <StatusBadge status={v.visit_status} />
                  </Link>
                ))}
              </CardContent>
            </Card>
          ) : null}

          {isManager && (canViewAnalytics || canApprove) ? (
            <Card>
              <CardHeader>
                <CardTitle>Management Intelligence &amp; Approvals</CardTitle>
                <div className="flex items-center gap-3 text-xs font-medium">
                  {canViewAnalytics ? (
                    <Link
                      href="/management"
                      className="text-brand-accent hover:underline"
                    >
                      Control Centre
                    </Link>
                  ) : null}
                  {canApprove ? (
                    <Link
                      href="/management/approvals"
                      className="text-brand-accent hover:underline"
                    >
                      Approvals ({pendingApprovalsRes.count ?? 0})
                    </Link>
                  ) : null}
                </div>
              </CardHeader>
              <CardContent className="grid gap-3 text-xs sm:grid-cols-3">
                <div className="rounded-md border border-border-default bg-canvas p-3">
                  <p className="text-text-muted">Active Team Members</p>
                  <p className="mt-1 text-lg font-semibold text-text-primary">
                    {employeesCountRes.count ?? 0}
                  </p>
                </div>
                <div className="rounded-md border border-border-default bg-canvas p-3">
                  <p className="text-text-muted">Pending Approvals</p>
                  <p className="mt-1 text-lg font-semibold text-amber-700">
                    {pendingApprovalsRes.count ?? 0}
                  </p>
                </div>
                <div className="rounded-md border border-border-default bg-canvas p-3">
                  <p className="text-text-muted">Company Events Today</p>
                  <p className="mt-1 text-lg font-semibold text-text-primary">
                    {todayEvents.length}
                  </p>
                </div>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>Recent Company Activity</CardTitle>
              <span className="text-xs text-text-muted">Live stream</span>
            </CardHeader>
            <CardContent>
              <EntityTimeline items={recentActivity} />
            </CardContent>
          </Card>
        </div>

        {/* Right Column */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Your Profile & Capabilities</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div>
                <p className="text-xs text-text-muted">Employee ID</p>
                <p className="font-mono text-sm font-medium text-text-primary">
                  {auth.employee.employee_code}
                </p>
              </div>
              <div>
                <p className="text-xs text-text-muted">Designation</p>
                <p className="text-sm font-medium text-text-primary">
                  {auth.employee.designation}
                </p>
              </div>
              <div>
                <p className="mb-1.5 text-xs text-text-muted">Capabilities</p>
                {auth.capabilities.length === 0 ? (
                  <p className="text-xs text-text-secondary">
                    No capability tags assigned yet.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {auth.capabilities.map((cap) => (
                      <Badge key={cap.id} tone="slate">
                        {cap.name}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Quick Actions</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {canViewCalendar ? (
                <Link
                  href="/calendar?new=1"
                  className="flex items-center justify-between rounded-md border border-border-default px-3 py-2.5 text-sm font-medium text-text-primary hover:bg-subtle"
                >
                  <span className="flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-text-muted" />
                    Schedule Meeting / Visit
                  </span>
                  <ArrowUpRight className="h-4 w-4 text-text-muted" />
                </Link>
              ) : null}
              {canViewTasks ? (
                <Link
                  href="/tasks?new=1"
                  className="flex items-center justify-between rounded-md border border-border-default px-3 py-2.5 text-sm font-medium text-text-primary hover:bg-subtle"
                >
                  <span className="flex items-center gap-2">
                    <CheckSquare className="h-4 w-4 text-text-muted" />
                    Create Task
                  </span>
                  <ArrowUpRight className="h-4 w-4 text-text-muted" />
                </Link>
              ) : null}
              {canViewCustomers ? (
                <Link
                  href="/customers"
                  className="flex items-center justify-between rounded-md border border-border-default px-3 py-2.5 text-sm font-medium text-text-primary hover:bg-subtle"
                >
                  <span className="flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-text-muted" />
                    Customer Directory
                  </span>
                  <ArrowUpRight className="h-4 w-4 text-text-muted" />
                </Link>
              ) : null}
              {canViewAdmin ? (
                <Link
                  href="/admin/employees"
                  className="flex items-center justify-between rounded-md border border-border-default px-3 py-2.5 text-sm font-medium text-text-primary hover:bg-subtle"
                >
                  <span className="flex items-center gap-2">
                    <Shield className="h-4 w-4 text-text-muted" />
                    Team & Permissions
                  </span>
                  <ArrowUpRight className="h-4 w-4 text-text-muted" />
                </Link>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

import Link from "next/link";
import {
  AlertOctagon,
  Clock,
  Shield,
  Ticket,
  Users,
  Wrench,
} from "lucide-react";
import { can, requirePageAuthContext } from "@/core/auth/context";
import { listEmployees } from "@/modules/admin/service";
import { getServiceDashboardData } from "@/modules/service/service";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default async function ServiceDashboardPage() {
  const auth = await requirePageAuthContext();
  if (!can(auth, "service", "view")) {
    return (
      <EmptyState
        icon={Shield}
        title="Access Restricted"
        description="You do not have permission to view Service & Engineering."
      />
    );
  }

  const [metrics, employees] = await Promise.all([
    getServiceDashboardData(auth),
    listEmployees(auth.company.id),
  ]);

  const empMap = new Map(employees.map((e) => [e.id, e.full_name]));

  return (
    <div>
      <PageHeader
        title="Service & Engineering Overview"
        description="Live field service operations, SLA response times, engineer workload, and repeat machine issues."
        breadcrumbs={[{ label: "Home", href: "/" }, { label: "Service" }]}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link
              href="/service/my-day"
              className={buttonVariants({ variant: "secondary", size: "sm" })}
            >
              Engineer Workspace
            </Link>
            {can(auth, "service", "assign") ? (
              <Link
                href="/service/dispatch"
                className={buttonVariants({ variant: "secondary", size: "sm" })}
              >
                Dispatch Board
              </Link>
            ) : null}
            <Link
              href="/service/tickets"
              className={buttonVariants({ size: "sm" })}
            >
              Service Tickets
            </Link>
          </div>
        }
      />

      {/* Live Service KPIs */}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-text-secondary">
                Open Tickets
              </p>
              <p className="mt-1 text-2xl font-semibold text-text-primary">
                {metrics.openTickets}
              </p>
              <p className="text-[11px] text-text-muted">
                {metrics.pendingAssignment} pending assignment ·{" "}
                {metrics.todaysCalls} today
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
              <Ticket className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-text-secondary">
                Attention Required
              </p>
              <p className="mt-1 text-2xl font-semibold text-red-600 dark:text-red-400">
                {metrics.overdueTickets} overdue
              </p>
              <p className="text-[11px] text-text-muted">
                {metrics.escalatedTickets} escalated · {metrics.waitingForParts}{" "}
                waiting parts
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
              <AlertOctagon className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-text-secondary">
                Avg Response / Resolution
              </p>
              <p className="mt-1 text-2xl font-semibold text-text-primary">
                {metrics.avgResponseMinutes}m / {metrics.avgResolutionHours}h
              </p>
              <p className="text-[11px] text-text-muted">
                Avg visit duration: {metrics.avgServiceDurationMinutes}m
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
              <Clock className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-text-secondary">
                Resolved & Revisit Rate
              </p>
              <p className="mt-1 text-2xl font-semibold text-emerald-700 dark:text-emerald-400">
                {metrics.resolvedTickets} resolved
              </p>
              <p className="text-[11px] text-text-muted">
                {metrics.revisitRatePct}% revisit rate ({metrics.revisitTicketsCount}{" "}
                multi-visit tickets)
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
              <Wrench className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-4 w-4 text-text-muted" />
              Engineer Workload & Complexity
            </CardTitle>
          </CardHeader>
          <CardContent>
            {/* Mobile Engineer Workload Cards */}
            <div className="space-y-2.5 md:hidden">
              {metrics.engineerWorkload.length === 0 ? (
                <p className="py-6 text-center text-xs text-text-muted">
                  No engineer assignments recorded yet.
                </p>
              ) : (
                metrics.engineerWorkload.map((row) => (
                  <div
                    key={row.employeeId}
                    className="rounded-md border border-border-default bg-canvas p-3 text-xs"
                  >
                    <p className="font-semibold text-text-primary">
                      {empMap.get(row.employeeId) ?? "Engineer"}
                    </p>
                    <div className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
                      <span className="text-text-secondary">
                        Open Tickets:{" "}
                        <strong className="text-text-primary">
                          {row.openAssignedTickets}
                        </strong>
                      </span>
                      <span className="text-text-secondary">
                        High/Urgent:{" "}
                        <strong className="text-amber-700 dark:text-amber-400">
                          {row.urgentOrHighTickets}
                        </strong>
                      </span>
                      <span className="text-text-secondary">
                        Scheduled Visits:{" "}
                        <strong className="text-text-primary">
                          {row.scheduledVisits}
                        </strong>
                      </span>
                      <span className="text-text-secondary">
                        Completed:{" "}
                        <strong className="text-emerald-700 dark:text-emerald-400">
                          {row.completedVisits}
                        </strong>
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border-default text-text-secondary">
                  <tr>
                    <th className="py-2 pr-3">Engineer</th>
                    <th className="py-2 pr-3">Open Tickets</th>
                    <th className="py-2 pr-3">High / Urgent</th>
                    <th className="py-2 pr-3">Scheduled Visits</th>
                    <th className="py-2">Completed Visits</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-default">
                  {metrics.engineerWorkload.map((row) => (
                    <tr key={row.employeeId}>
                      <td className="py-2.5 pr-3 font-medium text-text-primary">
                        {empMap.get(row.employeeId) ?? "Engineer"}
                      </td>
                      <td className="py-2.5 pr-3">{row.openAssignedTickets}</td>
                      <td className="py-2.5 pr-3 font-semibold text-amber-700">
                        {row.urgentOrHighTickets}
                      </td>
                      <td className="py-2.5 pr-3">{row.scheduledVisits}</td>
                      <td className="py-2.5 text-emerald-700 font-medium">
                        {row.completedVisits}
                      </td>
                    </tr>
                  ))}
                  {metrics.engineerWorkload.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-6 text-center text-text-muted"
                      >
                        No engineer assignments recorded yet.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Machine-Wise Issue Frequency</CardTitle>
          </CardHeader>
          <CardContent>
            {metrics.machineIssueFrequency.length === 0 ? (
              <p className="py-6 text-center text-xs text-text-muted">
                Link machine serials to service tickets to track repeat issues.
              </p>
            ) : (
              <div className="divide-y divide-border-default text-xs">
                {metrics.machineIssueFrequency.map((m) => (
                  <div
                    key={m.machineKey}
                    className="flex items-center justify-between py-2.5"
                  >
                    <span className="font-mono font-medium text-text-primary">
                      {m.machineKey}
                    </span>
                    <span className="text-text-secondary">
                      {m.ticketCount} total ({m.openCount} open)
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

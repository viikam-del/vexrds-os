"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  TrendingUp,
  UserCheck,
  Users,
} from "lucide-react";
import type { SystemConfigRow } from "@/core/db/types";
import type { EmployeeDirectoryItem } from "@/modules/admin/service";
import type { CrmDashboardMetrics } from "@/modules/crm/analytics";
import type { FollowUpView } from "@/modules/crm/service";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { formatDateTime } from "@/lib/utils";

interface Props {
  metrics: CrmDashboardMetrics;
  currency: string;
  employees: EmployeeDirectoryItem[];
  sources: SystemConfigRow[];
  pendingFollowUps: FollowUpView[];
  selectedEmployeeId: string;
  selectedDays: number;
}

function formatMoney(amount: number, currency: string): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function CrmDashboardClient({
  metrics,
  currency,
  employees,
  sources,
  pendingFollowUps,
  selectedEmployeeId,
  selectedDays,
}: Props) {
  const router = useRouter();
  const [nowMs] = React.useState(() => Date.now());

  const empMap = new Map(employees.map((e) => [e.id, e.full_name]));
  const sourceMap = new Map(sources.map((s) => [s.code, s.label]));

  function applyFilters(nextEmployeeId: string, nextDays: number) {
    const params = new URLSearchParams();
    if (nextEmployeeId !== "all") params.set("employeeId", nextEmployeeId);
    if (nextDays !== 30) params.set("days", String(nextDays));
    router.push(`/crm${params.toString() ? `?${params.toString()}` : ""}`);
  }

  const overdueList = pendingFollowUps.filter(
    (f) => new Date(f.due_at).getTime() < nowMs
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2.5 rounded-lg border border-border-default bg-surface p-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
        <Select
          value={String(selectedDays)}
          onChange={(e) => applyFilters(selectedEmployeeId, Number(e.target.value))}
          className="w-full sm:w-44"
        >
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
          <option value="90">Last 90 days</option>
          <option value="365">Last 12 months</option>
        </Select>
        <Select
          value={selectedEmployeeId}
          onChange={(e) => applyFilters(e.target.value, selectedDays)}
          className="w-full sm:w-56"
        >
          <option value="all">All Employees</option>
          {employees.map((e) => (
            <option key={e.id} value={e.id}>
              {e.full_name}
            </option>
          ))}
        </Select>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-text-secondary">
                Leads ({selectedDays}d)
              </p>
              <p className="mt-1 text-2xl font-semibold text-text-primary">
                {metrics.totalLeads}
              </p>
              <p className="text-[11px] text-text-muted">
                {metrics.newLeads} untouched new leads
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
              <Users className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-text-secondary">
                Active Pipeline
              </p>
              <p className="mt-1 text-2xl font-semibold text-text-primary">
                {formatMoney(metrics.pipelineValue, currency)}
              </p>
              <p className="text-[11px] text-text-muted">
                {metrics.activeOpportunities} open opportunities
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
              <TrendingUp className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-text-secondary">
                Won / Conversion
              </p>
              <p className="mt-1 text-2xl font-semibold text-emerald-700 dark:text-emerald-400">
                {metrics.conversionRatePct}%
              </p>
              <p className="text-[11px] text-text-muted">
                {metrics.wonCount} won ({formatMoney(metrics.wonValue, currency)}) ·{" "}
                {metrics.lostCount} lost
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
              <CheckCircle2 className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-text-secondary">
                Follow-ups & Meetings
              </p>
              <p className="mt-1 text-2xl font-semibold text-text-primary">
                {metrics.followUpsDueToday} due ·{" "}
                <span
                  className={
                    metrics.overdueFollowUps > 0 ? "text-red-600 dark:text-red-400" : ""
                  }
                >
                  {metrics.overdueFollowUps} late
                </span>
              </p>
              <p className="text-[11px] text-text-muted">
                {metrics.meetingsScheduled} sales/demo meetings scheduled
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
              <Calendar className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Lead Source Performance</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {metrics.sourcePerformance.length === 0 ? (
              <p className="text-xs text-text-muted">
                No leads recorded in this period.
              </p>
            ) : (
              metrics.sourcePerformance.map((row) => {
                const pct =
                  metrics.totalLeads > 0
                    ? Math.round((row.count / metrics.totalLeads) * 100)
                    : 0;
                return (
                  <div key={row.sourceCode} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-text-primary">
                        {sourceMap.get(row.sourceCode) ?? row.sourceCode}
                      </span>
                      <span className="text-text-secondary">
                        {row.count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-subtle">
                      <div
                        className="h-full rounded-full bg-brand-accent"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              Overdue Follow-ups ({overdueList.length})
            </CardTitle>
            <Link
              href="/crm/follow-ups"
              className="text-xs font-medium text-brand-accent hover:underline"
            >
              View All
            </Link>
          </CardHeader>
          <CardContent className="space-y-2">
            {overdueList.length === 0 ? (
              <p className="text-xs text-text-muted">
                No overdue follow-ups right now.
              </p>
            ) : (
              overdueList.slice(0, 6).map((f) => (
                <div
                  key={f.id}
                  className="flex items-center justify-between rounded-md border border-red-200 bg-red-50/40 px-3 py-2 text-xs dark:border-red-900/60 dark:bg-red-950/30"
                >
                  <div>
                    <p className="font-semibold text-text-primary">{f.title}</p>
                    <p className="text-text-secondary">
                      {f.assignee?.full_name} · Due {formatDateTime(f.due_at)}
                    </p>
                  </div>
                  <Link
                    href="/crm/follow-ups"
                    className="font-medium text-brand-accent hover:underline"
                  >
                    Open
                  </Link>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-text-muted" />
            Sales Employee Activity
          </CardTitle>
        </CardHeader>
        <CardContent>
          {/* Mobile Sales Activity Cards */}
          <div className="space-y-2.5 md:hidden">
            {metrics.employeeActivity.length === 0 ? (
              <p className="py-6 text-center text-xs text-text-muted">
                No sales activity recorded in this timeframe.
              </p>
            ) : (
              metrics.employeeActivity.map((row) => (
                <div
                  key={row.employeeId}
                  className="rounded-md border border-border-default bg-canvas p-3 text-xs"
                >
                  <p className="font-semibold text-text-primary">
                    {empMap.get(row.employeeId) ?? "Team Member"}
                  </p>
                  <div className="mt-2 grid grid-cols-3 gap-2 text-[11px] text-text-secondary">
                    <span>Leads: <strong className="text-text-primary">{row.leadsCount}</strong></span>
                    <span>Deals: <strong className="text-text-primary">{row.activeOppsCount}</strong></span>
                    <span>Won: <strong className="text-emerald-700 dark:text-emerald-400">{row.wonCount}</strong></span>
                    <span>Notes: <strong className="text-text-primary">{row.interactionsCount}</strong></span>
                    <span className="col-span-2">
                      Overdue:{" "}
                      <strong
                        className={
                          row.overdueFollowUpsCount > 0
                            ? "text-red-600 dark:text-red-400"
                            : "text-text-muted"
                        }
                      >
                        {row.overdueFollowUpsCount}
                      </strong>
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Desktop Table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border-default text-xs text-text-secondary">
                <tr>
                  <th className="py-2 pr-4">Employee</th>
                  <th className="py-2 pr-4">Leads</th>
                  <th className="py-2 pr-4">Active Deals</th>
                  <th className="py-2 pr-4">Won</th>
                  <th className="py-2 pr-4">Interactions</th>
                  <th className="py-2">Overdue Follow-ups</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-default text-xs">
                {metrics.employeeActivity.map((row) => (
                  <tr key={row.employeeId}>
                    <td className="py-2.5 pr-4 font-medium text-text-primary">
                      {empMap.get(row.employeeId) ?? "Team Member"}
                    </td>
                    <td className="py-2.5 pr-4">{row.leadsCount}</td>
                    <td className="py-2.5 pr-4">{row.activeOppsCount}</td>
                    <td className="py-2.5 pr-4 font-semibold text-emerald-700">
                      {row.wonCount}
                    </td>
                    <td className="py-2.5 pr-4">{row.interactionsCount}</td>
                    <td
                      className={`py-2.5 font-medium ${
                        row.overdueFollowUpsCount > 0
                          ? "text-red-600"
                          : "text-text-muted"
                      }`}
                    >
                      {row.overdueFollowUpsCount}
                    </td>
                  </tr>
                ))}
                {metrics.employeeActivity.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-6 text-center text-xs text-text-muted"
                    >
                      No sales activity recorded in this timeframe.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

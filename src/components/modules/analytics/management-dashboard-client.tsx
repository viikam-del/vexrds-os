"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  BarChart3,
  Building2,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Printer,
  TrendingUp,
  Users,
  Wrench,
} from "lucide-react";
import type { ManagementIntelligenceBundle } from "@/modules/analytics/service";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs } from "@/components/ui/tabs";
import { formatCurrency } from "@/lib/utils";

interface Props {
  bundle: ManagementIntelligenceBundle;
  canExport: boolean;
  canApprove: boolean;
  initialTab: string;
  initialFrom: string;
  initialTo: string;
}

const PRESETS = [
  { value: "7d", label: "7 Days" },
  { value: "30d", label: "30 Days" },
  { value: "90d", label: "90 Days" },
  { value: "mtd", label: "Month to Date" },
  { value: "ytd", label: "Year to Date" },
  { value: "all", label: "All Time" },
] as const;

export function ManagementDashboardClient({
  bundle,
  canExport,
  canApprove,
  initialTab,
  initialFrom,
  initialTo,
}: Props) {
  const router = useRouter();
  const [activeTab, setActiveTab] = React.useState(initialTab);
  const [customFrom, setCustomFrom] = React.useState(initialFrom);
  const [customTo, setCustomTo] = React.useState(initialTo);

  const { report, currency, preset } = bundle;
  const maxTrend = Math.max(
    1,
    ...report.trends.map((t) =>
      Math.max(t.leadsCount, t.ticketsCount, t.resolvedTicketsCount)
    )
  );
  const maxStageValue = Math.max(
    1,
    ...report.pipelineByStage.map((s) => s.value)
  );

  function selectPreset(nextPreset: string) {
    const qs = new URLSearchParams({ preset: nextPreset, tab: activeTab });
    router.push(`/management?${qs.toString()}`);
  }

  function applyCustomDates(e: React.FormEvent) {
    e.preventDefault();
    const qs = new URLSearchParams({
      preset: "custom",
      from: customFrom,
      to: customTo,
      tab: activeTab,
    });
    router.push(`/management?${qs.toString()}`);
  }

  function exportHref(reportType: string): string {
    const qs = new URLSearchParams({ preset, report: reportType });
    if (preset === "custom" && customFrom) qs.set("from", customFrom);
    if (preset === "custom" && customTo) qs.set("to", customTo);
    return `/api/analytics/export?${qs.toString()}`;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Management Intelligence"
        description="Live company-wide KPIs across sales pipeline, field engineering, schedules, customers, and team workload."
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <Link
              href="/management/approvals"
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border-default bg-surface px-3 text-xs font-medium text-text-primary hover:bg-subtle"
            >
              <ClipboardCheck className="h-3.5 w-3.5" />
              Approvals
              {bundle.pendingApprovalsCount > 0 ? (
                <Badge tone="amber">{bundle.pendingApprovalsCount}</Badge>
              ) : null}
            </Link>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => window.print()}
            >
              <Printer className="h-3.5 w-3.5" />
              Print Brief
            </Button>
            {canExport ? (
              <a
                href={exportHref("executive_summary")}
                className="inline-flex h-11 items-center gap-1.5 rounded-md bg-brand-primary px-3 text-xs font-medium text-white hover:bg-slate-800 sm:h-9"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </a>
            ) : null}
          </div>
        }
      />

      {/* Date Range Filter Bar */}
      <Card className="print:hidden">
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {PRESETS.map((p) => (
              <button
                key={p.value}
                type="button"
                onClick={() => selectPreset(p.value)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  preset === p.value
                    ? "bg-brand-primary text-white"
                    : "border border-border-default bg-surface text-text-secondary hover:bg-subtle"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <form
            onSubmit={applyCustomDates}
            className="flex w-full flex-wrap items-center gap-2 sm:w-auto"
          >
            <Input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="min-w-0 flex-1 sm:h-8 sm:w-36 sm:flex-none sm:text-xs"
            />
            <span className="text-xs text-text-muted">to</span>
            <Input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="min-w-0 flex-1 sm:h-8 sm:w-36 sm:flex-none sm:text-xs"
            />
            <Button type="submit" size="sm" variant="secondary">
              Apply
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Top Executive KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Card>
          <CardContent>
            <p className="text-xs text-text-muted">Active Pipeline Value</p>
            <p className="mt-1 text-xl font-semibold text-text-primary">
              {formatCurrency(report.crm.pipelineValue, currency)}
            </p>
            <p className="mt-1 text-[11px] text-text-secondary">
              {report.crm.activeOpportunities} active deals · {report.crm.conversionRatePct}% win rate
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-xs text-text-muted">Won Deals ({preset.toUpperCase()})</p>
            <p className="mt-1 text-xl font-semibold text-emerald-700">
              {formatCurrency(report.crm.wonValue, currency)}
            </p>
            <p className="mt-1 text-[11px] text-text-secondary">
              {report.crm.wonCount} won · {report.crm.totalLeads} leads captured
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-xs text-text-muted">Open Service Tickets</p>
            <p className="mt-1 text-xl font-semibold text-text-primary">
              {report.service.openTickets}
            </p>
            <p className="mt-1 text-[11px] text-text-secondary">
              {report.service.pendingAssignment} unassigned · {report.service.revisitRatePct}% revisit rate
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-xs text-text-muted">Avg Resolution Time</p>
            <p className="mt-1 text-xl font-semibold text-blue-700">
              {report.service.avgResolutionHours} hrs
            </p>
            <p className="mt-1 text-[11px] text-text-secondary">
              Avg response: {report.service.avgResponseMinutes} min
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-xs text-text-muted">Today&apos;s Company Schedule</p>
            <p className="mt-1 text-xl font-semibold text-text-primary">
              {report.calendarAnalytics.todaysAppointments}
            </p>
            <p className="mt-1 text-[11px] text-text-secondary">
              {report.calendarAnalytics.todaysServiceCalls} field calls ·{" "}
              {report.customerAnalytics.activeCustomersCount} active customers
            </p>
          </CardContent>
        </Card>
      </div>

      <Tabs
        activeTab={activeTab}
        onChange={setActiveTab}
        items={[
          { id: "overview", label: "Executive Overview" },
          { id: "sales", label: "Sales Analytics" },
          { id: "engineering", label: "Engineering Analytics" },
          { id: "calendar_customers", label: "Calendar & Customers" },
          { id: "workload", label: "Team Workload" },
        ]}
      />

      {activeTab === "overview" ? (
        <div className="space-y-6">
          {/* Operational Alerts */}
          <div className="grid gap-4 lg:grid-cols-3">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                  Operational Attention Required
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                <Link
                  href="/service/dispatch"
                  className="flex items-center justify-between rounded-md border border-border-default px-3 py-2 hover:bg-subtle/60"
                >
                  <span>Unassigned Urgent/High Tickets</span>
                  <Badge
                    tone={
                      report.alerts.unassignedUrgentTickets > 0 ? "rose" : "slate"
                    }
                  >
                    {report.alerts.unassignedUrgentTickets}
                  </Badge>
                </Link>
                <Link
                  href="/service/tickets"
                  className="flex items-center justify-between rounded-md border border-border-default px-3 py-2 hover:bg-subtle/60"
                >
                  <span>Overdue Service Tickets</span>
                  <Badge
                    tone={report.alerts.overdueTickets > 0 ? "amber" : "slate"}
                  >
                    {report.alerts.overdueTickets}
                  </Badge>
                </Link>
                <Link
                  href="/crm/follow-ups"
                  className="flex items-center justify-between rounded-md border border-border-default px-3 py-2 hover:bg-subtle/60"
                >
                  <span>Overdue CRM Follow-ups</span>
                  <Badge
                    tone={report.alerts.overdueFollowUps > 0 ? "amber" : "slate"}
                  >
                    {report.alerts.overdueFollowUps}
                  </Badge>
                </Link>
                <Link
                  href="/tasks"
                  className="flex items-center justify-between rounded-md border border-border-default px-3 py-2 hover:bg-subtle/60"
                >
                  <span>Overdue Tasks</span>
                  <Badge tone={report.alerts.overdueTasks > 0 ? "rose" : "slate"}>
                    {report.alerts.overdueTasks}
                  </Badge>
                </Link>
                <Link
                  href="/management/approvals"
                  className="flex items-center justify-between rounded-md border border-border-default px-3 py-2 hover:bg-subtle/60"
                >
                  <span>Pending Approvals</span>
                  <Badge
                    tone={bundle.pendingApprovalsCount > 0 ? "blue" : "slate"}
                  >
                    {bundle.pendingApprovalsCount}
                  </Badge>
                </Link>
                <Link
                  href="/machines"
                  className="flex items-center justify-between rounded-md border border-border-default px-3 py-2 hover:bg-subtle/60"
                >
                  <span>Warranties Expiring (30d)</span>
                  <Badge
                    tone={
                      report.alerts.warrantiesExpiring30d > 0 ? "amber" : "slate"
                    }
                  >
                    {report.alerts.warrantiesExpiring30d}
                  </Badge>
                </Link>
              </CardContent>
            </Card>

            {/* Weekly Activity Trend Chart */}
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-text-muted" />
                  6-Week Operational Volume (Leads vs Tickets vs Resolved)
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid h-48 grid-cols-6 items-end gap-3 border-b border-border-default pb-3">
                  {report.trends.map((b) => {
                    const leadsPct =
                      b.leadsCount > 0
                        ? Math.max(4, Math.round((b.leadsCount / maxTrend) * 100))
                        : 0;
                    const ticketsPct =
                      b.ticketsCount > 0
                        ? Math.max(4, Math.round((b.ticketsCount / maxTrend) * 100))
                        : 0;
                    const resolvedPct =
                      b.resolvedTicketsCount > 0
                        ? Math.max(
                            4,
                            Math.round((b.resolvedTicketsCount / maxTrend) * 100)
                          )
                        : 0;
                    return (
                      <div
                        key={b.bucketLabel}
                        className="flex h-full flex-col items-center justify-end gap-1"
                      >
                        <span className="font-mono text-[10px] text-text-muted tabular-nums">
                          {b.leadsCount}/{b.ticketsCount}/{b.resolvedTicketsCount}
                        </span>
                        <div className="flex h-32 w-full items-end justify-center gap-1">
                          <div
                            className={`w-2.5 rounded-t ${
                              leadsPct > 0 ? "bg-blue-600" : "h-0.5 bg-border-default"
                            }`}
                            style={leadsPct > 0 ? { height: `${leadsPct}%` } : undefined}
                            title={`Leads: ${b.leadsCount}`}
                          />
                          <div
                            className={`w-2.5 rounded-t ${
                              ticketsPct > 0 ? "bg-amber-500" : "h-0.5 bg-border-default"
                            }`}
                            style={ticketsPct > 0 ? { height: `${ticketsPct}%` } : undefined}
                            title={`Reported Tickets: ${b.ticketsCount}`}
                          />
                          <div
                            className={`w-2.5 rounded-t ${
                              resolvedPct > 0
                                ? "bg-emerald-600"
                                : "h-0.5 bg-border-default"
                            }`}
                            style={resolvedPct > 0 ? { height: `${resolvedPct}%` } : undefined}
                            title={`Resolved Tickets: ${b.resolvedTicketsCount}`}
                          />
                        </div>
                        <span className="text-[11px] font-medium text-text-muted">
                          {b.bucketLabel}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <div className="mt-3 flex flex-wrap gap-4 text-xs text-text-secondary">
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-xs bg-blue-600" />
                    Leads Created
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-xs bg-amber-500" />
                    Service Tickets Reported
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600" />
                    Tickets Resolved
                  </span>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Drill-down Previews */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Urgent &amp; Unassigned Tickets Drill-Down</CardTitle>
                <Link
                  href="/service/dispatch"
                  className="shrink-0 text-xs font-medium text-brand-accent hover:underline"
                >
                  Open Dispatch
                </Link>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {bundle.urgentTicketsPreview.length === 0 ? (
                  <p className="text-text-muted">
                    No urgent, escalated, or unassigned tickets right now.
                  </p>
                ) : (
                  bundle.urgentTicketsPreview.map((t) => (
                    <Link
                      key={t.id}
                      href={`/service/tickets?ticket=${t.id}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border-default p-2.5 hover:bg-subtle/60"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-mono font-semibold text-text-primary">
                          {t.ticket_number} ·{" "}
                          <span className="font-sans">{t.customer_name}</span>
                        </p>
                        <p className="truncate text-text-muted">
                          {t.problem_description}
                        </p>
                      </div>
                      <StatusBadge status={t.status_code} />
                    </Link>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Warranties Expiring Within 30 Days</CardTitle>
                <Link
                  href="/machines"
                  className="shrink-0 text-xs font-medium text-brand-accent hover:underline"
                >
                  Machine Registry
                </Link>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {bundle.expiringWarrantiesPreview.length === 0 ? (
                  <p className="text-text-muted">
                    No customer machine warranties expiring within 30 days.
                  </p>
                ) : (
                  bundle.expiringWarrantiesPreview.map((m) => (
                    <Link
                      key={m.id}
                      href={`/machines/${m.id}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border-default p-2.5 hover:bg-subtle/60"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-mono font-semibold text-text-primary">
                          {m.machine_code} ·{" "}
                          <span className="font-sans">{m.model_name}</span>
                        </p>
                        <p className="truncate text-text-muted">
                          {m.customer_name}
                        </p>
                      </div>
                      <Badge tone="amber" className="shrink-0">
                        Ends {m.warranty_end_date}
                      </Badge>
                    </Link>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      ) : null}

      {activeTab === "sales" ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-text-muted" />
                Pipeline Value by Stage
              </CardTitle>
              <Link
                href="/crm/pipeline"
                className="text-xs font-medium text-brand-accent hover:underline"
              >
                Open Pipeline
              </Link>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              {report.pipelineByStage.length === 0 ? (
                <p className="text-text-muted">No opportunities in this window.</p>
              ) : (
                report.pipelineByStage.map((s) => (
                  <div key={s.stageCode} className="space-y-1">
                    <div className="flex justify-between">
                      <span className="font-medium capitalize text-text-primary">
                        {s.stageCode.replace(/_/g, " ")} ({s.count})
                      </span>
                      <span className="font-mono text-text-secondary">
                        {formatCurrency(s.value, currency)}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-subtle">
                      <div
                        className="h-full rounded-full bg-brand-accent"
                        style={{
                          width: `${Math.max(
                            4,
                            Math.round((s.value / maxStageValue) * 100)
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Lead Sources &amp; Sales Performance</CardTitle>
              <Link
                href="/crm/leads"
                className="text-xs font-medium text-brand-accent hover:underline"
              >
                View Leads
              </Link>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              {report.crm.sourcePerformance.length === 0 ? (
                <p className="text-text-muted">No leads in this date window.</p>
              ) : (
                <div className="space-y-2">
                  {report.crm.sourcePerformance.map((src) => (
                    <div
                      key={src.sourceCode}
                      className="flex items-center justify-between rounded-md border border-border-default px-3 py-2"
                    >
                      <span className="capitalize text-text-primary">
                        {src.sourceCode.replace(/_/g, " ")}
                      </span>
                      <Badge tone="blue">{src.count} leads</Badge>
                    </div>
                  ))}
                </div>
              )}
              <div className="grid grid-cols-3 gap-2 border-t border-border-default pt-3">
                <div className="rounded bg-canvas p-2.5">
                  <p className="text-text-muted">New Leads</p>
                  <p className="mt-0.5 text-base font-semibold">
                    {report.crm.newLeads}
                  </p>
                </div>
                <div className="rounded bg-canvas p-2.5">
                  <p className="text-text-muted">Won / Lost</p>
                  <p className="mt-0.5 text-base font-semibold">
                    {report.crm.wonCount} / {report.crm.lostCount}
                  </p>
                </div>
                <div className="rounded bg-canvas p-2.5">
                  <p className="text-text-muted">Win Rate</p>
                  <p className="mt-0.5 text-base font-semibold text-emerald-700">
                    {report.crm.conversionRatePct}%
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {activeTab === "engineering" ? (
        <div className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-4">
            <Card>
              <CardContent>
                <p className="text-xs text-text-muted">Avg Assignment Time</p>
                <p className="mt-1 text-lg font-semibold">
                  {report.service.avgAssignmentMinutes} min
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent>
                <p className="text-xs text-text-muted">Avg First Response</p>
                <p className="mt-1 text-lg font-semibold">
                  {report.service.avgResponseMinutes} min
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent>
                <p className="text-xs text-text-muted">Avg Visit Duration</p>
                <p className="mt-1 text-lg font-semibold">
                  {report.service.avgServiceDurationMinutes} min
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent>
                <p className="text-xs text-text-muted">Revisit Rate</p>
                <p className="mt-1 text-lg font-semibold">
                  {report.service.revisitRatePct}%
                </p>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Wrench className="h-4 w-4 text-text-muted" />
                  Tickets by Status &amp; Category
                </CardTitle>
                {canExport ? (
                  <a
                    href={exportHref("service_sla")}
                    className="text-xs font-medium text-brand-accent hover:underline"
                  >
                    Export SLA CSV
                  </a>
                ) : null}
              </CardHeader>
              <CardContent className="grid gap-4 text-xs sm:grid-cols-2">
                <div className="space-y-1.5">
                  <p className="font-semibold text-text-secondary">By Status</p>
                  {report.ticketStatusBreakdown.length === 0 ? (
                    <p className="text-text-muted">No tickets in range.</p>
                  ) : (
                    report.ticketStatusBreakdown.map((s) => (
                      <div
                        key={s.statusCode}
                        className="flex items-center justify-between rounded border border-border-default px-2.5 py-1.5"
                      >
                        <span className="capitalize">
                          {s.statusCode.replace(/_/g, " ")}
                        </span>
                        <span className="font-semibold">{s.count}</span>
                      </div>
                    ))
                  )}
                </div>
                <div className="space-y-1.5">
                  <p className="font-semibold text-text-secondary">By Category</p>
                  {report.ticketCategoryBreakdown.length === 0 ? (
                    <p className="text-text-muted">No tickets in range.</p>
                  ) : (
                    report.ticketCategoryBreakdown.map((c) => (
                      <div
                        key={c.categoryCode}
                        className="flex items-center justify-between rounded border border-border-default px-2.5 py-1.5"
                      >
                        <span className="capitalize">
                          {c.categoryCode.replace(/_/g, " ")}
                        </span>
                        <span className="font-semibold">{c.count}</span>
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Machine-Wise Issue Frequency</CardTitle>
                <Link
                  href="/machines"
                  className="text-xs font-medium text-brand-accent hover:underline"
                >
                  Open Machines
                </Link>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {report.service.machineIssueFrequency.length === 0 ? (
                  <p className="text-text-muted">
                    No machine serial issue patterns in this window.
                  </p>
                ) : (
                  report.service.machineIssueFrequency.slice(0, 8).map((m) => (
                    <div
                      key={m.machineKey}
                      className="flex items-center justify-between rounded border border-border-default px-3 py-2"
                    >
                      <span className="font-mono font-medium">
                        {m.machineKey}
                      </span>
                      <div className="flex gap-2">
                        <Badge tone="slate">{m.ticketCount} tickets</Badge>
                        {m.openCount > 0 ? (
                          <Badge tone="amber">{m.openCount} open</Badge>
                        ) : null}
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      ) : null}

      {activeTab === "calendar_customers" ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-text-muted" />
                Calendar &amp; Employee Availability Today
              </CardTitle>
              <Link
                href="/calendar"
                className="text-xs font-medium text-brand-accent hover:underline"
              >
                Open Calendar
              </Link>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-canvas p-2.5">
                  <p className="text-text-muted">Upcoming (7d)</p>
                  <p className="mt-0.5 text-base font-semibold">
                    {report.calendarAnalytics.upcoming7DaysMeetings}
                  </p>
                </div>
                <div className="rounded bg-canvas p-2.5">
                  <p className="text-text-muted">Pending Invites</p>
                  <p className="mt-0.5 text-base font-semibold">
                    {report.calendarAnalytics.pendingConfirmations}
                  </p>
                </div>
                <div className="rounded bg-canvas p-2.5">
                  <p className="text-text-muted">Conflict Overrides</p>
                  <p className="mt-0.5 text-base font-semibold text-amber-700">
                    {report.calendarAnalytics.conflictOverridesCount}
                  </p>
                </div>
              </div>
              <div className="space-y-1.5">
                {report.calendarAnalytics.employeeAvailabilityToday.map((e) => (
                  <div
                    key={e.employeeId}
                    className="flex items-center justify-between rounded border border-border-default px-3 py-2"
                  >
                    <div>
                      <p className="font-semibold text-text-primary">
                        {e.fullName}
                      </p>
                      <p className="text-text-muted">
                        {e.designation} · {e.eventsToday} events today
                      </p>
                    </div>
                    <Badge
                      tone={
                        e.availabilityLabel === "Available"
                          ? "emerald"
                          : e.availabilityLabel === "Booked"
                            ? "blue"
                            : e.availabilityLabel === "Busy (3+)"
                              ? "amber"
                              : "rose"
                      }
                    >
                      {e.availabilityLabel}
                    </Badge>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-text-muted" />
                Customer Health &amp; Recurring Technical Issues
              </CardTitle>
              {canExport ? (
                <a
                  href={exportHref("recurring_customers")}
                  className="text-xs font-medium text-brand-accent hover:underline"
                >
                  Export CSV
                </a>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded bg-canvas p-2.5">
                  <p className="text-text-muted">New in Range</p>
                  <p className="mt-0.5 text-base font-semibold">
                    {report.customerAnalytics.newCustomersInRange}
                  </p>
                </div>
                <div className="rounded bg-canvas p-2.5">
                  <p className="text-text-muted">Active Accounts</p>
                  <p className="mt-0.5 text-base font-semibold">
                    {report.customerAnalytics.activeCustomersCount}
                  </p>
                </div>
                <div className="rounded bg-canvas p-2.5">
                  <p className="text-text-muted">w/ Active Deals</p>
                  <p className="mt-0.5 text-base font-semibold">
                    {report.customerAnalytics.customersWithActiveOpps}
                  </p>
                </div>
                <div className="rounded bg-canvas p-2.5">
                  <p className="text-text-muted">w/ Open Tickets</p>
                  <p className="mt-0.5 text-base font-semibold text-amber-700">
                    {report.customerAnalytics.customersWithOpenTickets}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="font-semibold text-text-secondary">
                  Customers with 2+ Service Tickets
                </p>
                {report.customerAnalytics.recurringIssueCustomers.length === 0 ? (
                  <p className="text-text-muted">
                    No customers with recurring technical issues yet.
                  </p>
                ) : (
                  report.customerAnalytics.recurringIssueCustomers
                    .slice(0, 8)
                    .map((c) => (
                      <Link
                        key={c.customerId}
                        href={`/customers/${c.customerId}?tab=service`}
                        className="flex items-center justify-between rounded border border-border-default px-3 py-2 hover:bg-subtle/60"
                      >
                        <div>
                          <p className="font-semibold text-text-primary">
                            {c.businessName}
                          </p>
                          <p className="font-mono text-[11px] text-text-muted">
                            {c.customerCode}
                          </p>
                        </div>
                        <div className="flex gap-1.5">
                          <Badge tone="slate">{c.ticketCount} total</Badge>
                          {c.openTicketCount > 0 ? (
                            <Badge tone="rose">{c.openTicketCount} open</Badge>
                          ) : null}
                        </div>
                      </Link>
                    ))
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {activeTab === "workload" ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-4 w-4 text-text-muted" />
              Company-Wide Employee Workload &amp; Performance Matrix
            </CardTitle>
            {canExport ? (
              <a
                href={exportHref("employee_workload")}
                className="inline-flex items-center gap-1 text-xs font-medium text-brand-accent hover:underline"
              >
                <Download className="h-3.5 w-3.5" />
                Download Workload CSV
              </a>
            ) : null}
          </CardHeader>
          <CardContent>
            {/* Mobile Employee Matrix Cards */}
            <div className="space-y-3 md:hidden">
              {report.employeeWorkload.map((w) => {
                const overdueTotal = w.overdueFollowUps + w.overdueTasks;
                return (
                  <div
                    key={w.employeeId}
                    className="rounded-md border border-border-default bg-canvas p-3 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-text-primary">
                          {w.fullName}
                        </p>
                        <p className="text-[11px] text-text-muted">
                          {w.employeeCode} · {w.designation}
                        </p>
                      </div>
                      {overdueTotal > 0 ? (
                        <Badge tone="rose">{overdueTotal} overdue</Badge>
                      ) : (
                        <Badge tone="emerald">On track</Badge>
                      )}
                    </div>
                    <div className="mt-2.5 grid grid-cols-3 gap-2 text-[11px] text-text-secondary">
                      <span>Leads: <strong className="text-text-primary">{w.leadsAssigned}</strong></span>
                      <span>Deals: <strong className="text-text-primary">{w.activeOpps}</strong></span>
                      <span>Won: <strong className="text-emerald-700 dark:text-emerald-400">{w.wonDeals}</strong></span>
                      <span>Tickets: <strong className="text-text-primary">{w.openServiceTickets}</strong></span>
                      <span>Visits: <strong className="text-text-primary">{w.scheduledVisits}/{w.completedVisits}</strong></span>
                      <span>Tasks: <strong className="text-text-primary">{w.openTasks}</strong></span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
              <thead className="border-b border-border-default text-text-muted">
                <tr>
                  <th className="py-2.5 pr-3 font-medium">Employee</th>
                  <th className="py-2.5 px-2 font-medium">Active Leads</th>
                  <th className="py-2.5 px-2 font-medium">Active Deals</th>
                  <th className="py-2.5 px-2 font-medium">Won</th>
                  <th className="py-2.5 px-2 font-medium">Open Tickets</th>
                  <th className="py-2.5 px-2 font-medium">Sched. Visits</th>
                  <th className="py-2.5 px-2 font-medium">Done Visits</th>
                  <th className="py-2.5 px-2 font-medium">Open Tasks</th>
                  <th className="py-2.5 px-2 font-medium">Overdue</th>
                  <th className="py-2.5 pl-2 font-medium">Events (7d)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-default">
                {report.employeeWorkload.map((w) => (
                  <tr key={w.employeeId} className="hover:bg-subtle/40">
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold text-text-primary">
                        {w.fullName}
                      </p>
                      <p className="text-[11px] text-text-muted">
                        {w.employeeCode} · {w.designation}
                      </p>
                    </td>
                    <td className="py-2.5 px-2">{w.leadsAssigned}</td>
                    <td className="py-2.5 px-2">{w.activeOpps}</td>
                    <td className="py-2.5 px-2 text-emerald-700 dark:text-emerald-400 font-medium">
                      {w.wonDeals}
                    </td>
                    <td className="py-2.5 px-2 font-medium">
                      {w.openServiceTickets}
                    </td>
                    <td className="py-2.5 px-2">{w.scheduledVisits}</td>
                    <td className="py-2.5 px-2 text-blue-700 dark:text-blue-400">
                      {w.completedVisits}
                    </td>
                    <td className="py-2.5 px-2">{w.openTasks}</td>
                    <td className="py-2.5 px-2">
                      {w.overdueFollowUps + w.overdueTasks > 0 ? (
                        <Badge tone="rose">
                          {w.overdueFollowUps + w.overdueTasks}
                        </Badge>
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      )}
                    </td>
                    <td className="py-2.5 pl-2">{w.upcomingEvents7d}</td>
                  </tr>
                ))}
              </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {canApprove && bundle.pendingApprovalsCount > 0 ? (
        <div className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200 print:hidden">
          <span>
            <strong>{bundle.pendingApprovalsCount}</strong> approval request(s)
            are waiting for management decision.
          </span>
          <Link
            href="/management/approvals"
            className="font-semibold text-amber-900 underline dark:text-amber-300"
          >
            Review Approvals
          </Link>
        </div>
      ) : null}
    </div>
  );
}

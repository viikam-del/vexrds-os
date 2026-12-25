"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  Bot,
  Play,
  ShieldAlert,
  Wrench,
  Zap,
} from "lucide-react";
import type { AutomationRuleRow } from "@/core/db/types";
import {
  runAutomationRulesAction,
  toggleAutomationRuleAction,
} from "@/modules/intelligence/actions";
import type { MachinePredictiveAssessment } from "@/modules/intelligence/predictive";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface Props {
  overview: {
    assessments: MachinePredictiveAssessment[];
    rules: AutomationRuleRow[];
    canManageRules: boolean;
    canRunRules: boolean;
  };
  canCreateTicket: boolean;
}

const RISK_TONE: Record<
  MachinePredictiveAssessment["riskLevel"],
  "rose" | "amber" | "blue" | "emerald"
> = {
  critical: "rose",
  elevated: "amber",
  medium: "blue",
  low: "emerald",
};

export function PredictiveClient({ overview, canCreateTicket }: Props) {
  const router = useRouter();
  const [running, setRunning] = React.useState(false);
  const [runResult, setRunResult] = React.useState<string | null>(null);
  const [togglingId, setTogglingId] = React.useState<string | null>(null);

  const criticalCount = overview.assessments.filter(
    (a) => a.riskLevel === "critical"
  ).length;
  const elevatedCount = overview.assessments.filter(
    (a) => a.riskLevel === "elevated"
  ).length;
  const repeatBreakdowns = overview.assessments.filter(
    (a) => a.breakdownsLast60d >= 2
  ).length;

  async function handleRunRules() {
    setRunning(true);
    setRunResult(null);
    const res = await runAutomationRulesAction();
    setRunning(false);
    if (!res.ok) {
      setRunResult(`Error: ${res.error}`);
      return;
    }
    setRunResult(
      `Evaluated ${res.data.rulesEvaluated} active rule(s); triggered ${res.data.notificationsCreated} new alert(s).`
    );
    router.refresh();
  }

  async function handleToggle(rule: AutomationRuleRow) {
    setTogglingId(rule.id);
    await toggleAutomationRuleAction({
      id: rule.id,
      isActive: !rule.is_active,
    });
    setTogglingId(null);
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Predictive Maintenance & Workflow Automation"
        description="Live risk scoring across installed machines based on 60-day breakdowns, spare-part wear, service interval age, and warranty expiry."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link
              href="/assistant"
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border-default bg-surface px-3 text-xs font-medium text-text-primary hover:bg-subtle"
            >
              <Bot className="h-3.5 w-3.5" />
              AI Troubleshooter
            </Link>
            {overview.canRunRules ? (
              <Button size="sm" onClick={handleRunRules} disabled={running}>
                <Play className="h-3.5 w-3.5" />
                {running ? "Running Rules..." : "Run Automation Rules"}
              </Button>
            ) : null}
          </div>
        }
      />

      {runResult ? (
        <div className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/50 dark:text-blue-200">
          {runResult}
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="flex items-center justify-between">
            <div>
              <p className="text-xs text-text-muted">Critical Risk Assets</p>
              <p className="mt-1 text-2xl font-semibold text-red-700 dark:text-red-400">
                {criticalCount}
              </p>
            </div>
            <ShieldAlert className="h-5 w-5 text-red-600" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center justify-between">
            <div>
              <p className="text-xs text-text-muted">Elevated Risk Assets</p>
              <p className="mt-1 text-2xl font-semibold text-amber-700">
                {elevatedCount}
              </p>
            </div>
            <AlertTriangle className="h-5 w-5 text-amber-600" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center justify-between">
            <div>
              <p className="text-xs text-text-muted">Repeat Breakdowns (60d)</p>
              <p className="mt-1 text-2xl font-semibold text-text-primary">
                {repeatBreakdowns}
              </p>
            </div>
            <Wrench className="h-5 w-5 text-text-muted" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center justify-between">
            <div>
              <p className="text-xs text-text-muted">Active Automation Rules</p>
              <p className="mt-1 text-2xl font-semibold text-emerald-700">
                {overview.rules.filter((r) => r.is_active).length}
              </p>
            </div>
            <Zap className="h-5 w-5 text-emerald-600" />
          </CardContent>
        </Card>
      </div>

      {/* Predictive Machine Health Table */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-text-muted" />
            Machine Risk &amp; Preventive Maintenance Prioritization (
            {overview.assessments.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {overview.assessments.length === 0 ? (
            <p className="text-xs text-text-muted">
              Register machines in the Machine Registry to see live predictive health scores.
            </p>
          ) : (
            <div className="space-y-4">
              {/* Mobile Predictive Risk Cards */}
              <div className="space-y-3 md:hidden">
                {overview.assessments.map((a) => (
                  <div
                    key={a.machineId}
                    className="rounded-md border border-border-default bg-canvas p-3 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Link
                          href={`/machines/${a.machineId}`}
                          className="font-mono font-semibold text-brand-accent hover:underline"
                        >
                          {a.machineCode} · {a.modelName}
                        </Link>
                        <p className="text-text-muted">
                          {a.customerName}
                          {a.serialNumber ? ` · SN ${a.serialNumber}` : ""}
                        </p>
                      </div>
                      <Badge tone={RISK_TONE[a.riskLevel]}>
                        {a.riskScore}/100
                      </Badge>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2 text-[11px] text-text-secondary">
                      <span>60d Failures: <strong className="text-text-primary">{a.breakdownsLast60d}</strong></span>
                      <span>Last Service: <strong className="text-text-primary">{a.daysSinceLastService !== null ? `${a.daysSinceLastService}d ago` : "—"}</strong></span>
                    </div>
                    <p className="mt-1.5 text-text-secondary">
                      Signals: {a.reasons.length > 0 ? a.reasons.join("; ") : "Healthy"}
                    </p>
                    <p className="mt-1 font-medium text-text-primary">
                      {a.recommendedAction}
                    </p>
                    {canCreateTicket && a.riskScore >= 20 ? (
                      <Link
                        href={`/service/tickets?new=1&customerId=${a.customerId}`}
                        className="mt-2 inline-flex min-h-9 items-center font-medium text-brand-accent hover:underline"
                      >
                        + Schedule Maintenance Ticket
                      </Link>
                    ) : null}
                  </div>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-xs">
                <thead className="border-b border-border-default text-text-muted">
                  <tr>
                    <th className="py-2.5 pr-3 font-medium">Machine &amp; Customer</th>
                    <th className="py-2.5 px-2 font-medium">Risk Score</th>
                    <th className="py-2.5 px-2 font-medium">60d Failures</th>
                    <th className="py-2.5 px-2 font-medium">Days Since Service</th>
                    <th className="py-2.5 px-2 font-medium">Signals</th>
                    <th className="py-2.5 pl-2 font-medium">Recommended Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-default">
                  {overview.assessments.map((a) => (
                    <tr key={a.machineId} className="hover:bg-subtle/40">
                      <td className="py-3 pr-3">
                        <Link
                          href={`/machines/${a.machineId}`}
                          className="font-mono font-semibold text-brand-accent hover:underline"
                        >
                          {a.machineCode} · {a.modelName}
                        </Link>
                        <p className="text-text-muted">
                          {a.customerName}
                          {a.serialNumber ? ` · SN ${a.serialNumber}` : ""}
                        </p>
                      </td>
                      <td className="py-3 px-2">
                        <Badge tone={RISK_TONE[a.riskLevel]}>
                          {a.riskScore}/100 ({a.riskLevel})
                        </Badge>
                      </td>
                      <td className="py-3 px-2 font-medium">
                        {a.breakdownsLast60d}
                      </td>
                      <td className="py-3 px-2 text-text-secondary">
                        {a.daysSinceLastService !== null
                          ? `${a.daysSinceLastService}d`
                          : "—"}
                      </td>
                      <td className="py-3 px-2 text-text-secondary">
                        {a.reasons.length > 0 ? a.reasons.join("; ") : "Healthy"}
                      </td>
                      <td className="py-3 pl-2">
                        <p className="text-text-primary">{a.recommendedAction}</p>
                        {canCreateTicket && a.riskScore >= 20 ? (
                          <Link
                            href={`/service/tickets?new=1&customerId=${a.customerId}`}
                            className="mt-1 inline-block font-medium text-brand-accent hover:underline"
                          >
                            + Schedule Maintenance Ticket
                          </Link>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
                </table>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Workflow Automation Rules */}
      {overview.rules.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-text-muted" />
              Automated Operational Triggers
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-2">
            {overview.rules.map((rule) => (
              <div
                key={rule.id}
                className="flex flex-col justify-between gap-3 rounded-lg border border-border-default p-3.5 text-xs"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-text-muted">
                      {rule.rule_code}
                    </span>
                    <Badge tone={rule.is_active ? "emerald" : "slate"}>
                      {rule.is_active ? "Active" : "Paused"}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-text-primary">
                    {rule.name}
                  </p>
                  <p className="mt-1 text-text-secondary">{rule.description}</p>
                </div>
                <div className="flex items-center justify-between border-t border-border-default pt-2.5 text-[11px] text-text-muted">
                  <span>
                    Runs: {rule.runs_count}
                    {rule.last_run_at
                      ? ` · Last: ${new Date(rule.last_run_at).toLocaleString()}`
                      : " · Never run"}
                  </span>
                  {overview.canManageRules ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={togglingId === rule.id}
                      onClick={() => handleToggle(rule)}
                    >
                      {rule.is_active ? "Pause" : "Enable"}
                    </Button>
                  ) : null}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarPlus,
  FileCheck2,
  FileText,
  Plus,
  RefreshCw,
  Search,
} from "lucide-react";
import type { AmcContractView } from "@/modules/amc/service";
import {
  AMC_TYPES,
  deriveAmcDisplayStatus,
} from "@/modules/amc/schemas";
import {
  createAmcContractAction,
  createAmcRenewalOpportunityAction,
  scheduleAmcPmTicketAction,
} from "@/modules/amc/actions";
import type { CustomerListItem } from "@/modules/customers/service";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import {
  FormAlert,
  FormChipGroup,
  FormField,
  FormFooter,
  FormSection,
} from "@/components/ui/form-layout";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { addYearsMinusOneDay } from "@/lib/form-presets";
import { formatCurrency } from "@/lib/utils";
import { useSyncedState } from "@/lib/use-synced-state";

interface MachineOption {
  id: string;
  customer_id: string;
  machine_code: string;
  model_name: string;
  serial_number: string | null;
}

interface Props {
  currency: string;
  contracts: AmcContractView[];
  customers: CustomerListItem[];
  machines: MachineOption[];
  todayIso: string;
  canCreate: boolean;
  canSchedulePm: boolean;
  canCreateRenewal: boolean;
}

export function AmcClient({
  currency,
  contracts,
  customers,
  machines,
  todayIso,
  canCreate,
  canSchedulePm,
  canCreateRenewal,
}: Props) {
  const router = useRouter();
  const { toast } = useToast();
  const [contractRows, setContractRows] = useSyncedState(contracts);

  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [schedulingId, setSchedulingId] = React.useState<string | null>(null);
  const [renewingId, setRenewingId] = React.useState<string | null>(null);
  const [banner, setBanner] = React.useState<string | null>(null);

  const enriched = React.useMemo(
    () =>
      contractRows.map((c) => ({
        ...c,
        computedStatus: deriveAmcDisplayStatus(c.end_date, c.status, todayIso),
      })),
    [contractRows, todayIso]
  );

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return enriched.filter((c) => {
      if (statusFilter !== "all" && c.computedStatus !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        c.contract_number.toLowerCase().includes(q) ||
        (c.customer?.business_name ?? "").toLowerCase().includes(q) ||
        (c.machine?.model_name ?? "").toLowerCase().includes(q) ||
        (c.machine?.serial_number ?? "").toLowerCase().includes(q)
      );
    });
  }, [enriched, search, statusFilter]);

  const activeCount = enriched.filter(
    (c) => c.computedStatus === "active" || c.computedStatus === "expiring_soon"
  ).length;
  const expiringCount = enriched.filter(
    (c) => c.computedStatus === "expiring_soon"
  ).length;
  const pmDueCount = enriched.filter(
    (c) =>
      c.computedStatus !== "expired" &&
      c.computedStatus !== "cancelled" &&
      c.next_pm_due_date &&
      c.next_pm_due_date <= todayIso
  ).length;
  const totalValue = enriched
    .filter((c) => c.computedStatus === "active" || c.computedStatus === "expiring_soon")
    .reduce((sum, c) => sum + Number(c.annual_value || 0), 0);

  async function handleSchedulePm(contractId: string) {
    setSchedulingId(contractId);
    setBanner(null);
    const res = await scheduleAmcPmTicketAction(contractId);
    setSchedulingId(null);
    if (!res.ok) {
      setBanner(`Error: ${res.error}`);
      toast({ title: res.error, tone: "error" });
      return;
    }
    const msg = `Scheduled Preventive Maintenance Ticket ${res.data.ticketNumber} — queued in Dispatch Board.`;
    setBanner(msg);
    toast({ title: msg, tone: "success" });
    router.refresh();
  }

  async function handleCreateRenewal(contractId: string) {
    setRenewingId(contractId);
    setBanner(null);
    const res = await createAmcRenewalOpportunityAction(contractId);
    setRenewingId(null);
    if (!res.ok) {
      setBanner(`Error: ${res.error}`);
      toast({ title: res.error, tone: "error" });
      return;
    }
    const msg = `Opened Renewal Opportunity ${res.data.opportunityCode} in Sales Pipeline.`;
    setBanner(msg);
    toast({ title: msg, tone: "success" });
    router.refresh();
  }

  return (
    <div className="space-y-5">
      {banner ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200">
          {banner}
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card>
          <CardContent className="p-3.5">
            <p className="text-[11px] text-text-muted">Active AMCs</p>
            <p className="mt-1 text-xl font-semibold text-emerald-700">
              {activeCount}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5">
            <p className="text-[11px] text-text-muted">Expiring Within 30d</p>
            <p className="mt-1 text-xl font-semibold text-amber-700">
              {expiringCount}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5">
            <p className="text-[11px] text-text-muted">PM Visits Due Now</p>
            <p className="mt-1 text-xl font-semibold text-brand-accent">
              {pmDueCount}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5">
            <p className="text-[11px] text-text-muted">Recurring AMC Value</p>
            <p className="mt-1 font-mono text-xl font-semibold text-text-primary">
              {formatCurrency(totalValue, currency)}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-text-muted" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Contract #, customer, serial..."
              className="pl-8"
            />
          </div>
          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full sm:w-44"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="expiring_soon">Expiring Soon</option>
            <option value="expired">Expired</option>
          </Select>
        </div>

        {canCreate ? (
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            New AMC Contract
          </Button>
        ) : null}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={FileCheck2}
          title="No AMC contracts found"
          description="Create Annual Maintenance Contracts to automate preventive service intervals, SLA tracking, and renewal follow-ups."
          action={
            canCreate ? (
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                <Plus className="h-3.5 w-3.5" />
                Create First AMC
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          {/* Mobile Cards */}
          <div className="space-y-3 md:hidden">
            {filtered.map((c) => {
              const statusTone =
                c.computedStatus === "active"
                  ? "emerald"
                  : c.computedStatus === "expiring_soon"
                    ? "amber"
                    : c.computedStatus === "expired"
                      ? "rose"
                      : "slate";
              const pmDue =
                c.next_pm_due_date && c.next_pm_due_date <= todayIso;

              return (
                <div
                  key={c.id}
                  className="rounded-lg border border-border-default bg-surface p-4 text-xs shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-sm font-semibold text-text-primary">
                        {c.contract_number}
                      </p>
                      <p className="capitalize text-text-muted">
                        {c.contract_type.replace(/_/g, " ")}
                      </p>
                    </div>
                    <Badge tone={statusTone} className="capitalize">
                      {c.computedStatus.replace(/_/g, " ")}
                    </Badge>
                  </div>
                  <div className="mt-2 space-y-1">
                    {c.customer ? (
                      <Link
                        href={`/customers/${c.customer.id}`}
                        className="block font-semibold text-brand-accent hover:underline"
                      >
                        {c.customer.business_name}
                      </Link>
                    ) : null}
                    {c.machine ? (
                      <Link
                        href={`/machines/${c.machine.id}`}
                        className="block text-text-secondary hover:underline"
                      >
                        {c.machine.model_name} (
                        {c.machine.serial_number ?? c.machine.machine_code})
                      </Link>
                    ) : null}
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-border-default pt-2.5">
                    <div>
                      <p className="font-mono font-semibold text-text-primary">
                        {formatCurrency(c.annual_value, currency)}/yr ·{" "}
                        {c.visits_used}/{c.visits_included} PMs
                      </p>
                      <p
                        className={
                          pmDue
                            ? "font-semibold text-amber-700"
                            : "text-text-muted"
                        }
                      >
                        Ends {c.end_date} · Next PM: {c.next_pm_due_date ?? "—"}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <a
                        href={`/api/amc/${c.id}/certificate`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-10 items-center gap-1 rounded-md border border-border-default bg-surface px-3 py-1.5 text-xs font-medium text-text-primary hover:bg-subtle sm:min-h-8 sm:px-2.5"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        Certificate
                      </a>
                      {c.renewal_opportunity_id ? (
                        <Link
                          href={`/crm/pipeline?opp=${c.renewal_opportunity_id}`}
                          className="inline-flex min-h-10 items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100 sm:min-h-8 sm:px-2.5 dark:border-blue-900/60 dark:bg-blue-950/50 dark:text-blue-300 dark:hover:bg-blue-950/80"
                        >
                          Renewal Deal →
                        </Link>
                      ) : canCreateRenewal &&
                        (c.computedStatus === "expiring_soon" ||
                          c.computedStatus === "expired" ||
                          c.computedStatus === "active") ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={renewingId === c.id}
                          onClick={() => handleCreateRenewal(c.id)}
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          {renewingId === c.id ? "Opening..." : "Renew Deal"}
                        </Button>
                      ) : null}
                      {canSchedulePm &&
                      c.computedStatus !== "expired" &&
                      c.computedStatus !== "cancelled" ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={schedulingId === c.id}
                          onClick={() => handleSchedulePm(c.id)}
                        >
                          <CalendarPlus className="h-3.5 w-3.5" />
                          {schedulingId === c.id ? "Creating..." : "Schedule PM"}
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden overflow-hidden rounded-lg border border-border-default bg-surface md:block">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
              <thead className="border-b border-border-default bg-subtle/70 text-xs font-medium text-text-secondary">
                <tr>
                  <th className="px-4 py-3">Contract</th>
                  <th className="px-4 py-3">Customer &amp; Machine</th>
                  <th className="px-4 py-3">Coverage &amp; SLA</th>
                  <th className="px-4 py-3">PM Schedule</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-default">
                {filtered.map((c) => {
                  const statusTone =
                    c.computedStatus === "active"
                      ? "emerald"
                      : c.computedStatus === "expiring_soon"
                        ? "amber"
                        : c.computedStatus === "expired"
                          ? "rose"
                          : "slate";
                  const pmDue =
                    c.next_pm_due_date && c.next_pm_due_date <= todayIso;

                  return (
                    <tr key={c.id} className="hover:bg-canvas/70">
                      <td className="px-4 py-3 text-xs">
                        <p className="font-mono font-semibold text-text-primary">
                          {c.contract_number}
                        </p>
                        <p className="text-text-muted capitalize">
                          {c.contract_type.replace(/_/g, " ")}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {c.customer ? (
                          <Link
                            href={`/customers/${c.customer.id}`}
                            className="font-medium text-brand-accent hover:underline"
                          >
                            {c.customer.business_name}
                          </Link>
                        ) : (
                          <span>Customer</span>
                        )}
                        {c.machine ? (
                          <p className="text-text-muted">
                            <Link
                              href={`/machines/${c.machine.id}`}
                              className="hover:underline"
                            >
                              {c.machine.model_name} (
                              {c.machine.serial_number ?? c.machine.machine_code})
                            </Link>
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p className="font-mono text-text-primary">
                          {formatCurrency(c.annual_value, currency)}/yr
                        </p>
                        <p className="text-text-muted">
                          {c.visits_used}/{c.visits_included} PM visits · SLA{" "}
                          {c.sla_response_hours}h
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p className="text-text-primary">
                          Ends: {c.end_date}
                        </p>
                        <p
                          className={
                            pmDue
                              ? "font-semibold text-amber-700"
                              : "text-text-muted"
                          }
                        >
                          Next PM: {c.next_pm_due_date ?? "—"}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={statusTone} className="capitalize">
                          {c.computedStatus.replace(/_/g, " ")}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <a
                            href={`/api/amc/${c.id}/certificate`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-border-default bg-surface px-2.5 text-xs font-medium text-text-primary hover:bg-subtle"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            Certificate
                          </a>
                          {c.renewal_opportunity_id ? (
                            <Link
                              href={`/crm/pipeline?opp=${c.renewal_opportunity_id}`}
                              className="inline-flex h-8 items-center rounded-md border border-blue-200 bg-blue-50 px-2.5 text-xs font-medium text-blue-700 hover:bg-blue-100 dark:border-blue-900/60 dark:bg-blue-950/50 dark:text-blue-300 dark:hover:bg-blue-950/80"
                            >
                              Renewal Deal →
                            </Link>
                          ) : canCreateRenewal &&
                            c.computedStatus !== "cancelled" ? (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={renewingId === c.id}
                              onClick={() => handleCreateRenewal(c.id)}
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                              {renewingId === c.id ? "Opening..." : "Renew Deal"}
                            </Button>
                          ) : null}
                          {canSchedulePm &&
                          c.computedStatus !== "expired" &&
                          c.computedStatus !== "cancelled" ? (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={schedulingId === c.id}
                              onClick={() => handleSchedulePm(c.id)}
                            >
                              <CalendarPlus className="h-3.5 w-3.5" />
                              {schedulingId === c.id
                                ? "Creating..."
                                : "Schedule PM"}
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </div>
        </div>
      )}

      <CreateAmcDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        currency={currency}
        customers={customers}
        machines={machines}
        todayIso={todayIso}
        onSaved={(optimisticContract) => {
          setCreateOpen(false);
          if (optimisticContract) {
            setContractRows((prev) => [optimisticContract, ...prev]);
          }
          toast({
            tone: "success",
            title: optimisticContract
              ? `Created ${optimisticContract.contract_number}`
              : "AMC Contract created",
          });
          React.startTransition(() => router.refresh());
        }}
      />
    </div>
  );
}

function CreateAmcDialog({
  open,
  onClose,
  currency,
  customers,
  machines,
  todayIso,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  currency: string;
  customers: CustomerListItem[];
  machines: MachineOption[];
  todayIso: string;
  onSaved: (optimisticContract?: AmcContractView) => void;
}) {
  const defaultEnd = React.useMemo(() => {
    const d = new Date(todayIso);
    d.setFullYear(d.getFullYear() + 1);
    return d.toISOString().slice(0, 10);
  }, [todayIso]);

  const [customerId, setCustomerId] = React.useState("");
  const [machineId, setMachineId] = React.useState("");
  const [contractType, setContractType] = React.useState<
    "comprehensive" | "non_comprehensive" | "pm_only"
  >("comprehensive");
  const [startDate, setStartDate] = React.useState(todayIso);
  const [endDate, setEndDate] = React.useState(defaultEnd);
  const [pmFrequencyDays, setPmFrequencyDays] = React.useState("90");
  const [visitsIncluded, setVisitsIncluded] = React.useState("4");
  const [slaHours, setSlaHours] = React.useState("24");
  const [annualValue, setAnnualValue] = React.useState("45000");
  const [notes, setNotes] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const customerMachines = machines.filter((m) => m.customer_id === customerId);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const freqDays = Number(pmFrequencyDays || 90);
    const res = await createAmcContractAction({
      customerId,
      machineId,
      contractType,
      startDate,
      endDate,
      pmFrequencyDays: freqDays,
      visitsIncluded: Number(visitsIncluded || 4),
      slaResponseHours: Number(slaHours || 24),
      annualValue: Number(annualValue || 0),
      notes,
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    const cust = customers.find((c) => c.id === customerId) ?? null;
    const mac = machines.find((m) => m.id === machineId) ?? null;
    const nextPm = new Date(startDate);
    nextPm.setDate(nextPm.getDate() + freqDays);
    const nowIsoStr = new Date().toISOString();
    const optimistic: AmcContractView = {
      id: res.data.id,
      company_id: "",
      contract_number: res.data.contractNumber,
      customer_id: customerId,
      machine_id: machineId,
      contract_type: contractType,
      start_date: startDate,
      end_date: endDate,
      pm_frequency_days: freqDays,
      visits_included: Number(visitsIncluded || 4),
      visits_used: 0,
      sla_response_hours: Number(slaHours || 24),
      annual_value: Number(annualValue || 0),
      status: "active",
      next_pm_due_date: Number.isNaN(nextPm.getTime())
        ? null
        : nextPm.toISOString().slice(0, 10),
      notes: notes || null,
      renewal_opportunity_id: null,
      created_at: nowIsoStr,
      updated_at: nowIsoStr,
      deleted_at: null,
      customer: cust
        ? {
            id: cust.id,
            business_name: cust.business_name,
            customer_code: cust.customer_code,
          }
        : null,
      machine: mac
        ? {
            id: mac.id,
            machine_code: mac.machine_code,
            model_name: mac.model_name,
            serial_number: mac.serial_number,
            customer_location_id: null,
          }
        : null,
    };
    onSaved(optimistic);
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New AMC / Preventive Maintenance Contract"
      description="Link an active customer and machine instance to track PM visits and SLA response targets."
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <FormAlert message={error} />

        <FormSection title="1. Covered Customer & Machine">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Customer" required>
              <Select
                required
                value={customerId}
                onChange={(e) => {
                  setCustomerId(e.target.value);
                  setMachineId("");
                }}
              >
                <option value="">Select customer...</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.business_name} ({c.customer_code})
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField label="Covered Machine" required>
              <Select
                required
                value={machineId}
                onChange={(e) => setMachineId(e.target.value)}
                disabled={!customerId}
              >
                <option value="">
                  {customerId ? "Select machine..." : "Select a customer first"}
                </option>
                {customerMachines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.model_name} ({m.serial_number ?? m.machine_code})
                  </option>
                ))}
              </Select>
            </FormField>
          </div>
        </FormSection>

        <FormSection title="2. SLA Package & Schedule">
          <FormChipGroup
            label="Quick Contract Package Presets"
            items={[
              { label: "1-Yr Comp · 4 PM / 24h SLA", value: "comp_4" },
              { label: "1-Yr Non-Comp · 4 PM / 48h SLA", value: "noncomp_4" },
              { label: "PM-Only · Semi-Annual (2 PM)", value: "pm_2" },
            ]}
            onSelect={(preset) => {
              const baseStart = startDate || todayIso;
              setEndDate(addYearsMinusOneDay(baseStart, 1));
              if (preset === "comp_4") {
                setContractType("comprehensive");
                setPmFrequencyDays("90");
                setVisitsIncluded("4");
                setSlaHours("24");
              } else if (preset === "noncomp_4") {
                setContractType("non_comprehensive");
                setPmFrequencyDays("90");
                setVisitsIncluded("4");
                setSlaHours("48");
              } else {
                setContractType("pm_only");
                setPmFrequencyDays("180");
                setVisitsIncluded("2");
                setSlaHours("72");
              }
            }}
          />

          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Contract Type">
              <Select
                value={contractType}
                onChange={(e) =>
                  setContractType(
                    e.target.value as
                      | "comprehensive"
                      | "non_comprehensive"
                      | "pm_only"
                  )
                }
              >
                {AMC_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label={`Annual Contract Value (${currency})`}>
              <Input
                type="number"
                min="0"
                value={annualValue}
                onChange={(e) => setAnnualValue(e.target.value)}
              />
            </FormField>
            <FormField label="Start Date" required>
              <Input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </FormField>
            <FormField label="End Date" required>
              <Input
                type="date"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </FormField>
            <FormField label="PM Interval (days)">
              <Input
                type="number"
                min="15"
                max="365"
                value={pmFrequencyDays}
                onChange={(e) => setPmFrequencyDays(e.target.value)}
              />
            </FormField>
            <div className="grid grid-cols-2 gap-2">
              <FormField label="PM Visits">
                <Input
                  type="number"
                  min="0"
                  max="50"
                  value={visitsIncluded}
                  onChange={(e) => setVisitsIncluded(e.target.value)}
                />
              </FormField>
              <FormField label="SLA (hrs)">
                <Input
                  type="number"
                  min="1"
                  max="168"
                  value={slaHours}
                  onChange={(e) => setSlaHours(e.target.value)}
                />
              </FormField>
            </div>
          </div>

          <FormField label="Exclusions & Service Terms">
            <Textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Excluded consumables (printheads, UV lamps, inks), voltage / air supply requirements..."
            />
          </FormField>
        </FormSection>

        <FormFooter
          onCancel={onClose}
          saving={saving}
          savingLabel="Creating..."
          submitLabel="Create AMC Contract"
          disabled={!machineId}
        />
      </form>
    </Dialog>
  );
}

"use client";

import * as React from "react";
import { Plus, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import type { CompanyRow, SystemConfigRow } from "@/core/db/types";
import {
  seedDemoDataAction,
  updateCompanyProfileAction,
  upsertSystemConfigAction,
} from "@/modules/admin/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";

const CONFIG_TYPES = [
  { code: "customer_category", label: "Customer Categories" },
  { code: "lead_source", label: "Lead Sources" },
  { code: "pipeline_stage", label: "Sales Pipeline Stages" },
  { code: "service_category", label: "Service Categories" },
  { code: "ticket_status", label: "Service Ticket Statuses" },
  { code: "event_category", label: "Calendar Event Categories" },
  { code: "priority", label: "Priorities" },
  { code: "product_category", label: "Product Categories" },
];

const DAY_ORDER = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const DAY_LABELS: Record<string, string> = {
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
  sun: "Sunday",
};

export function CompanyConfigClient({
  company,
  configs,
  canEdit,
  envStatus,
}: {
  company: CompanyRow;
  configs: SystemConfigRow[];
  canEdit: boolean;
  envStatus: {
    adminKeyConfigured: boolean;
    geminiConfigured: boolean;
    cronSecretConfigured: boolean;
  };
}) {
  const router = useRouter();
  const [name, setName] = React.useState(company.name);
  const [industry, setIndustry] = React.useState(company.industry);
  const [currency, setCurrency] = React.useState(company.currency);
  const [timezone, setTimezone] = React.useState(company.timezone);
  const [contactEmail, setContactEmail] = React.useState(
    company.contact_email ?? ""
  );
  const [contactPhone, setContactPhone] = React.useState(
    company.contact_phone ?? ""
  );
  const [workingHours, setWorkingHours] = React.useState(
    company.working_hours ?? {}
  );
  const [savingCompany, setSavingCompany] = React.useState(false);
  const [companyMsg, setCompanyMsg] = React.useState<string | null>(null);

  const [activeType, setActiveType] = React.useState(CONFIG_TYPES[0].code);
  const [addOpen, setAddOpen] = React.useState(false);
  const [seeding, setSeeding] = React.useState(false);
  const [seedMsg, setSeedMsg] = React.useState<string | null>(null);

  async function handleSeedDemo() {
    setSeeding(true);
    setSeedMsg(null);
    const res = await seedDemoDataAction();
    setSeeding(false);
    setSeedMsg(res.ok ? res.data.summary : `Error: ${res.error}`);
    if (res.ok) router.refresh();
  }

  async function handleSaveCompany(e: React.FormEvent) {
    e.preventDefault();
    setSavingCompany(true);
    setCompanyMsg(null);
    const res = await updateCompanyProfileAction({
      name,
      industry,
      currency,
      timezone,
      contactEmail,
      contactPhone,
      workingHours,
    });
    setSavingCompany(false);
    setCompanyMsg(
      res.ok ? "Company profile saved." : `Error: ${res.error}`
    );
    if (res.ok) router.refresh();
  }

  const visibleConfigs = configs.filter((c) => c.config_type === activeType);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Company Profile & Defaults</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveCompany} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-text-primary">
                  Company Name
                </label>
                <Input
                  value={name}
                  disabled={!canEdit}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-text-primary">
                  Industry
                </label>
                <Input
                  value={industry}
                  disabled={!canEdit}
                  onChange={(e) => setIndustry(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-text-primary">
                  Default Currency
                </label>
                <Select
                  value={currency}
                  disabled={!canEdit}
                  onChange={(e) => setCurrency(e.target.value)}
                >
                  <option value="INR">INR (Indian Rupee)</option>
                  <option value="USD">USD (US Dollar)</option>
                  <option value="EUR">EUR (Euro)</option>
                  <option value="AED">AED (UAE Dirham)</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-text-primary">
                  Timezone
                </label>
                <Input
                  value={timezone}
                  disabled={!canEdit}
                  onChange={(e) => setTimezone(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-text-primary">
                  Contact Email
                </label>
                <Input
                  type="email"
                  value={contactEmail}
                  disabled={!canEdit}
                  onChange={(e) => setContactEmail(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-text-primary">
                  Contact Phone
                </label>
                <Input
                  value={contactPhone}
                  disabled={!canEdit}
                  onChange={(e) => setContactPhone(e.target.value)}
                />
              </div>
            </div>

            {companyMsg ? (
              <p className="text-xs text-text-secondary">{companyMsg}</p>
            ) : null}

            <div className="rounded-lg border border-border-default bg-canvas p-3">
              <p className="mb-2 text-xs font-semibold text-text-primary">
                Standard Working Hours
              </p>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {DAY_ORDER.map((day) => {
                  const cfg = workingHours[day] ?? {
                    enabled: day !== "sun",
                    start: "09:30",
                    end: "18:30",
                  };
                  return (
                    <div
                      key={day}
                      className="flex flex-col gap-1.5 rounded-md border border-border-default bg-surface p-2 text-xs"
                    >
                      <label className="flex items-center justify-between font-medium text-text-primary">
                        <span>{DAY_LABELS[day] ?? day}</span>
                        <input
                          type="checkbox"
                          disabled={!canEdit}
                          checked={cfg.enabled}
                          onChange={(e) =>
                            setWorkingHours((prev) => ({
                              ...prev,
                              [day]: {
                                ...cfg,
                                enabled: e.target.checked,
                              },
                            }))
                          }
                        />
                      </label>
                      {cfg.enabled ? (
                        <div className="flex items-center gap-1">
                          <Input
                            type="time"
                            disabled={!canEdit}
                            value={cfg.start ?? "09:30"}
                            onChange={(e) =>
                              setWorkingHours((prev) => ({
                                ...prev,
                                [day]: { ...cfg, start: e.target.value },
                              }))
                            }
                            className="h-7 px-1.5 text-[11px]"
                          />
                          <span className="text-text-muted">–</span>
                          <Input
                            type="time"
                            disabled={!canEdit}
                            value={cfg.end ?? "18:30"}
                            onChange={(e) =>
                              setWorkingHours((prev) => ({
                                ...prev,
                                [day]: { ...cfg, end: e.target.value },
                              }))
                            }
                            className="h-7 px-1.5 text-[11px]"
                          />
                        </div>
                      ) : (
                        <span className="text-[11px] text-text-muted">
                          Weekly Off
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {canEdit ? (
              <div className="flex justify-end">
                <Button type="submit" disabled={savingCompany}>
                  <Save className="h-3.5 w-3.5" />
                  {savingCompany ? "Saving..." : "Save Company Settings"}
                </Button>
              </div>
            ) : null}
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Production Readiness &amp; Optional Integrations</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 text-xs sm:grid-cols-3">
          <div className="rounded-lg border border-border-default bg-canvas p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-text-primary">
                Staff Email Invites
              </span>
              <Badge tone={envStatus.adminKeyConfigured ? "emerald" : "amber"}>
                {envStatus.adminKeyConfigured ? "Configured" : "Optional Key Missing"}
              </Badge>
            </div>
            <p className="mt-1 text-[11px] text-text-secondary">
              {envStatus.adminKeyConfigured
                ? "SUPABASE_SECRET_KEY is active — new employees receive automatic onboarding emails."
                : "Add SUPABASE_SECRET_KEY in .env.local (or Vercel env) to send automatic invite emails."}
            </p>
          </div>
          <div className="rounded-lg border border-border-default bg-canvas p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-text-primary">
                AI Copilot &amp; Card OCR
              </span>
              <Badge tone={envStatus.geminiConfigured ? "emerald" : "blue"}>
                {envStatus.geminiConfigured ? "Gemini Active" : "Deterministic Fallback"}
              </Badge>
            </div>
            <p className="mt-1 text-[11px] text-text-secondary">
              {envStatus.geminiConfigured
                ? "GEMINI_API_KEY is active for semantic troubleshooting and business card OCR."
                : "Local KB keyword search & deterministic card parsing work out of the box; add GEMINI_API_KEY for LLM replies."}
            </p>
          </div>
          <div className="rounded-lg border border-border-default bg-canvas p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-text-primary">
                Nightly Automation Cron
              </span>
              <Badge tone={envStatus.cronSecretConfigured ? "emerald" : "amber"}>
                {envStatus.cronSecretConfigured ? "Configured" : "Manual Run Only"}
              </Badge>
            </div>
            <p className="mt-1 text-[11px] text-text-secondary">
              {envStatus.cronSecretConfigured
                ? "CRON_SECRET is configured for /api/cron/automation scheduled runs."
                : "Add CRON_SECRET + SUPABASE_SECRET_KEY when deploying to Vercel for nightly automation sweeps."}
            </p>
          </div>
        </CardContent>
      </Card>

      {canEdit ? (
        <Card>
          <CardHeader>
            <CardTitle>Sample Printing Company Onboarding Data</CardTitle>
            <Button
              size="sm"
              variant="secondary"
              disabled={seeding}
              onClick={handleSeedDemo}
            >
              {seeding ? "Seeding Workspace..." : "Seed Sample Team & Demo Data"}
            </Button>
          </CardHeader>
          <CardContent className="space-y-2 text-xs text-text-secondary">
            <p>
              Idempotently populates 9 team member profiles (Ops, Sales, Head Engineer, Field Engineers), DTF/UV/Sublimation products with spare parts stock, customers, machines, AMC contract, tickets, calendar event, and KB error-code SOPs. Safe to click even if partial data exists.
            </p>
            {seedMsg ? (
              <p className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/50 dark:text-blue-200">
                {seedMsg}
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Configurable Lists & Workflows</CardTitle>
          {canEdit ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setAddOpen(true)}
            >
              <Plus className="h-3.5 w-3.5" />
              Add Option
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {CONFIG_TYPES.map((ct) => (
              <button
                key={ct.code}
                type="button"
                onClick={() => setActiveType(ct.code)}
                className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  activeType === ct.code
                    ? "border-brand-accent bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                    : "border-border-default bg-surface text-text-secondary hover:bg-subtle"
                }`}
              >
                {ct.label}
              </button>
            ))}
          </div>

          <div className="divide-y divide-border-default rounded-lg border border-border-default">
            {visibleConfigs.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-4 px-4 py-2.5 text-sm"
              >
                <div className="flex items-center gap-3">
                  <span className="font-mono text-xs text-text-muted">
                    #{item.sort_order}
                  </span>
                  <span className="font-medium text-text-primary">
                    {item.label}
                  </span>
                  <span className="font-mono text-xs text-text-muted">
                    {item.code}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {item.is_default ? <Badge tone="blue">Default</Badge> : null}
                  <Badge tone={item.is_active ? "emerald" : "slate"}>
                    {item.is_active ? "Active" : "Disabled"}
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <AddConfigOptionDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        configType={activeType}
        nextOrder={visibleConfigs.length + 1}
        onSaved={() => {
          setAddOpen(false);
          router.refresh();
        }}
      />
    </div>
  );
}

function AddConfigOptionDialog({
  open,
  onClose,
  configType,
  nextOrder,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  configType: string;
  nextOrder: number;
  onSaved: () => void;
}) {
  const [label, setLabel] = React.useState("");
  const [code, setCode] = React.useState("");
  const [color, setColor] = React.useState("blue");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    const res = await upsertSystemConfigAction({
      configType,
      label,
      code,
      color,
      sortOrder: nextOrder,
      isDefault: false,
      isActive: true,
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setLabel("");
    setCode("");
    onSaved();
  }

  return (
    <Dialog open={open} onClose={onClose} title="Add Configuration Option">
      <form onSubmit={handleSubmit} className="space-y-4">
        {error ? (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        ) : null}
        <div>
          <label className="mb-1 block text-xs font-medium text-text-primary">
            Display Label *
          </label>
          <Input
            required
            value={label}
            onChange={(e) => {
              setLabel(e.target.value);
              if (!code) {
                setCode(
                  e.target.value
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, "_")
                    .replace(/^_|_$/g, "")
                );
              }
            }}
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-text-primary">
            System Code *
          </label>
          <Input
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="font-mono"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-text-primary">
            Badge Tone
          </label>
          <Select value={color} onChange={(e) => setColor(e.target.value)}>
            <option value="slate">Slate</option>
            <option value="blue">Blue</option>
            <option value="indigo">Indigo</option>
            <option value="emerald">Emerald</option>
            <option value="amber">Amber</option>
            <option value="rose">Rose</option>
          </Select>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? "Saving..." : "Add Option"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

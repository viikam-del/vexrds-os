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

export function CompanyConfigClient({
  company,
  configs,
  canEdit,
}: {
  company: CompanyRow;
  configs: SystemConfigRow[];
  canEdit: boolean;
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
      workingHours: company.working_hours,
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
              <p className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-blue-900">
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
                    ? "border-brand-accent bg-blue-50 text-blue-700"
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

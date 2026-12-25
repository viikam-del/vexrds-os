"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRightCircle,
  MessageSquarePlus,
  Plus,
  Search,
  UserPlus,
} from "lucide-react";
import type { AttachmentRow, SystemConfigRow } from "@/core/db/types";
import type { EmployeeDirectoryItem } from "@/modules/admin/service";
import type { InteractionView, LeadView } from "@/modules/crm/service";
import type { DuplicateMatch } from "@/modules/customers/duplicate-check";
import { checkDuplicatesAction } from "@/modules/customers/actions";
import type { CustomerListItem } from "@/modules/customers/service";
import {
  convertLeadAction,
  createFollowUpAction,
  createLeadAction,
  logInteractionAction,
  updateLeadAction,
} from "@/modules/crm/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { AttachmentsPanel } from "@/components/shared/attachments-panel";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  DEAL_NEXT_ACTION_CHIPS,
  PRINT_INTEREST_CHIPS,
} from "@/lib/form-presets";
import { formatDate, formatDateTime, formatNumber } from "@/lib/utils";

interface Props {
  currentEmployeeId: string;
  currency: string;
  leads: LeadView[];
  sources: SystemConfigRow[];
  customerCategories: SystemConfigRow[];
  stages: SystemConfigRow[];
  employees: EmployeeDirectoryItem[];
  customers: CustomerListItem[];
  canCreate: boolean;
  canEdit: boolean;
  openNewOnLoad?: boolean;
  initialLeadId?: string;
}

export function LeadsClient({
  currentEmployeeId,
  currency,
  leads,
  sources,
  customerCategories,
  stages,
  employees,
  customers,
  canCreate,
  canEdit,
  openNewOnLoad = false,
  initialLeadId = "",
}: Props) {
  const router = useRouter();
  const [search, setSearch] = React.useState("");
  const [sourceFilter, setSourceFilter] = React.useState("all");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [createOpen, setCreateOpen] = React.useState(openNewOnLoad);
  const [selectedLead, setSelectedLead] = React.useState<LeadView | null>(
    () => leads.find((l) => l.id === initialLeadId) ?? null
  );
  const [convertTarget, setConvertTarget] = React.useState<LeadView | null>(
    null
  );

  const sourceLabels = new Map(sources.map((s) => [s.code, s.label]));

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((l) => {
      if (sourceFilter !== "all" && l.source_code !== sourceFilter) return false;
      if (statusFilter !== "all" && l.status_code !== statusFilter) return false;
      if (!q) return true;
      return (
        l.lead_name.toLowerCase().includes(q) ||
        l.lead_code.toLowerCase().includes(q) ||
        (l.business_name ?? "").toLowerCase().includes(q) ||
        (l.phone ?? "").toLowerCase().includes(q) ||
        (l.product_interest ?? "").toLowerCase().includes(q)
      );
    });
  }, [leads, search, sourceFilter, statusFilter]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-text-muted" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search lead, phone, product..."
              className="pl-8"
            />
          </div>
          <Select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="w-full sm:w-40"
          >
            <option value="all">All Sources</option>
            {sources.map((s) => (
              <option key={s.id} value={s.code}>
                {s.label}
              </option>
            ))}
          </Select>
          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full sm:w-36"
          >
            <option value="all">All Statuses</option>
            <option value="new">New</option>
            <option value="contacted">Contacted</option>
            <option value="qualified">Qualified</option>
            <option value="converted">Converted</option>
          </Select>
        </div>

        {canCreate ? (
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            Quick Add Lead
          </Button>
        ) : null}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={UserPlus}
          title="No leads found"
          description="Capture enquiries from calls, visits, referrals, or website leads with minimal friction."
          action={
            canCreate ? (
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                <Plus className="h-3.5 w-3.5" />
                Add Lead
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          {/* Mobile Cards */}
          <div className="space-y-3 md:hidden">
            {filtered.map((lead) => (
              <div
                key={lead.id}
                onClick={() => setSelectedLead(lead)}
                className="rounded-lg border border-border-default bg-surface p-4 text-xs shadow-2xs active:bg-canvas cursor-pointer"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-text-primary">
                      {lead.lead_name}
                    </p>
                    <p className="font-mono text-text-muted">
                      {lead.lead_code}
                      {lead.business_name ? ` · ${lead.business_name}` : ""}
                    </p>
                  </div>
                  <StatusBadge status={lead.status_code} />
                </div>
                {lead.product_interest ? (
                  <p className="mt-2 text-text-secondary">
                    Interest: {lead.product_interest}
                  </p>
                ) : null}
                <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-border-default pt-2.5">
                  <span className="text-text-muted">
                    {lead.assignee?.full_name ?? "Unassigned"} ·{" "}
                    {lead.phone || lead.email || "No contact"}
                  </span>
                  <span className="font-mono font-semibold text-text-primary">
                    {lead.estimated_value
                      ? `${currency} ${formatNumber(lead.estimated_value)}`
                      : "—"}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden overflow-hidden rounded-lg border border-border-default bg-surface md:block">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
              <thead className="border-b border-border-default bg-subtle/70 text-xs font-medium text-text-secondary">
                <tr>
                  <th className="px-4 py-3">Lead</th>
                  <th className="px-4 py-3">Product Interest</th>
                  <th className="px-4 py-3">Source & Contact</th>
                  <th className="px-4 py-3">Owner</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Est. Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-default">
                {filtered.map((lead) => (
                  <tr key={lead.id} className="hover:bg-canvas/70">
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => setSelectedLead(lead)}
                        className="text-left font-medium text-text-primary hover:text-brand-accent cursor-pointer"
                      >
                        {lead.lead_name}
                      </button>
                      <p className="text-xs text-text-muted">
                        <span className="font-mono">{lead.lead_code}</span>
                        {lead.business_name ? ` · ${lead.business_name}` : ""}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-text-secondary">
                      {lead.product_interest || "—"}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="text-text-primary">
                        {sourceLabels.get(lead.source_code) ?? lead.source_code}
                      </p>
                      <p className="text-text-muted">
                        {lead.phone || lead.email || "—"}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-text-secondary">
                      {lead.assignee?.full_name}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={lead.status_code} />
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-text-primary">
                      {lead.estimated_value
                        ? `${currency} ${formatNumber(lead.estimated_value)}`
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </div>
        </div>
      )}

      <QuickCreateLeadDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        currentEmployeeId={currentEmployeeId}
        sources={sources}
        employees={employees}
        onSaved={() => {
          setCreateOpen(false);
          router.refresh();
        }}
      />

      {selectedLead ? (
        <LeadDetailDialog
          lead={selectedLead}
          sources={sources}
          employees={employees}
          canEdit={canEdit || selectedLead.assigned_to === currentEmployeeId}
          onClose={() => setSelectedLead(null)}
          onConvert={() => {
            setConvertTarget(selectedLead);
            setSelectedLead(null);
          }}
          onSaved={() => {
            setSelectedLead(null);
            router.refresh();
          }}
        />
      ) : null}

      {convertTarget ? (
        <ConvertLeadDialog
          lead={convertTarget}
          customerCategories={customerCategories}
          stages={stages}
          employees={employees}
          customers={customers}
          onClose={() => setConvertTarget(null)}
          onConverted={(oppId) => {
            setConvertTarget(null);
            router.push(`/crm/pipeline?opp=${oppId}`);
            router.refresh();
          }}
        />
      ) : null}
    </div>
  );
}

function QuickCreateLeadDialog({
  open,
  onClose,
  currentEmployeeId,
  sources,
  employees,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  currentEmployeeId: string;
  sources: SystemConfigRow[];
  employees: EmployeeDirectoryItem[];
  onSaved: () => void;
}) {
  const defaultSource =
    sources.find((s) => s.is_default)?.code ?? sources[0]?.code ?? "manual";

  const [leadName, setLeadName] = React.useState("");
  const [businessName, setBusinessName] = React.useState("");
  const [contactPerson, setContactPerson] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [productInterest, setProductInterest] = React.useState("");
  const [estimatedValue, setEstimatedValue] = React.useState("");
  const [sourceCode, setSourceCode] = React.useState(defaultSource);
  const [priority, setPriority] = React.useState<
    "low" | "medium" | "high" | "urgent"
  >("medium");
  const [assignedTo, setAssignedTo] = React.useState(currentEmployeeId);
  const [city, setCity] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [locationLabel, setLocationLabel] = React.useState("");
  const [businessCategory, setBusinessCategory] = React.useState("");
  const [nextFollowupLocal, setNextFollowupLocal] = React.useState("");
  const [showMore, setShowMore] = React.useState(false);
  const [requirements, setRequirements] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const res = await createLeadAction({
      leadName,
      businessName,
      contactPerson,
      phone,
      email,
      locationLabel,
      businessCategory,
      productInterest,
      estimatedValue: estimatedValue ? Number(estimatedValue) : null,
      sourceCode,
      priority,
      assignedTo,
      city,
      requirements,
      nextFollowupAt: nextFollowupLocal
        ? new Date(nextFollowupLocal).toISOString()
        : null,
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setLeadName("");
    setBusinessName("");
    setContactPerson("");
    setPhone("");
    setEmail("");
    setLocationLabel("");
    setBusinessCategory("");
    setNextFollowupLocal("");
    setProductInterest("");
    setEstimatedValue("");
    setRequirements("");
    onSaved();
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New Machinery / Consumable Lead"
      description="Capture the print shop enquiry fast — add commercial requirements now or enrich later."
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <FormAlert message={error} />

        <FormSection title="1. Enquiry & Ownership">
          <FormField label="Lead Title" required>
            <Input
              required
              value={leadName}
              onChange={(e) => setLeadName(e.target.value)}
              placeholder="e.g., Surat Apparel House — 60cm DTF Enquiry"
            />
          </FormField>

          <div className="grid gap-3 sm:grid-cols-3">
            <FormField label="Lead Source" required>
              <Select
                value={sourceCode}
                onChange={(e) => setSourceCode(e.target.value)}
              >
                {sources.map((s) => (
                  <option key={s.id} value={s.code}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Assigned Owner" required>
              <Select
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
              >
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.full_name}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Priority">
              <Select
                value={priority}
                onChange={(e) =>
                  setPriority(e.target.value as "low" | "medium" | "high" | "urgent")
                }
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </Select>
            </FormField>
          </div>
        </FormSection>

        <FormSection title="2. Print Shop Contact & Interest">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Business / Print Shop Name">
              <Input
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="e.g., ColorCraft Garments"
              />
            </FormField>
            <FormField label="Contact Person">
              <Input
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
                placeholder="Owner / Production manager"
              />
            </FormField>
            <FormField label="Phone">
              <Input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98..."
              />
            </FormField>
            <FormField label="City">
              <Input
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="e.g., Surat / Tiruppur"
              />
            </FormField>
          </div>

          <FormChipGroup
            label="Quick Machine / Product Pick"
            items={PRINT_INTEREST_CHIPS}
            selectedValue={productInterest}
            onSelect={setProductInterest}
          />

          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Product / Machine Interest">
              <Input
                value={productInterest}
                onChange={(e) => setProductInterest(e.target.value)}
                placeholder="DTF / UV Hybrid / Sublimation"
              />
            </FormField>
            <FormField label="Estimated Opportunity Value">
              <Input
                type="number"
                min="0"
                value={estimatedValue}
                onChange={(e) => setEstimatedValue(e.target.value)}
                placeholder="e.g., 650000"
              />
            </FormField>
          </div>
        </FormSection>

        <FormSection
          title="3. Requirements & Additional Details"
          rightSlot={
            <button
              type="button"
              onClick={() => setShowMore((s) => !s)}
              className="text-xs font-medium text-brand-accent hover:underline cursor-pointer"
            >
              {showMore ? "Hide optional fields" : "+ Email, Area & Follow-up"}
            </button>
          }
        >
          {showMore ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Email">
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="buyer@printshop.com"
                />
              </FormField>
              <FormField label="Business Segment">
                <Input
                  value={businessCategory}
                  onChange={(e) => setBusinessCategory(e.target.value)}
                  placeholder="e.g., Apparel, Signage, Packaging"
                />
              </FormField>
              <FormField label="Industrial Estate / Area">
                <Input
                  value={locationLabel}
                  onChange={(e) => setLocationLabel(e.target.value)}
                  placeholder="e.g., Pandesara GIDC"
                />
              </FormField>
              <FormField label="Next Follow-up">
                <Input
                  type="datetime-local"
                  value={nextFollowupLocal}
                  onChange={(e) => setNextFollowupLocal(e.target.value)}
                />
              </FormField>
            </div>
          ) : null}

          <FormField label="Production Volume / Requirements">
            <Textarea
              rows={2}
              value={requirements}
              onChange={(e) => setRequirements(e.target.value)}
              placeholder="Daily print volume, substrate types, ink speed, or power constraints..."
            />
          </FormField>
        </FormSection>

        <FormFooter
          onCancel={onClose}
          saving={saving}
          savingLabel="Saving..."
          submitLabel="Save Lead"
        />
      </form>
    </Dialog>
  );
}

function LeadDetailDialog({
  lead,
  sources,
  employees,
  canEdit,
  onClose,
  onConvert,
  onSaved,
}: {
  lead: LeadView;
  sources: SystemConfigRow[];
  employees: EmployeeDirectoryItem[];
  canEdit: boolean;
  onClose: () => void;
  onConvert: () => void;
  onSaved: () => void;
}) {
  const [statusCode, setStatusCode] = React.useState(lead.status_code);
  const [assignedTo, setAssignedTo] = React.useState(lead.assigned_to);
  const [productInterest, setProductInterest] = React.useState(
    lead.product_interest ?? ""
  );
  const [estimatedValue, setEstimatedValue] = React.useState(
    lead.estimated_value ? String(lead.estimated_value) : ""
  );
  const [requirements, setRequirements] = React.useState(
    lead.requirements ?? ""
  );
  const [saving, setSaving] = React.useState(false);

  const [interactions, setInteractions] = React.useState<InteractionView[]>([]);
  const [attachments, setAttachments] = React.useState<
    Array<AttachmentRow & { signedUrl: string | null }>
  >([]);
  const [intType, setIntType] = React.useState<
    "call" | "meeting" | "visit" | "demo" | "discussion" | "note"
  >("call");
  const [intSummary, setIntSummary] = React.useState("");
  const [followTitle, setFollowTitle] = React.useState("");
  const [followDue, setFollowDue] = React.useState("");

  React.useEffect(() => {
    let active = true;
    fetch(`/api/crm/records?entityType=lead&entityId=${lead.id}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setInteractions(data.interactions ?? []);
        setAttachments(data.attachments ?? []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [lead.id]);

  async function handleSave() {
    setSaving(true);
    const res = await updateLeadAction({
      leadId: lead.id,
      leadName: lead.lead_name,
      businessName: lead.business_name ?? "",
      contactPerson: lead.contact_person ?? "",
      phone: lead.phone ?? "",
      email: lead.email ?? "",
      address: lead.address ?? "",
      city: lead.city ?? "",
      locationLabel: lead.location_label ?? "",
      businessCategory: lead.business_category ?? "",
      productInterest,
      requirements,
      estimatedValue: estimatedValue ? Number(estimatedValue) : null,
      sourceCode: lead.source_code,
      priority: lead.priority,
      assignedTo,
      statusCode,
      supportingEmployeeIds: lead.supporters
        .map((s) => s.employee?.id)
        .filter(Boolean) as string[],
      nextFollowupAt: lead.next_followup_at,
      notes: lead.notes ?? "",
    });
    setSaving(false);
    if (res.ok) onSaved();
  }

  async function handleLogInteraction(e: React.FormEvent) {
    e.preventDefault();
    if (!intSummary.trim()) return;
    const res = await logInteractionAction({
      leadId: lead.id,
      customerId: lead.converted_customer_id,
      interactionType: intType,
      summary: intSummary,
    });
    if (res.ok) {
      setIntSummary("");
      const fresh = await fetch(
        `/api/crm/records?entityType=lead&entityId=${lead.id}`
      );
      if (fresh.ok) {
        const d = await fresh.json();
        setInteractions(d.interactions ?? []);
      }
    }
  }

  async function handleAddFollowUp(e: React.FormEvent) {
    e.preventDefault();
    if (!followTitle.trim() || !followDue) return;
    const res = await createFollowUpAction({
      title: followTitle,
      leadId: lead.id,
      customerId: lead.converted_customer_id,
      assignedTo,
      dueAt: new Date(followDue).toISOString(),
      priority: lead.priority,
    });
    if (res.ok) {
      setFollowTitle("");
      setFollowDue("");
      onSaved();
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={lead.lead_name}
      description={`${lead.lead_code} · Source: ${
        sources.find((s) => s.code === lead.source_code)?.label ?? lead.source_code
      } · Created ${formatDate(lead.created_at)}`}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <StatusBadge status={lead.status_code} />
            {lead.converted_customer ? (
              <Link
                href={`/customers/${lead.converted_customer.id}`}
                className="text-xs font-medium text-brand-accent hover:underline"
              >
                Customer: {lead.converted_customer.business_name}
              </Link>
            ) : null}
          </div>

          {canEdit && lead.status_code !== "converted" ? (
            <Button size="sm" variant="accent" onClick={onConvert}>
              <ArrowRightCircle className="h-3.5 w-3.5" />
              Move to Pipeline
            </Button>
          ) : null}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium">Status</label>
            <Select
              value={statusCode}
              disabled={!canEdit}
              onChange={(e) =>
                setStatusCode(e.target.value as LeadView["status_code"])
              }
            >
              <option value="new">New</option>
              <option value="contacted">Contacted</option>
              <option value="qualified">Qualified</option>
              <option value="converted">Converted</option>
              <option value="archived">Archived</option>
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Owner</label>
            <Select
              value={assignedTo}
              disabled={!canEdit}
              onChange={(e) => setAssignedTo(e.target.value)}
            >
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.full_name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">
              Product Interest
            </label>
            <Input
              disabled={!canEdit}
              value={productInterest}
              onChange={(e) => setProductInterest(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Est. Value</label>
            <Input
              type="number"
              disabled={!canEdit}
              value={estimatedValue}
              onChange={(e) => setEstimatedValue(e.target.value)}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium">
              Requirements
            </label>
            <Textarea
              rows={2}
              disabled={!canEdit}
              value={requirements}
              onChange={(e) => setRequirements(e.target.value)}
            />
          </div>
        </div>

        {canEdit ? (
          <div className="flex justify-end">
            <Button size="sm" onClick={handleSave} disabled={saving}>
              {saving ? "Saving..." : "Save Changes"}
            </Button>
          </div>
        ) : null}

        <div className="border-t border-border-default pt-4">
          <h3 className="mb-2 text-xs font-semibold text-text-primary">
            Log Interaction
          </h3>
          <form onSubmit={handleLogInteraction} className="mb-3 flex flex-wrap gap-2">
            <Select
              value={intType}
              onChange={(e) => setIntType(e.target.value as typeof intType)}
              className="w-32"
            >
              <option value="call">Call</option>
              <option value="meeting">Meeting</option>
              <option value="visit">Visit</option>
              <option value="demo">Demo</option>
              <option value="discussion">Discussion</option>
              <option value="note">Note</option>
            </Select>
            <Input
              className="flex-1"
              value={intSummary}
              onChange={(e) => setIntSummary(e.target.value)}
              placeholder="Summary of call, visit, or requirement..."
            />
            <Button type="submit" size="sm" variant="secondary">
              <MessageSquarePlus className="h-3.5 w-3.5" />
              Log
            </Button>
          </form>
          <div className="space-y-1.5">
            {interactions.map((item) => (
              <div
                key={item.id}
                className="rounded border border-border-default px-3 py-2 text-xs"
              >
                <div className="flex justify-between">
                  <Badge tone="slate" className="capitalize">
                    {item.interaction_type}
                  </Badge>
                  <span className="text-text-muted">
                    {formatDateTime(item.occurred_at)}
                  </span>
                </div>
                <p className="mt-1 font-medium text-text-primary">
                  {item.summary}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="border-t border-border-default pt-4">
          <h3 className="mb-2 text-xs font-semibold text-text-primary">
            Schedule Follow-up
          </h3>
          <form onSubmit={handleAddFollowUp} className="flex flex-wrap gap-2">
            <Input
              className="flex-1"
              value={followTitle}
              onChange={(e) => setFollowTitle(e.target.value)}
              placeholder="Follow-up action..."
            />
            <Input
              type="datetime-local"
              className="w-full sm:w-48"
              value={followDue}
              onChange={(e) => setFollowDue(e.target.value)}
            />
            <Button type="submit" size="sm" variant="secondary">
              Add Follow-up
            </Button>
          </form>
        </div>

        <div className="border-t border-border-default pt-4">
          <AttachmentsPanel
            entityType="lead"
            entityId={lead.id}
            attachments={attachments}
            canUpload={canEdit}
          />
        </div>
      </div>
    </Dialog>
  );
}

function ConvertLeadDialog({
  lead,
  customerCategories,
  stages,
  employees,
  customers,
  onClose,
  onConverted,
}: {
  lead: LeadView;
  customerCategories: SystemConfigRow[];
  stages: SystemConfigRow[];
  employees: EmployeeDirectoryItem[];
  customers: CustomerListItem[];
  onClose: () => void;
  onConverted: (opportunityId: string) => void;
}) {
  const [accountMode, setAccountMode] = React.useState<
    "lead_only" | "existing_customer" | "create_now"
  >(lead.converted_customer_id ? "existing_customer" : "lead_only");
  const [existingCustomerId, setExistingCustomerId] = React.useState(
    lead.converted_customer_id ?? ""
  );
  const [customerBusinessName, setCustomerBusinessName] = React.useState(
    lead.business_name || lead.lead_name
  );
  const [customerCategory, setCustomerCategory] = React.useState(
    customerCategories[0]?.code ?? "commercial_print"
  );
  const [opportunityTitle, setOpportunityTitle] = React.useState(
    lead.product_interest
      ? `${lead.business_name || lead.lead_name} — ${lead.product_interest}`
      : lead.lead_name
  );
  const [stageCode, setStageCode] = React.useState(
    stages.find((s) => s.code === "interested")?.code ?? "interested"
  );
  const [estimatedValue, setEstimatedValue] = React.useState(
    String(lead.estimated_value ?? 0)
  );
  const [ownerId, setOwnerId] = React.useState(lead.assigned_to);
  const [nextAction, setNextAction] = React.useState(
    "Schedule discovery call / machine requirement confirmation"
  );
  const [duplicates, setDuplicates] = React.useState<DuplicateMatch[]>([]);
  const [confirmNotDuplicate, setConfirmNotDuplicate] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (accountMode !== "create_now") {
      return;
    }
    const timer = setTimeout(async () => {
      const res = await checkDuplicatesAction({
        businessName: customerBusinessName,
        primaryPhone: lead.phone ?? "",
        primaryEmail: lead.email ?? "",
      });
      if (res.ok) setDuplicates(res.data);
    }, 250);
    return () => clearTimeout(timer);
  }, [accountMode, customerBusinessName, lead.phone, lead.email]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const res = await convertLeadAction({
      leadId: lead.id,
      existingCustomerId:
        accountMode === "existing_customer" && existingCustomerId
          ? existingCustomerId
          : null,
      createCustomerNow: accountMode === "create_now",
      customerBusinessName:
        accountMode === "create_now" ? customerBusinessName : "",
      customerCategory,
      opportunityTitle,
      stageCode,
      estimatedValue: Number(estimatedValue || 0),
      ownerId,
      nextAction,
      confirmNotDuplicate,
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onConverted(res.data.opportunityId);
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="Move Lead to Sales Pipeline"
      description="Track this enquiry in the Kanban pipeline as a Lead — a Customer record is created automatically only when the deal is Won."
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <FormAlert message={error} />

        <FormSection title="1. Pipeline Opportunity">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Opportunity Title" required className="sm:col-span-2">
              <Input
                required
                value={opportunityTitle}
                onChange={(e) => setOpportunityTitle(e.target.value)}
              />
            </FormField>
            <FormField label="Pipeline Stage">
              <Select
                value={stageCode}
                onChange={(e) => setStageCode(e.target.value)}
              >
                {stages
                  .filter((s) => s.code !== "lost")
                  .map((s) => (
                    <option key={s.id} value={s.code}>
                      {s.label}
                    </option>
                  ))}
              </Select>
            </FormField>
            <FormField label="Estimated Value">
              <Input
                type="number"
                min="0"
                value={estimatedValue}
                onChange={(e) => setEstimatedValue(e.target.value)}
              />
            </FormField>
            <FormField label="Accountable Owner" required className="sm:col-span-2">
              <Select
                value={ownerId}
                onChange={(e) => setOwnerId(e.target.value)}
              >
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.full_name}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>

          <FormChipGroup
            label="Quick Next Action"
            items={DEAL_NEXT_ACTION_CHIPS}
            selectedValue={nextAction}
            onSelect={setNextAction}
          />
          <FormField label="Required Next Action" required>
            <Input
              required
              value={nextAction}
              onChange={(e) => setNextAction(e.target.value)}
            />
          </FormField>
        </FormSection>

        <FormSection
          title="2. Account Status"
          description="Leads stay out of your Customer Directory until Won, unless you link a repeat customer."
        >
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["lead_only", "Keep as Lead (Auto-convert on Won)"],
                ["existing_customer", "Link Existing Customer"],
                ["create_now", "Create Customer Now"],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setAccountMode(mode)}
                className={`min-h-9 rounded-full border px-3 py-1 text-xs font-medium cursor-pointer sm:min-h-8 ${
                  accountMode === mode
                    ? "border-brand-accent bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-200"
                    : "border-border-default bg-surface text-text-secondary hover:bg-subtle"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {accountMode === "existing_customer" ? (
            <FormField label="Select Existing Customer" required>
              <Select
                required
                value={existingCustomerId}
                onChange={(e) => setExistingCustomerId(e.target.value)}
              >
                <option value="">Choose repeat customer...</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.business_name} ({c.customer_code})
                  </option>
                ))}
              </Select>
            </FormField>
          ) : null}

          {accountMode === "create_now" ? (
            <>
              {duplicates.length > 0 ? (
                <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200">
                  <p className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="h-4 w-4 text-amber-700 dark:text-amber-400" />
                    Possible existing customer match: {duplicates[0].businessName}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setExistingCustomerId(duplicates[0].customerId);
                        setAccountMode("existing_customer");
                      }}
                    >
                      Link to {duplicates[0].businessName}
                    </Button>
                  </div>
                  <label className="mt-2 flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={confirmNotDuplicate}
                      onChange={(e) => setConfirmNotDuplicate(e.target.checked)}
                    />
                    Create as separate customer anyway
                  </label>
                </div>
              ) : null}

              <div className="grid gap-3 sm:grid-cols-2">
                <FormField label="New Customer Business Name" required>
                  <Input
                    required
                    value={customerBusinessName}
                    onChange={(e) => setCustomerBusinessName(e.target.value)}
                  />
                </FormField>
                <FormField label="Customer Category">
                  <Select
                    value={customerCategory}
                    onChange={(e) => setCustomerCategory(e.target.value)}
                  >
                    {customerCategories.map((c) => (
                      <option key={c.id} value={c.code}>
                        {c.label}
                      </option>
                    ))}
                  </Select>
                </FormField>
              </div>
            </>
          ) : null}
        </FormSection>

        <FormFooter
          onCancel={onClose}
          saving={saving}
          savingLabel="Moving..."
          submitLabel="Move to Pipeline"
          disabled={
            accountMode === "create_now" &&
            duplicates.length > 0 &&
            !confirmNotDuplicate
          }
        />
      </form>
    </Dialog>
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CalendarPlus,
  Copy,
  FileDown,
  MessageCircle,
  Plus,
  Search,
  Share2,
  Ticket,
} from "lucide-react";
import type { AttachmentRow, SystemConfigRow } from "@/core/db/types";
import type { CommentWithAuthor } from "@/core/comments/comments-service";
import type { EmployeeDirectoryItem } from "@/modules/admin/service";
import type { CustomerListItem } from "@/modules/customers/service";
import type { RankedEngineerSuggestion } from "@/modules/service/dispatch";
import type {
  ServiceTicketView,
  ServiceVisitView,
} from "@/modules/service/service";
import { assessMachineWarranty } from "@/modules/service/warranty";
import {
  addTicketCommentAction,
  createCustomerShareLinkAction,
  createServiceTicketAction,
  dispatchServiceVisitAction,
  getDispatchSuggestionsAction,
  rescheduleServiceVisitAction,
} from "@/modules/service/actions";
import { AttachmentsPanel } from "@/components/shared/attachments-panel";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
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
import {
  addMinutesToTimeString,
  EVENT_DURATION_CHIPS,
  TICKET_SYMPTOM_CHIPS,
} from "@/lib/form-presets";
import { formatDateTime } from "@/lib/utils";
import { useSyncedState } from "@/lib/use-synced-state";

interface MachineOption {
  id: string;
  customer_id: string;
  location_id: string | null;
  machine_code: string;
  model_name: string;
  serial_number: string | null;
  warranty_end_date: string | null;
}

interface LocationOption {
  id: string;
  customer_id: string;
  location_name: string;
  city: string;
  is_primary: boolean;
}

interface ContactOption {
  id: string;
  customer_id: string;
  full_name: string;
  designation: string | null;
  is_primary: boolean;
}

interface Props {
  tickets: ServiceTicketView[];
  categories: SystemConfigRow[];
  statuses: SystemConfigRow[];
  customers: CustomerListItem[];
  employees: EmployeeDirectoryItem[];
  machines: MachineOption[];
  locations: LocationOption[];
  contacts: ContactOption[];
  todayIso: string;
  canCreate: boolean;
  canAssign: boolean;
  canEdit: boolean;
  canOverrideConflict: boolean;
  openNewOnLoad?: boolean;
  defaultCustomerId?: string;
  initialTicketId?: string;
}

export function TicketsClient({
  tickets,
  categories,
  statuses,
  customers,
  employees,
  machines,
  locations,
  contacts,
  todayIso,
  canCreate,
  canAssign,
  canEdit,
  canOverrideConflict,
  openNewOnLoad = false,
  defaultCustomerId = "",
  initialTicketId = "",
}: Props) {
  const router = useRouter();
  const [ticketRows, setTicketRows] = useSyncedState(tickets);

  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [categoryFilter, setCategoryFilter] = React.useState("all");
  const [createOpen, setCreateOpen] = React.useState(openNewOnLoad);
  const [selectedTicket, setSelectedTicket] =
    React.useState<ServiceTicketView | null>(
      () => tickets.find((t) => t.id === initialTicketId) ?? null
    );
  const [dispatchTicket, setDispatchTicket] =
    React.useState<ServiceTicketView | null>(null);

  const catLabels = new Map(categories.map((c) => [c.code, c.label]));
  const statusLabels = new Map(statuses.map((s) => [s.code, s.label]));

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return ticketRows.filter((t) => {
      if (statusFilter !== "all" && t.status_code !== statusFilter) return false;
      if (categoryFilter !== "all" && t.service_category_code !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        t.ticket_number.toLowerCase().includes(q) ||
        t.problem_description.toLowerCase().includes(q) ||
        (t.customer?.business_name ?? "").toLowerCase().includes(q) ||
        (t.machine_serial_snapshot ?? "").toLowerCase().includes(q)
      );
    });
  }, [ticketRows, search, statusFilter, categoryFilter]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-text-muted" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Ticket #, customer, serial..."
              className="pl-8"
            />
          </div>
          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full sm:w-44"
          >
            <option value="all">All Statuses</option>
            {statuses.map((s) => (
              <option key={s.id} value={s.code}>
                {s.label}
              </option>
            ))}
          </Select>
          <Select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full sm:w-44"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.code}>
                {c.label}
              </option>
            ))}
          </Select>
        </div>

        {canCreate ? (
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            New Ticket
          </Button>
        ) : null}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Ticket}
          title="No service tickets found"
          description="Create a service ticket for machine installations, breakdowns, repairs, or technical consultations."
          action={
            canCreate ? (
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                <Plus className="h-3.5 w-3.5" />
                Create Ticket
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          {/* Mobile Card List */}
          <div className="space-y-3 md:hidden">
            {filtered.map((t) => {
              const warranty = t.machine?.warranty_end_date
                ? assessMachineWarranty(t.machine.warranty_end_date, todayIso)
                : null;
              return (
                <div
                  key={t.id}
                  className="rounded-lg border border-border-default bg-surface p-4 text-xs shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedTicket(t)}
                      className="font-mono text-sm font-semibold text-brand-accent hover:underline cursor-pointer"
                    >
                      {t.ticket_number}
                    </button>
                    <StatusBadge
                      status={t.status_code}
                      label={statusLabels.get(t.status_code)}
                    />
                  </div>
                  <p className="mt-1.5 font-medium text-text-primary">
                    {t.customer?.business_name ?? "Customer"}
                  </p>
                  <p className="mt-0.5 text-text-secondary line-clamp-2">
                    {t.problem_description}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <Badge
                      tone={
                        t.priority === "urgent"
                          ? "rose"
                          : t.priority === "high"
                            ? "amber"
                            : "slate"
                      }
                      className="capitalize"
                    >
                      {t.priority} ·{" "}
                      {catLabels.get(t.service_category_code) ??
                        t.service_category_code}
                    </Badge>
                    {warranty && warranty.state !== "none" ? (
                      <Badge tone={warranty.tone}>{warranty.label}</Badge>
                    ) : null}
                  </div>
                  <p className="mt-2 text-text-muted">
                    {t.machine
                      ? `${t.machine.model_name} (${t.machine.serial_number ?? t.machine.machine_code})`
                      : t.machine_serial_snapshot
                        ? `SN: ${t.machine_serial_snapshot}`
                        : "No machine linked"}{" "}
                    · {t.primary_engineer?.full_name ?? "Unassigned"}
                  </p>
                  {(t.contact?.phones?.[0] || t.customer?.primary_phone || t.location) ? (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {(t.contact?.phones?.[0] || t.customer?.primary_phone) ? (
                        <a
                          href={`tel:${t.contact?.phones?.[0] || t.customer?.primary_phone}`}
                          className="inline-flex items-center rounded bg-subtle px-2 py-1 text-[11px] font-medium text-brand-accent hover:underline"
                        >
                          Call Site
                        </a>
                      ) : null}
                      {t.location ? (
                        <a
                          href={`https://maps.google.com/?q=${encodeURIComponent(
                            [t.location.address_line1, t.location.city]
                              .filter(Boolean)
                              .join(", ")
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center rounded bg-subtle px-2 py-1 text-[11px] font-medium text-brand-accent hover:underline"
                        >
                          Maps
                        </a>
                      ) : null}
                    </div>
                  ) : null}
                  <div className="mt-3 flex gap-2">
                    {canAssign ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        className="flex-1"
                        onClick={() => setDispatchTicket(t)}
                      >
                        <CalendarPlus className="h-3.5 w-3.5" />
                        Dispatch
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="primary"
                      className="flex-1"
                      onClick={() => setSelectedTicket(t)}
                    >
                      Open Ticket
                    </Button>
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
                  <th className="px-4 py-3">Ticket</th>
                  <th className="px-4 py-3">Customer & Machine</th>
                  <th className="px-4 py-3">Category & Priority</th>
                  <th className="px-4 py-3">Assigned Engineer</th>
                  <th className="px-4 py-3 whitespace-nowrap">Status</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-default">
                {filtered.map((t) => (
                  <tr key={t.id} className="hover:bg-canvas/70">
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => setSelectedTicket(t)}
                        className="font-mono text-xs font-semibold text-brand-accent hover:underline cursor-pointer"
                      >
                        {t.ticket_number}
                      </button>
                      <p className="mt-0.5 line-clamp-1 max-w-xs text-xs text-text-primary">
                        {t.problem_description}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-medium text-text-primary">
                        {t.customer?.business_name ?? "Customer"}
                      </p>
                      <p className="text-text-muted">
                        {t.location ? `${t.location.location_name} · ` : ""}
                        {t.machine
                          ? `${t.machine.model_name} (${t.machine.serial_number ?? t.machine.machine_code})`
                          : t.machine_serial_snapshot
                            ? `Serial: ${t.machine_serial_snapshot}`
                            : "No machine linked"}
                      </p>
                      {t.machine?.warranty_end_date ? (
                        <div className="mt-1">
                          {(() => {
                            const w = assessMachineWarranty(
                              t.machine.warranty_end_date,
                              todayIso
                            );
                            return w.state !== "none" ? (
                              <Badge tone={w.tone}>{w.label}</Badge>
                            ) : null;
                          })()}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="text-text-primary">
                        {catLabels.get(t.service_category_code) ??
                          t.service_category_code}
                      </p>
                      <Badge
                        tone={
                          t.priority === "urgent"
                            ? "rose"
                            : t.priority === "high"
                              ? "amber"
                              : "slate"
                        }
                        className="mt-1 capitalize"
                      >
                        {t.priority}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-text-secondary">
                      {t.primary_engineer?.full_name ?? "Unassigned"}
                      {t.scheduled_at ? (
                        <p className="text-[11px] text-text-muted">
                          {formatDateTime(t.scheduled_at)}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        status={t.status_code}
                        label={statusLabels.get(t.status_code)}
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-1.5">
                        {canAssign ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => setDispatchTicket(t)}
                          >
                            <CalendarPlus className="h-3.5 w-3.5" />
                            Dispatch
                          </Button>
                        ) : null}
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setSelectedTicket(t)}
                        >
                          Open
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </div>
        </div>
      )}

      <CreateTicketDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        categories={categories}
        customers={customers}
        machines={machines}
        locations={locations}
        contacts={contacts}
        todayIso={todayIso}
        defaultCustomerId={defaultCustomerId}
        onSaved={(optimisticTicket) => {
          setCreateOpen(false);
          if (optimisticTicket) {
            setTicketRows((prev) => [optimisticTicket, ...prev]);
          }
          React.startTransition(() => router.refresh());
        }}
      />

      {dispatchTicket ? (
        <DispatchVisitDialog
          ticket={dispatchTicket}
          employees={employees}
          canOverrideConflict={canOverrideConflict}
          onClose={() => setDispatchTicket(null)}
          onDispatched={(info) => {
            const targetId = dispatchTicket.id;
            setDispatchTicket(null);
            if (info) {
              const eng = employees.find((e) => e.id === info.leadEngineerId);
              setTicketRows((prev) =>
                prev.map((row) =>
                  row.id === targetId
                    ? {
                        ...row,
                        status_code: "scheduled",
                        primary_engineer_id: info.leadEngineerId,
                        primary_engineer: eng
                          ? {
                              id: eng.id,
                              full_name: eng.full_name,
                              designation: eng.designation,
                            }
                          : row.primary_engineer,
                        scheduled_at: info.scheduledStartAt,
                      }
                    : row
                )
              );
            }
            React.startTransition(() => router.refresh());
          }}
        />
      ) : null}

      {selectedTicket ? (
        <TicketDetailDialog
          ticket={selectedTicket}
          canAssign={canAssign}
          canEdit={canEdit}
          todayIso={todayIso}
          onClose={() => setSelectedTicket(null)}
          onDispatch={() => {
            setDispatchTicket(selectedTicket);
            setSelectedTicket(null);
          }}
        />
      ) : null}
    </div>
  );
}

function CreateTicketDialog({
  open,
  onClose,
  categories,
  customers,
  machines,
  locations,
  contacts,
  todayIso,
  defaultCustomerId = "",
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  categories: SystemConfigRow[];
  customers: CustomerListItem[];
  machines: MachineOption[];
  locations: LocationOption[];
  contacts: ContactOption[];
  todayIso: string;
  defaultCustomerId?: string;
  onSaved: (created?: ServiceTicketView) => void;
}) {
  const [customerId, setCustomerId] = React.useState(defaultCustomerId);
  const [locationId, setLocationId] = React.useState("");
  const [contactId, setContactId] = React.useState("");
  const [machineId, setMachineId] = React.useState("");
  const [serialSnapshot, setSerialSnapshot] = React.useState("");
  const [serviceCategoryCode, setServiceCategoryCode] = React.useState(
    categories.find((c) => c.is_default)?.code ?? "breakdown"
  );
  const [priority, setPriority] = React.useState<
    "low" | "medium" | "high" | "urgent"
  >("medium");
  const [problemDescription, setProblemDescription] = React.useState("");
  const [internalNotes, setInternalNotes] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const customerMachines = machines.filter((m) => m.customer_id === customerId);
  const customerLocations = locations.filter((l) => l.customer_id === customerId);
  const customerContacts = contacts.filter((c) => c.customer_id === customerId);
  const selectedMachine = customerMachines.find((m) => m.id === machineId) ?? null;

  function handleCustomerChange(nextCustomerId: string) {
    setCustomerId(nextCustomerId);
    const locs = locations.filter((l) => l.customer_id === nextCustomerId);
    const primaryLoc = locs.find((l) => l.is_primary) ?? locs[0];
    setLocationId(primaryLoc?.id ?? "");
    const ctcs = contacts.filter((c) => c.customer_id === nextCustomerId);
    const primaryCtc = ctcs.find((c) => c.is_primary) ?? ctcs[0];
    setContactId(primaryCtc?.id ?? "");
    const custMacs = machines.filter((m) => m.customer_id === nextCustomerId);
    if (custMacs.length === 1) {
      setMachineId(custMacs[0].id);
      setSerialSnapshot(custMacs[0].serial_number ?? custMacs[0].machine_code);
      if (custMacs[0].location_id) {
        setLocationId(custMacs[0].location_id);
      }
    } else {
      setMachineId("");
      setSerialSnapshot("");
    }
  }

  function handleMachineChange(nextMachineId: string) {
    setMachineId(nextMachineId);
    const chosen = customerMachines.find((m) => m.id === nextMachineId);
    if (chosen) {
      setSerialSnapshot(chosen.serial_number ?? chosen.machine_code);
      if (chosen.location_id) {
        setLocationId(chosen.location_id);
      }
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const res = await createServiceTicketAction({
      customerId,
      locationId: locationId || null,
      contactId: contactId || null,
      machineId: machineId || null,
      machineSerialSnapshot: serialSnapshot,
      serviceCategoryCode,
      priority,
      problemDescription,
      internalNotes,
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    const custObj = customers.find((c) => c.id === customerId) ?? null;
    const ctcObj = contacts.find((c) => c.id === contactId) ?? null;
    const locObj = locations.find((l) => l.id === locationId) ?? null;
    const macObj = machines.find((m) => m.id === machineId) ?? null;
    const optimistic: ServiceTicketView = {
      id: res.data.id,
      company_id: res.data.companyId,
      ticket_number: res.data.ticketNumber,
      customer_id: customerId,
      contact_id: contactId || null,
      location_id: locationId || null,
      machine_id: machineId || null,
      machine_serial_snapshot: serialSnapshot || null,
      service_category_code: serviceCategoryCode,
      priority,
      status_code: "pending_assignment",
      problem_description: problemDescription,
      reported_at: res.data.reportedAt,
      primary_engineer_id: null,
      scheduled_at: null,
      assigned_at: null,
      first_response_at: null,
      resolved_at: null,
      closed_at: null,
      internal_notes: internalNotes || null,
      created_by: res.data.createdBy,
      updated_by: res.data.createdBy,
      created_at: res.data.reportedAt,
      updated_at: res.data.reportedAt,
      deleted_at: null,
      customer: custObj
        ? {
            id: custObj.id,
            business_name: custObj.business_name,
            customer_code: custObj.customer_code,
            primary_phone: custObj.primary_phone ?? null,
          }
        : null,
      contact: ctcObj
        ? { id: ctcObj.id, full_name: ctcObj.full_name, phones: [] }
        : null,
      location: locObj
        ? {
            id: locObj.id,
            location_name: locObj.location_name,
            city: locObj.city,
            address_line1: locObj.city,
          }
        : null,
      machine: macObj
        ? {
            id: macObj.id,
            machine_code: macObj.machine_code,
            model_name: macObj.model_name,
            serial_number: macObj.serial_number,
            warranty_end_date: macObj.warranty_end_date,
          }
        : null,
      primary_engineer: null,
      supporters: [],
    };
    setProblemDescription("");
    setInternalNotes("");
    onSaved(optimistic);
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New Service Ticket"
      description="Creates a unique ticket ID (TKT-YYYY-XXXX) queued for engineering dispatch."
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <FormAlert message={error} />

        <FormSection title="1. Customer & Registered Press">
          <FormField label="Customer" required>
            <Select
              required
              value={customerId}
              onChange={(e) => handleCustomerChange(e.target.value)}
            >
              <option value="">Select customer...</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.business_name} ({c.customer_code})
                </option>
              ))}
            </Select>
          </FormField>

          <div className="grid gap-3 sm:grid-cols-2">
            {customerLocations.length > 0 ? (
              <FormField label="Plant / Site Location">
                <Select
                  value={locationId}
                  onChange={(e) => setLocationId(e.target.value)}
                >
                  <option value="">Select location...</option>
                  {customerLocations.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.location_name} ({loc.city})
                    </option>
                  ))}
                </Select>
              </FormField>
            ) : null}

            {customerContacts.length > 0 ? (
              <FormField label="On-Site Contact Person">
                <Select
                  value={contactId}
                  onChange={(e) => setContactId(e.target.value)}
                >
                  <option value="">Select contact...</option>
                  {customerContacts.map((ctc) => (
                    <option key={ctc.id} value={ctc.id}>
                      {ctc.full_name}
                      {ctc.designation ? ` · ${ctc.designation}` : ""}
                    </option>
                  ))}
                </Select>
              </FormField>
            ) : null}

            {customerMachines.length > 0 ? (
              <FormField label="Registered Machine">
                <Select
                  value={machineId}
                  onChange={(e) => handleMachineChange(e.target.value)}
                >
                  <option value="">Select machine...</option>
                  {customerMachines.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.model_name} ({m.serial_number ?? m.machine_code})
                    </option>
                  ))}
                </Select>
                {selectedMachine ? (
                  <div className="mt-1.5">
                    {(() => {
                      const w = assessMachineWarranty(
                        selectedMachine.warranty_end_date,
                        todayIso
                      );
                      return <Badge tone={w.tone}>{w.label}</Badge>;
                    })()}
                  </div>
                ) : null}
              </FormField>
            ) : null}

            <FormField label="Machine Serial / Model Note">
              <Input
                value={serialSnapshot}
                onChange={(e) => setSerialSnapshot(e.target.value)}
                placeholder="e.g., DTF-600 · SN-8842"
              />
            </FormField>
          </div>
        </FormSection>

        <FormSection title="2. Fault Classification & Description">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Service Category" required>
              <Select
                value={serviceCategoryCode}
                onChange={(e) => setServiceCategoryCode(e.target.value)}
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.code}>
                    {c.label}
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
                <option value="low">Low — Routine</option>
                <option value="medium">Medium — Standard SLA</option>
                <option value="high">High — Print Output Impacted</option>
                <option value="urgent">Urgent — Press Down</option>
              </Select>
            </FormField>
          </div>

          <FormChipGroup
            label="Quick Printing Fault / Service Scope Tags"
            items={TICKET_SYMPTOM_CHIPS}
            onSelect={(val) =>
              setProblemDescription((prev) =>
                prev.trim() ? `${prev.trim()}\n${val}` : val
              )
            }
          />

          <FormField label="Problem Description" required>
            <Textarea
              required
              rows={3}
              value={problemDescription}
              onChange={(e) => setProblemDescription(e.target.value)}
              placeholder="Describe error codes, printhead nozzle test findings, or installation scope..."
            />
          </FormField>

          <FormField label="Internal Notes (Staff Only)">
            <Textarea
              rows={2}
              value={internalNotes}
              onChange={(e) => setInternalNotes(e.target.value)}
              placeholder="Parts to carry (e.g., i3200 dampers, wiper, cap top), gate entry notes..."
            />
          </FormField>
        </FormSection>

        <FormFooter
          onCancel={onClose}
          saving={saving}
          savingLabel="Creating..."
          submitLabel="Create Service Ticket"
        />
      </form>
    </Dialog>
  );
}

export function DispatchVisitDialog({
  ticket,
  employees,
  canOverrideConflict,
  existingVisit,
  onClose,
  onDispatched,
}: {
  ticket: ServiceTicketView;
  employees: EmployeeDirectoryItem[];
  canOverrideConflict: boolean;
  existingVisit?: {
    id: string;
    visitNumber: number;
    leadEngineerId: string;
    scheduledStartAt: string;
    scheduledEndAt: string;
  } | null;
  onClose: () => void;
  onDispatched: (info?: { leadEngineerId: string; scheduledStartAt: string }) => void;
}) {
  const isReschedule = Boolean(existingVisit);
  const [dateStr, setDateStr] = React.useState(() => {
    const dt = existingVisit ? new Date(existingVisit.scheduledStartAt) : new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
  });
  const [startTime, setStartTime] = React.useState(() => {
    if (!existingVisit) return "10:00";
    const dt = new Date(existingVisit.scheduledStartAt);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
  });
  const [endTime, setEndTime] = React.useState(() => {
    if (!existingVisit) return "12:00";
    const dt = new Date(existingVisit.scheduledEndAt);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
  });
  const [leadEngineerId, setLeadEngineerId] = React.useState(
    existingVisit?.leadEngineerId ?? ticket.primary_engineer_id ?? ""
  );
  const [supportingIds, setSupportingIds] = React.useState<string[]>([]);
  const [overrideReason, setOverrideReason] = React.useState("");
  const [suggestionState, setSuggestionState] = React.useState<{
    key: string;
    items: RankedEngineerSuggestion[];
  } | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const startIso = React.useMemo(() => {
    if (!dateStr || !startTime) return "";
    const dt = new Date(`${dateStr}T${startTime}:00`);
    return Number.isNaN(dt.getTime()) ? "" : dt.toISOString();
  }, [dateStr, startTime]);

  const endIso = React.useMemo(() => {
    if (!dateStr || !endTime) return "";
    const dt = new Date(`${dateStr}T${endTime}:00`);
    return Number.isNaN(dt.getTime()) ? "" : dt.toISOString();
  }, [dateStr, endTime]);

  const isInvalidInterval =
    !startIso || !endIso || new Date(endIso) <= new Date(startIso);
  const suggestionsKey = isInvalidInterval
    ? ""
    : `${ticket.id}:${startIso}:${endIso}`;
  const suggestions =
    suggestionsKey && suggestionState?.key === suggestionsKey
      ? suggestionState.items
      : [];
  const checkingSuggestions =
    Boolean(suggestionsKey) && suggestionState?.key !== suggestionsKey;

  React.useEffect(() => {
    if (!suggestionsKey) return;
    let active = true;
    getDispatchSuggestionsAction({
      ticketId: ticket.id,
      scheduledStartAt: startIso,
      scheduledEndAt: endIso,
    }).then((res) => {
      if (!active) return;
      setSuggestionState({
        key: suggestionsKey,
        items: res.ok ? res.data : [],
      });
      if (res.ok && res.data[0]) {
        const topId = res.data[0].employeeId;
        setLeadEngineerId((curr) => curr || topId);
      }
    });
    return () => {
      active = false;
    };
  }, [suggestionsKey, ticket.id, startIso, endIso]);

  const selectedSuggestion = suggestions.find(
    (s) => s.employeeId === leadEngineerId
  );
  const hasConflict = Boolean(
    selectedSuggestion && !selectedSuggestion.available
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (isInvalidInterval) {
      setError("Please enter a valid date and ensure end time is after start time.");
      return;
    }
    setSaving(true);
    const res =
      isReschedule && existingVisit
        ? await rescheduleServiceVisitAction({
            visitId: existingVisit.id,
            leadEngineerId,
            supportingEngineerIds: supportingIds,
            scheduledStartAt: startIso,
            scheduledEndAt: endIso,
            conflictOverrideReason: overrideReason,
          })
        : await dispatchServiceVisitAction({
            ticketId: ticket.id,
            leadEngineerId,
            supportingEngineerIds: supportingIds,
            scheduledStartAt: startIso,
            scheduledEndAt: endIso,
            conflictOverrideReason: overrideReason,
          });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onDispatched({ leadEngineerId, scheduledStartAt: startIso });
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={
        isReschedule && existingVisit
          ? `Reschedule Visit #${existingVisit.visitNumber} · ${ticket.ticket_number}`
          : `Dispatch Visit · ${ticket.ticket_number}`
      }
      description={`${ticket.customer?.business_name ?? "Customer"} · ${ticket.service_category_code}`}
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <FormAlert message={error} />

        <FormSection title="1. Visit Schedule & Duration">
          <div className="grid gap-3 sm:grid-cols-3">
            <FormField label="Visit Date" required>
              <Input
                type="date"
                required
                value={dateStr}
                onChange={(e) => setDateStr(e.target.value)}
              />
            </FormField>
            <FormField label="Start" required>
              <Input
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
              />
            </FormField>
            <FormField label="End" required>
              <Input
                type="time"
                required
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
              />
            </FormField>
          </div>
          <FormChipGroup
            label="Quick Field Duration"
            items={EVENT_DURATION_CHIPS}
            onSelect={(mins) =>
              setEndTime(addMinutesToTimeString(startTime, Number(mins)))
            }
          />
        </FormSection>

        <FormSection
          title="2. Engineer Allocation"
          description="Ranked by printing capability match, slot availability, and current open calls."
        >
          {checkingSuggestions && suggestions.length === 0 ? (
            <p className="py-2 text-xs text-text-muted">
              Checking engineer capability &amp; slot availability...
            </p>
          ) : null}
          <div className="max-h-48 space-y-1.5 overflow-y-auto">
            {suggestions.map((sug) => {
              const selected = sug.employeeId === leadEngineerId;
              return (
                <button
                  key={sug.employeeId}
                  type="button"
                  onClick={() => setLeadEngineerId(sug.employeeId)}
                  className={`flex min-h-11 w-full items-center justify-between rounded-md border px-3 py-2 text-left text-xs cursor-pointer ${
                    selected
                      ? "border-brand-accent bg-blue-50 dark:bg-blue-950/50"
                      : "border-border-default bg-surface hover:bg-subtle/60"
                  }`}
                >
                  <div>
                    <p className="font-semibold text-text-primary">
                      {sug.fullName}{" "}
                      <span className="font-normal text-text-muted">
                        · {sug.designation}
                      </span>
                    </p>
                    <p className="mt-0.5 text-[11px] text-text-secondary">
                      Open tickets: {sug.openTicketsCount}
                      {sug.matchedCapabilities.length > 0
                        ? ` · Matches: ${sug.matchedCapabilities.join(", ")}`
                        : ""}
                      {sug.distanceToSiteKm !== null
                        ? ` · ~${sug.distanceToSiteKm} km away`
                        : ""}
                      {sug.latestCheckpointLabel
                        ? ` (${sug.latestCheckpointLabel})`
                        : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                    {sug.attendanceStatus === "checked_in" ? (
                      <Badge tone={sug.isFieldDuty ? "sky" : "emerald"}>
                        {sug.isFieldDuty ? "Field Duty" : "Checked In"}
                      </Badge>
                    ) : sug.attendanceStatus === "on_leave" ? (
                      <Badge tone="amber">On Leave</Badge>
                    ) : sug.attendanceStatus === "checked_out" ? (
                      <Badge tone="slate">Checked Out</Badge>
                    ) : sug.attendanceStatus === "not_punched" ? (
                      <Badge tone="slate">Not Punched</Badge>
                    ) : null}
                    {sug.available ? (
                      <Badge tone="emerald">Available</Badge>
                    ) : (
                      <Badge tone="rose">
                        {sug.conflicts.length} conflict(s)
                      </Badge>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <FormField label="Manual Lead Engineer Override">
            <Select
              required
              value={leadEngineerId}
              onChange={(e) => setLeadEngineerId(e.target.value)}
            >
              <option value="">Select lead engineer...</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.full_name} ({e.designation})
                </option>
              ))}
            </Select>
          </FormField>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-text-secondary">
              Supporting Engineers (optional)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {employees
                .filter((e) => e.id !== leadEngineerId)
                .map((emp) => {
                  const selected = supportingIds.includes(emp.id);
                  return (
                    <button
                      key={emp.id}
                      type="button"
                      onClick={() =>
                        setSupportingIds((prev) =>
                          prev.includes(emp.id)
                            ? prev.filter((x) => x !== emp.id)
                            : [...prev, emp.id]
                        )
                      }
                      className={`min-h-10 rounded-full border px-3 py-1 text-xs font-medium cursor-pointer sm:min-h-8 ${
                        selected
                          ? "border-brand-accent bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                          : "border-border-default bg-surface text-text-secondary"
                      }`}
                    >
                      {emp.full_name}
                    </button>
                  );
                })}
            </div>
          </div>

          {hasConflict ? (
            <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200">
              <p className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-4 w-4 text-amber-700 dark:text-amber-400" />
                Selected engineer has an overlapping commitment.
              </p>
              {canOverrideConflict ? (
                <Input
                  className="mt-2"
                  required
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  placeholder="Enter manager override reason to confirm..."
                />
              ) : (
                <p className="mt-1 text-red-700 dark:text-red-300">
                  Select an available engineer or ask Management/Head Engineer to
                  override.
                </p>
              )}
            </div>
          ) : null}
        </FormSection>

        <FormFooter
          onCancel={onClose}
          saving={saving}
          savingLabel={isReschedule ? "Rescheduling..." : "Scheduling..."}
          submitLabel={isReschedule ? "Save Reschedule" : "Dispatch & Schedule Visit"}
          disabled={
            isInvalidInterval ||
            !leadEngineerId ||
            (hasConflict && (!canOverrideConflict || !overrideReason.trim()))
          }
        />
      </form>
    </Dialog>
  );
}

function TicketDetailDialog({
  ticket,
  canAssign,
  canEdit,
  todayIso,
  onClose,
  onDispatch,
}: {
  ticket: ServiceTicketView;
  canAssign: boolean;
  canEdit: boolean;
  todayIso: string;
  onClose: () => void;
  onDispatch: () => void;
}) {
  const [visits, setVisits] = React.useState<ServiceVisitView[]>([]);
  const [attachments, setAttachments] = React.useState<
    Array<AttachmentRow & { signedUrl: string | null }>
  >([]);
  const [comments, setComments] = React.useState<CommentWithAuthor[]>([]);
  const [loadingDetails, setLoadingDetails] = React.useState(true);
  const [commentBody, setCommentBody] = React.useState("");
  const [sharing, setSharing] = React.useState(false);
  const [shareData, setShareData] = React.useState<{
    shareUrl: string;
    whatsappUrl: string;
  } | null>(null);
  const [copiedShare, setCopiedShare] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    fetch(`/api/service/tickets/${ticket.id}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active) return;
        if (data) {
          setVisits(data.visits ?? []);
          setAttachments(data.attachments ?? []);
          setComments(data.comments ?? []);
        }
        setLoadingDetails(false);
      })
      .catch(() => {
        if (active) setLoadingDetails(false);
      });
    return () => {
      active = false;
    };
  }, [ticket.id]);

  async function handleShareCustomerLink() {
    setSharing(true);
    const res = await createCustomerShareLinkAction({
      entityType: "service_ticket",
      entityId: ticket.id,
    });
    setSharing(false);
    if (res.ok) {
      const shareUrl = `${window.location.origin}${res.data.sharePath}`;
      setShareData({ shareUrl, whatsappUrl: res.data.whatsappUrl });
    }
  }

  async function handleComment(e: React.FormEvent) {
    e.preventDefault();
    if (!commentBody.trim()) return;
    const res = await addTicketCommentAction({
      ticketId: ticket.id,
      body: commentBody,
      customerId: ticket.customer_id,
    });
    if (res.ok) {
      setCommentBody("");
      const fresh = await fetch(`/api/service/tickets/${ticket.id}`);
      if (fresh.ok) {
        const d = await fresh.json();
        setComments(d.comments ?? []);
      }
    }
  }

  const warrantyInfo = assessMachineWarranty(
    ticket.machine?.warranty_end_date,
    todayIso
  );

  return (
    <Dialog
      open
      onClose={onClose}
      title={`${ticket.ticket_number} · ${ticket.customer?.business_name ?? "Customer"}`}
      description={`${ticket.service_category_code.replace(/_/g, " ")} · Reported ${formatDateTime(
        ticket.reported_at
      )}`}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={ticket.status_code} />
            <Badge tone="slate" className="capitalize">
              {ticket.priority}
            </Badge>
            {warrantyInfo.state !== "none" ? (
              <Badge tone={warrantyInfo.tone}>{warrantyInfo.label}</Badge>
            ) : null}
            {ticket.customer ? (
              <Link
                href={`/customers/${ticket.customer.id}`}
                className="font-medium text-brand-accent hover:underline"
              >
                Customer 360 →
              </Link>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={sharing}
              onClick={handleShareCustomerLink}
            >
              <Share2 className="h-3.5 w-3.5" />
              {sharing ? "Creating..." : "Share Portal Link"}
            </Button>
            {canAssign ? (
              <Button size="sm" disabled={loadingDetails} onClick={onDispatch}>
                <CalendarPlus className="h-3.5 w-3.5" />
                {loadingDetails ? "Loading..." : `Schedule Visit #${visits.length + 1}`}
              </Button>
            ) : null}
          </div>
        </div>

        {shareData ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200">
            <span className="truncate font-mono">{shareData.shareUrl}</span>
            <div className="flex items-center gap-1.5">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  void navigator.clipboard.writeText(shareData.shareUrl);
                  setCopiedShare(true);
                }}
              >
                <Copy className="h-3 w-3" />
                {copiedShare ? "Copied" : "Copy"}
              </Button>
              <a
                href={shareData.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1 rounded bg-emerald-600 px-2.5 font-medium text-white hover:bg-emerald-700"
              >
                <MessageCircle className="h-3 w-3" />
                WhatsApp
              </a>
            </div>
          </div>
        ) : null}

        <div className="rounded-md border border-border-default bg-canvas p-3">
          <p className="font-semibold text-text-primary">Reported Problem</p>
          <p className="mt-1 whitespace-pre-wrap text-text-secondary">
            {ticket.problem_description}
          </p>
        </div>

        <div>
          <h3 className="mb-2 font-semibold text-text-primary">
            Service Visits {loadingDetails ? "" : `(${visits.length})`}
          </h3>
          {loadingDetails ? (
            <p className="text-text-muted">Loading scheduled visits...</p>
          ) : visits.length === 0 ? (
            <p className="text-text-muted">No visits scheduled yet.</p>
          ) : (
            <div className="space-y-2">
              {visits.map((v) => (
                <div
                  key={v.id}
                  className="rounded-md border border-border-default p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-text-primary">
                      Visit #{v.visit_number} · {v.lead_engineer?.full_name}
                    </span>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={v.visit_status} />
                      <a
                        href={`/api/service/reports/${v.id}/pdf`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded border border-border-default px-2 py-1 font-medium text-text-primary hover:bg-subtle"
                      >
                        <FileDown className="h-3 w-3" />
                        Report PDF
                      </a>
                    </div>
                  </div>
                  <p className="mt-1 text-text-muted">
                    Scheduled: {formatDateTime(v.scheduled_start_at)}
                  </p>
                  {v.diagnosis ? (
                    <p className="mt-1.5 text-text-secondary">
                      <strong>Diagnosis:</strong> {v.diagnosis}
                    </p>
                  ) : null}
                  {v.work_performed ? (
                    <p className="mt-1 text-text-secondary">
                      <strong>Work:</strong> {v.work_performed}
                    </p>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="border-t border-border-default pt-4">
          <h3 className="mb-2 font-semibold text-text-primary">
            Notes ({comments.length})
          </h3>
          <form onSubmit={handleComment} className="mb-2 flex gap-2">
            <Input
              value={commentBody}
              onChange={(e) => setCommentBody(e.target.value)}
              placeholder="Add internal engineering note..."
            />
            <Button type="submit" size="sm" variant="secondary">
              Post
            </Button>
          </form>
          <div className="space-y-1.5">
            {comments.map((c) => (
              <div
                key={c.id}
                className="rounded border border-border-default px-3 py-2"
              >
                <span className="font-semibold text-text-primary">
                  {c.author?.full_name}
                </span>{" "}
                <span className="text-text-muted">
                  · {formatDateTime(c.created_at)}
                </span>
                <p className="mt-0.5 text-text-secondary">{c.body}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="border-t border-border-default pt-4">
          <AttachmentsPanel
            entityType="service_ticket"
            entityId={ticket.id}
            attachments={attachments}
            canUpload={canEdit}
          />
        </div>
      </div>
    </Dialog>
  );
}

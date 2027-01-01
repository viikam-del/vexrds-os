"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  Calendar,
  CheckSquare,
  Edit3,
  Mail,
  MapPin,
  Phone,
  Plus,
  Printer,
  UserPlus,
  Wrench,
} from "lucide-react";
import type {
  AmcContractRow,
  AttachmentRow,
  CustomerContactRow,
  CustomerLocationRow,
  CustomerRow,
  GeoSource,
  SystemConfigRow,
} from "@/core/db/types";
import type { ActivityTimelineItem } from "@/core/activity/activity-service";
import type { CommentWithAuthor } from "@/core/comments/comments-service";
import type { EmployeeDirectoryItem } from "@/modules/admin/service";
import {
  addCustomerContactAction,
  addCustomerLocationAction,
  archiveCustomerAction,
  updateCustomerAction,
  updateCustomerLocationAction,
} from "@/modules/customers/actions";
import { GeoPinInput } from "@/components/modules/attendance/geo-pin-input";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { AttachmentsPanel } from "@/components/shared/attachments-panel";
import { CommentsPanel } from "@/components/shared/comments-panel";
import { EntityTimeline } from "@/components/shared/entity-timeline";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Tabs } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { formatDate, formatDateTime, formatNumber } from "@/lib/utils";
import { useSyncedState } from "@/lib/use-synced-state";

interface Props {
  data: {
    customer: CustomerRow & {
      relationship_manager: {
        id: string;
        full_name: string;
        designation: string;
        email: string;
        phone: string | null;
      } | null;
    };
    contacts: CustomerContactRow[];
    locations: CustomerLocationRow[];
    tasks: Array<{
      id: string;
      title: string;
      status: string;
      priority: string;
      due_at: string | null;
      owner: { id: string; full_name: string } | null;
    }>;
    events: Array<{
      id: string;
      title: string;
      category_code: string;
      start_at: string;
      end_at: string;
      status: string;
      primary_employee: { id: string; full_name: string } | null;
    }>;
    opportunities: Array<{
      id: string;
      opportunity_code: string;
      title: string;
      stage_code: string;
      estimated_value: number;
      currency: string;
      owner: { id: string; full_name: string } | null;
    }>;
    interactions: Array<{
      id: string;
      interaction_type: string;
      summary: string;
      details: string | null;
      occurred_at: string;
      employee: { id: string; full_name: string } | null;
    }>;
    followUps: Array<{
      id: string;
      title: string;
      status: string;
      due_at: string;
      priority: string;
      assignee: { id: string; full_name: string } | null;
    }>;
    serviceTickets: Array<{
      id: string;
      ticket_number: string;
      service_category_code: string;
      priority: string;
      status_code: string;
      reported_at: string;
      machine_serial_snapshot: string | null;
      primary_engineer: { id: string; full_name: string } | null;
    }>;
    machines: Array<{
      id: string;
      machine_code: string;
      brand: string;
      model_name: string;
      serial_number: string | null;
      operational_status: string;
      warranty_end_date: string | null;
      installation_date: string | null;
    }>;
    amcContracts: AmcContractRow[];
    attachments: Array<AttachmentRow & { signedUrl: string | null }>;
    comments: CommentWithAuthor[];
    activity: ActivityTimelineItem[];
  };
  categories: SystemConfigRow[];
  employees: EmployeeDirectoryItem[];
  canEdit: boolean;
  canDelete: boolean;
  initialTab: string;
}

export function Customer360Client({
  data,
  categories,
  employees,
  canEdit,
  canDelete,
  initialTab,
}: Props) {
  const router = useRouter();
  const { toast } = useToast();
  const {
    customer,
    contacts,
    locations,
    tasks,
    events,
    opportunities,
    interactions,
    followUps,
    serviceTickets,
    machines,
    attachments,
    comments,
    activity,
  } = data;

  const [activeTab, setActiveTab] = React.useState(initialTab);
  const [editOpen, setEditOpen] = React.useState(false);
  const [archiveOpen, setArchiveOpen] = React.useState(false);
  const [archiving, setArchiving] = React.useState(false);
  const [addContactOpen, setAddContactOpen] = React.useState(false);
  const [addLocationOpen, setAddLocationOpen] = React.useState(false);
  const [editingLocation, setEditingLocation] =
    React.useState<CustomerLocationRow | null>(null);
  const [contactRows, setContactRows] = useSyncedState(contacts);
  const [locationRows, setLocationRows] = useSyncedState(locations);

  const categoryLabel =
    categories.find((c) => c.code === customer.category)?.label ??
    customer.category;

  async function handleArchive() {
    setArchiving(true);
    const res = await archiveCustomerAction(customer.id);
    setArchiving(false);
    if (!res.ok) {
      toast({
        tone: "error",
        title: "Could not archive customer",
        description: res.error,
      });
      return;
    }
    toast({ tone: "success", title: "Customer archived" });
    setArchiveOpen(false);
    router.push("/customers");
  }

  return (
    <div>
      <PageHeader
        title={customer.business_name}
        description={`${customer.customer_code} · ${categoryLabel}`}
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Customers", href: "/customers" },
          { label: customer.customer_code },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={customer.status} />
            {canEdit ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setEditOpen(true)}
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit
              </Button>
            ) : null}
            {canDelete ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setArchiveOpen(true)}
                aria-label="Archive customer"
                title="Archive customer"
              >
                <Archive className="h-3.5 w-3.5 text-red-600" />
              </Button>
            ) : null}
          </div>
        }
      />

      <Tabs
        activeTab={
          activeTab === "locations"
            ? "contacts"
            : activeTab === "notes"
              ? "timeline"
              : activeTab
        }
        onChange={setActiveTab}
        className="mb-6"
        items={[
          { id: "overview", label: "Overview" },
          {
            id: "contacts",
            label: "Contacts & Sites",
            count: contactRows.length + locationRows.length,
          },
          {
            id: "sales",
            label: "Sales",
            count: opportunities.length + followUps.length,
          },
          {
            id: "tasks",
            label: "Tasks & Schedule",
            count: tasks.length + events.length,
          },
          {
            id: "machines",
            label: "Machines",
            count: machines.length,
          },
          {
            id: "service",
            label: "Service & AMCs",
            count: serviceTickets.length + data.amcContracts.length,
          },
          { id: "documents", label: "Documents", count: attachments.length },
          {
            id: "timeline",
            label: "Notes & Activity",
            count: comments.length + activity.length,
          },
        ]}
      />

      {activeTab === "overview" ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <Card>
              <CardHeader>
                <CardTitle>Account Summary</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4 text-sm sm:grid-cols-2">
                <div>
                  <p className="text-xs text-text-muted">Primary Phone</p>
                  <p className="font-medium text-text-primary">
                    {customer.primary_phone || "—"}
                  </p>
                  {customer.primary_phone ? (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      <a
                        href={`tel:${customer.primary_phone}`}
                        className="inline-flex items-center gap-1 rounded bg-subtle px-2 py-0.5 text-[11px] font-medium text-brand-accent hover:underline"
                      >
                        <Phone className="h-3 w-3" />
                        Call
                      </a>
                      <a
                        href={`https://wa.me/${customer.primary_phone.replace(/\D/g, "")}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 hover:underline dark:bg-emerald-950/60 dark:text-emerald-300"
                      >
                        WhatsApp
                      </a>
                    </div>
                  ) : null}
                </div>
                <div>
                  <p className="text-xs text-text-muted">Primary Email</p>
                  <p className="font-medium text-text-primary">
                    {customer.primary_email || "—"}
                  </p>
                  {customer.primary_email ? (
                    <a
                      href={`mailto:${customer.primary_email}`}
                      className="mt-1.5 inline-flex items-center gap-1 rounded bg-subtle px-2 py-0.5 text-[11px] font-medium text-brand-accent hover:underline"
                    >
                      <Mail className="h-3 w-3" />
                      Email
                    </a>
                  ) : null}
                </div>
                <div>
                  <p className="text-xs text-text-muted">GST / Tax ID</p>
                  <p className="font-mono text-xs font-medium text-text-primary">
                    {customer.gst_tax_id || "—"}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-text-muted">Relationship Manager</p>
                  <p className="font-medium text-text-primary">
                    {customer.relationship_manager?.full_name ?? "Unassigned"}
                  </p>
                </div>
                {(() => {
                  const billing = customer.billing_address as {
                    line1?: string;
                    city?: string;
                    state?: string;
                  } | null;
                  const primaryLoc =
                    locationRows.find((l) => l.is_primary) ?? locationRows[0];
                  const cityDisplay =
                    primaryLoc?.city || billing?.city || "";
                  const addrDisplay =
                    primaryLoc?.address_line1 || billing?.line1 || "";
                  if (!cityDisplay && !addrDisplay) return null;
                  return (
                    <div className="sm:col-span-2">
                      <p className="text-xs text-text-muted">
                        Primary Location / City
                      </p>
                      <p className="font-medium text-text-primary">
                        {[addrDisplay, cityDisplay, primaryLoc?.state ?? billing?.state]
                          .filter(Boolean)
                          .join(", ")}
                      </p>
                    </div>
                  );
                })()}
                <div className="sm:col-span-2">
                  <p className="text-xs text-text-muted">Account Notes</p>
                  <p className="mt-1 whitespace-pre-wrap text-text-secondary">
                    {customer.notes || "No account notes recorded yet."}
                  </p>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Connected Operations Summary</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3 text-xs sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => setActiveTab("sales")}
                  className="rounded-md border border-border-default bg-canvas p-3 text-left transition-colors hover:border-brand-accent cursor-pointer"
                >
                  <p className="font-semibold text-text-primary">
                    Sales Opportunities
                  </p>
                  <p className="mt-1 text-lg font-semibold text-brand-accent">
                    {opportunities.length}
                  </p>
                  <p className="mt-0.5 text-text-muted">
                    {followUps.length} follow-up(s) · View Sales →
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("machines")}
                  className="rounded-md border border-border-default bg-canvas p-3 text-left transition-colors hover:border-brand-accent cursor-pointer"
                >
                  <p className="font-semibold text-text-primary">
                    Installed Machines
                  </p>
                  <p className="mt-1 text-lg font-semibold text-brand-accent">
                    {machines.length}
                  </p>
                  <p className="mt-0.5 text-text-muted">
                    Warranties &amp; serials · View Machines →
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("service")}
                  className="rounded-md border border-border-default bg-canvas p-3 text-left transition-colors hover:border-brand-accent cursor-pointer"
                >
                  <p className="font-semibold text-text-primary">
                    Service &amp; AMCs
                  </p>
                  <p className="mt-1 text-lg font-semibold text-brand-accent">
                    {serviceTickets.length + data.amcContracts.length}
                  </p>
                  <p className="mt-0.5 text-text-muted">
                    {serviceTickets.length} ticket(s) · {data.amcContracts.length} AMC(s) →
                  </p>
                </button>
              </CardContent>
            </Card>
          </div>

          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Key Contacts ({contactRows.length})</CardTitle>
                {canEdit ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Add customer contact"
                    title="Add customer contact"
                    onClick={() => setAddContactOpen(true)}
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </Button>
                ) : null}
              </CardHeader>
              <CardContent className="space-y-3">
                {contactRows.length === 0 ? (
                  <p className="text-xs text-text-muted">No contacts added.</p>
                ) : (
                  contactRows.slice(0, 3).map((c) => (
                    <div
                      key={c.id}
                      className="rounded-md border border-border-default p-3 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-text-primary">
                          {c.full_name}
                        </span>
                        {c.is_primary ? (
                          <Badge tone="blue">Primary</Badge>
                        ) : null}
                      </div>
                      {c.designation ? (
                        <p className="text-text-muted">{c.designation}</p>
                      ) : null}
                      {c.phones[0] ? (
                        <p className="mt-1.5 text-text-secondary">
                          {c.phones.join(", ")}
                        </p>
                      ) : null}
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Site Locations ({locationRows.length})</CardTitle>
                {canEdit ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Add site location"
                    title="Add site location"
                    onClick={() => setAddLocationOpen(true)}
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </Button>
                ) : null}
              </CardHeader>
              <CardContent className="space-y-3">
                {locationRows.length === 0 ? (
                  <p className="text-xs text-text-muted">No site locations added.</p>
                ) : (
                  locationRows.slice(0, 3).map((loc) => (
                    <div
                      key={loc.id}
                      className="rounded-md border border-border-default p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-text-primary">
                          {loc.location_name}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {loc.lat != null && loc.lng != null ? (
                            <Badge tone="sky">Pinned</Badge>
                          ) : (
                            <Badge tone="amber">No pin</Badge>
                          )}
                          {loc.is_primary ? (
                            <Badge tone="emerald">Primary</Badge>
                          ) : null}
                        </div>
                      </div>
                      <p className="mt-1 text-text-secondary">
                        {loc.address_line1}, {loc.city}
                      </p>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      ) : null}

      {activeTab === "contacts" || activeTab === "locations" ? (
        <div className="space-y-8">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-text-primary">
                Customer Contacts ({contactRows.length})
              </h2>
              {canEdit ? (
                <Button size="sm" onClick={() => setAddContactOpen(true)}>
                  <UserPlus className="h-3.5 w-3.5" />
                  Add Contact
                </Button>
              ) : null}
            </div>

            {contactRows.length === 0 ? (
              <EmptyState
                icon={UserPlus}
                title="No contacts recorded"
                description="Add key decision makers, operators, or accounts contacts with multiple phones and emails."
              />
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {contactRows.map((c) => (
                  <Card key={c.id}>
                    <CardContent className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-text-primary">
                            {c.full_name}
                          </p>
                          <p className="text-xs text-text-muted">
                            {[c.designation, c.department].filter(Boolean).join(" · ") ||
                              "Contact"}
                          </p>
                        </div>
                        {c.is_primary ? <Badge tone="blue">Primary</Badge> : null}
                      </div>
                      {c.phones.length > 0 ? (
                        <div className="flex items-start gap-2 text-xs text-text-secondary">
                          <Phone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-text-muted" />
                          <span>{c.phones.join(" / ")}</span>
                        </div>
                      ) : null}
                      {c.emails.length > 0 ? (
                        <div className="flex items-start gap-2 text-xs text-text-secondary">
                          <Mail className="mt-0.5 h-3.5 w-3.5 shrink-0 text-text-muted" />
                          <span>{c.emails.join(", ")}</span>
                        </div>
                      ) : null}
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-4 border-t border-border-default pt-6">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-text-primary">
                Business &amp; Plant Locations ({locationRows.length})
              </h2>
              {canEdit ? (
                <Button size="sm" onClick={() => setAddLocationOpen(true)}>
                  <MapPin className="h-3.5 w-3.5" />
                  Add Location
                </Button>
              ) : null}
            </div>

            {locationRows.length === 0 ? (
              <EmptyState
                icon={MapPin}
                title="No site locations added"
                description="Track printing facilities, branches, and machine installation addresses."
              />
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {locationRows.map((loc) => (
                  <Card key={loc.id}>
                    <CardContent className="space-y-1.5 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-semibold text-text-primary">
                          {loc.location_name}
                        </p>
                        <div className="flex items-center gap-1.5">
                          {loc.lat != null && loc.lng != null ? (
                            <Badge tone="sky">Pinned</Badge>
                          ) : (
                            <Badge tone="amber">No pin</Badge>
                          )}
                          {loc.is_primary ? (
                            <Badge tone="emerald">Primary Site</Badge>
                          ) : null}
                          {canEdit ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-label={`Edit ${loc.location_name}`}
                              title="Edit location"
                              onClick={() => setEditingLocation(loc)}
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </Button>
                          ) : null}
                        </div>
                      </div>
                      <p className="text-xs text-text-secondary">
                        {loc.address_line1}
                        {loc.address_line2 ? `, ${loc.address_line2}` : ""}
                      </p>
                      <p className="text-xs text-text-secondary">
                        {[loc.city, loc.state, loc.postal_code, loc.country]
                          .filter(Boolean)
                          .join(", ")}
                      </p>
                      {loc.lat != null && loc.lng != null ? (
                        <p className="font-mono text-[11px] text-text-muted">
                          {Number(loc.lat).toFixed(5)},{" "}
                          {Number(loc.lng).toFixed(5)} ·{" "}
                          {loc.geofence_radius_m ?? 150}m radius
                        </p>
                      ) : null}
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : null}

      {activeTab === "sales" ? (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>
                  Sales Opportunities ({opportunities.length})
                </CardTitle>
                <Link
                  href={`/crm/pipeline?new=1&customerId=${customer.id}`}
                  className="text-xs font-medium text-brand-accent hover:underline"
                >
                  + New Opportunity
                </Link>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {opportunities.length === 0 ? (
                  <p className="text-xs text-text-muted">
                    No sales opportunities linked to this customer yet.
                  </p>
                ) : (
                  opportunities.map((opp) => (
                    <Link
                      key={opp.id}
                      href={`/crm/pipeline?opp=${opp.id}`}
                      className="flex items-center justify-between gap-3 rounded-md border border-border-default p-3 text-xs hover:bg-subtle/60"
                    >
                      <div>
                        <p className="font-semibold text-text-primary">
                          {opp.title}
                        </p>
                        <p className="mt-0.5 text-text-muted">
                          <span className="font-mono">{opp.opportunity_code}</span>{" "}
                          · {opp.owner?.full_name ?? "Owner"} · {opp.currency}{" "}
                          {formatNumber(opp.estimated_value)}
                        </p>
                      </div>
                      <StatusBadge status={opp.stage_code} />
                    </Link>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Follow-ups ({followUps.length})</CardTitle>
                <Link
                  href={`/crm/follow-ups?new=1&customerId=${customer.id}`}
                  className="text-xs font-medium text-brand-accent hover:underline"
                >
                  + Add Follow-up
                </Link>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {followUps.length === 0 ? (
                  <p className="text-xs text-text-muted">
                    No follow-ups recorded for this customer.
                  </p>
                ) : (
                  followUps.map((f) => (
                    <div
                      key={f.id}
                      className="flex items-center justify-between gap-3 rounded-md border border-border-default p-3 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-text-primary">
                          {f.title}
                        </p>
                        <p className="mt-0.5 text-text-muted">
                          {f.assignee?.full_name} · Due{" "}
                          {formatDateTime(f.due_at)}
                        </p>
                      </div>
                      <StatusBadge status={f.status} />
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>
                Sales & Customer Interaction History ({interactions.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {interactions.length === 0 ? (
                <p className="text-xs text-text-muted">
                  No sales interactions logged yet.
                </p>
              ) : (
                interactions.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-md border border-border-default p-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <Badge tone="slate" className="capitalize">
                        {item.interaction_type}
                      </Badge>
                      <span className="text-text-muted">
                        {formatDateTime(item.occurred_at)}
                      </span>
                    </div>
                    <p className="mt-1.5 font-medium text-text-primary">
                      {item.summary}
                    </p>
                    <p className="mt-0.5 text-text-muted">
                      Logged by {item.employee?.full_name ?? "Staff"}
                    </p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {activeTab === "tasks" ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CheckSquare className="h-4 w-4 text-text-muted" />
                Linked Tasks ({tasks.length})
              </CardTitle>
              <Link
                href={`/tasks?new=1&customerId=${customer.id}`}
                className="text-xs font-medium text-brand-accent hover:underline"
              >
                + New Task
              </Link>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {tasks.length === 0 ? (
                <p className="text-xs text-text-muted">
                  No tasks linked to this customer yet.
                </p>
              ) : (
                tasks.map((t) => (
                  <Link
                    key={t.id}
                    href={`/tasks?task=${t.id}`}
                    className="flex items-center justify-between gap-3 rounded-md border border-border-default p-3 text-xs hover:bg-subtle/60"
                  >
                    <div>
                      <p className="font-semibold text-text-primary">{t.title}</p>
                      <p className="mt-0.5 text-text-muted">
                        Owner: {t.owner?.full_name ?? "Unassigned"}
                        {t.due_at ? ` · Due ${formatDate(t.due_at)}` : ""}
                      </p>
                    </div>
                    <StatusBadge status={t.status} />
                  </Link>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-text-muted" />
                Scheduled Events ({events.length})
              </CardTitle>
              <Link
                href={`/calendar?new=1&customerId=${customer.id}`}
                className="text-xs font-medium text-brand-accent hover:underline"
              >
                + Schedule Event
              </Link>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {events.length === 0 ? (
                <p className="text-xs text-text-muted">
                  No meetings or service visits scheduled for this customer yet.
                </p>
              ) : (
                events.map((ev) => (
                  <Link
                    key={ev.id}
                    href={`/calendar?event=${ev.id}`}
                    className="flex items-center justify-between gap-3 rounded-md border border-border-default p-3 text-xs hover:bg-subtle/60"
                  >
                    <div>
                      <p className="font-semibold text-text-primary">{ev.title}</p>
                      <p className="mt-0.5 text-text-muted">
                        {formatDateTime(ev.start_at)} ·{" "}
                        {ev.primary_employee?.full_name ?? "Staff"}
                      </p>
                    </div>
                    <StatusBadge status={ev.status} />
                  </Link>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {activeTab === "machines" ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Printer className="h-4 w-4 text-text-muted" />
              Installed Machines ({machines.length})
            </CardTitle>
            <Link
              href={`/machines?new=1&customerId=${customer.id}`}
              className="text-xs font-medium text-brand-accent hover:underline"
            >
              + Register Machine
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {machines.length === 0 ? (
              <p className="text-xs text-text-muted">
                No machines registered for this customer yet.
              </p>
            ) : (
              machines.map((m) => (
                <Link
                  key={m.id}
                  href={`/machines/${m.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border-default p-3 text-xs hover:bg-subtle/60"
                >
                  <div>
                    <p className="font-mono font-semibold text-text-primary">
                      {m.machine_code} ·{" "}
                      <span className="font-sans">
                        {[m.brand, m.model_name].filter(Boolean).join(" ")}
                      </span>
                    </p>
                    <p className="mt-0.5 text-text-muted">
                      Serial: {m.serial_number || "Unrecorded"} · Installed:{" "}
                      {m.installation_date || "—"} · Warranty until:{" "}
                      {m.warranty_end_date || "—"}
                    </p>
                  </div>
                  <StatusBadge status={m.operational_status} />
                </Link>
              ))
            )}
          </CardContent>
        </Card>
      ) : null}

      {activeTab === "service" ? (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Wrench className="h-4 w-4 text-text-muted" />
                Service &amp; Engineering Tickets ({serviceTickets.length})
              </CardTitle>
              <Link
                href={`/service/tickets?new=1&customerId=${customer.id}`}
                className="text-xs font-medium text-brand-accent hover:underline"
              >
                + New Service Ticket
              </Link>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {serviceTickets.length === 0 ? (
                <p className="text-xs text-text-muted">
                  No service tickets recorded for this customer yet.
                </p>
              ) : (
                serviceTickets.map((t) => (
                  <Link
                    key={t.id}
                    href={`/service/tickets?ticket=${t.id}`}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border-default p-3 text-xs hover:bg-subtle/60"
                  >
                    <div>
                      <p className="font-mono font-semibold text-text-primary">
                        {t.ticket_number} ·{" "}
                        <span className="font-sans">
                          {t.service_category_code.replace(/_/g, " ")}
                        </span>
                      </p>
                      <p className="mt-0.5 text-text-muted">
                        Reported {formatDate(t.reported_at)} ·{" "}
                        {t.machine_serial_snapshot
                          ? `SN ${t.machine_serial_snapshot} · `
                          : ""}
                        Engineer: {t.primary_engineer?.full_name ?? "Unassigned"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone="slate">{t.priority}</Badge>
                      <StatusBadge status={t.status_code} />
                    </div>
                  </Link>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Printer className="h-4 w-4 text-text-muted" />
                AMC / Preventive Maintenance Contracts ({data.amcContracts.length})
              </CardTitle>
              <Link
                href="/intelligence/amc"
                className="text-xs font-medium text-brand-accent hover:underline"
              >
                Manage AMCs →
              </Link>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {data.amcContracts.length === 0 ? (
                <p className="text-xs text-text-muted">
                  No AMC contracts active for this customer yet.
                </p>
              ) : (
                data.amcContracts.map((amc) => (
                  <Link
                    key={amc.id}
                    href="/intelligence/amc"
                    className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border-default p-3 text-xs hover:bg-subtle/60"
                  >
                    <div>
                      <p className="font-mono font-semibold text-text-primary">
                        {amc.contract_number} ·{" "}
                        <span className="font-sans capitalize">
                          {amc.contract_type.replace(/_/g, " ")}
                        </span>
                      </p>
                      <p className="mt-0.5 text-text-muted">
                        {amc.visits_used}/{amc.visits_included} PM visits · Ends{" "}
                        {amc.end_date} · Next PM: {amc.next_pm_due_date ?? "—"}
                      </p>
                    </div>
                    <StatusBadge status={amc.status} />
                  </Link>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {activeTab === "documents" ? (
        <AttachmentsPanel
          entityType="customer"
          entityId={customer.id}
          attachments={attachments}
          canUpload={canEdit}
          canDelete={canDelete}
        />
      ) : null}

      {activeTab === "timeline" || activeTab === "notes" ? (
        <div className="space-y-6">
          <CommentsPanel customerId={customer.id} comments={comments} />
          <EntityTimeline items={activity} />
        </div>
      ) : null}

      <EditCustomerDialog
        open={editOpen}
        onClose={() => setEditOpen(false)}
        customer={customer}
        categories={categories}
        employees={employees}
        onSaved={() => {
          setEditOpen(false);
          router.refresh();
        }}
      />

      <AddContactDialog
        open={addContactOpen}
        onClose={() => setAddContactOpen(false)}
        customerId={customer.id}
        companyId={customer.company_id}
        onSaved={(created) => {
          setAddContactOpen(false);
          setContactRows((prev) => [
            created,
            ...(created.is_primary
              ? prev.map((c) => ({ ...c, is_primary: false }))
              : prev),
          ]);
          toast({
            tone: "success",
            title: "Contact added",
            description: `${created.full_name} is now listed on this customer.`,
          });
          React.startTransition(() => router.refresh());
        }}
      />

      <LocationDialog
        key={editingLocation?.id ?? (addLocationOpen ? "new-open" : "closed")}
        open={addLocationOpen || Boolean(editingLocation)}
        onClose={() => {
          setAddLocationOpen(false);
          setEditingLocation(null);
        }}
        customerId={customer.id}
        contacts={contactRows}
        location={editingLocation}
        onSaved={(saved, mode) => {
          setAddLocationOpen(false);
          setEditingLocation(null);
          setLocationRows((prev) => {
            const withoutSaved = prev.filter((l) => l.id !== saved.id);
            const normalized = saved.is_primary
              ? withoutSaved.map((l) => ({ ...l, is_primary: false }))
              : withoutSaved;
            return mode === "edit"
              ? prev.map((l) =>
                  l.id === saved.id
                    ? saved
                    : saved.is_primary
                      ? { ...l, is_primary: false }
                      : l
                )
              : [saved, ...normalized];
          });
          toast({
            tone: "success",
            title: mode === "edit" ? "Location updated" : "Location added",
            description:
              mode === "edit"
                ? `${saved.location_name} changes were saved.`
                : `${saved.location_name} is now listed on this customer.`,
          });
          React.startTransition(() => router.refresh());
        }}
      />

      <ConfirmDialog
        open={archiveOpen}
        onClose={() => setArchiveOpen(false)}
        onConfirm={handleArchive}
        title="Archive customer"
        description={`Archive "${customer.business_name}"? Audit history will be preserved.`}
        confirmLabel="Archive Customer"
        loading={archiving}
      />
    </div>
  );
}

function EditCustomerDialog({
  open,
  onClose,
  customer,
  categories,
  employees,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  customer: CustomerRow;
  categories: SystemConfigRow[];
  employees: EmployeeDirectoryItem[];
  onSaved: () => void;
}) {
  const [businessName, setBusinessName] = React.useState(customer.business_name);
  const [category, setCategory] = React.useState(customer.category);
  const [status, setStatus] = React.useState(customer.status);
  const [relationshipManagerId, setRelationshipManagerId] = React.useState(
    customer.relationship_manager_id ?? ""
  );
  const [primaryPhone, setPrimaryPhone] = React.useState(
    customer.primary_phone ?? ""
  );
  const [primaryEmail, setPrimaryEmail] = React.useState(
    customer.primary_email ?? ""
  );
  const [gstTaxId, setGstTaxId] = React.useState(customer.gst_tax_id ?? "");
  const [notes, setNotes] = React.useState(customer.notes ?? "");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const res = await updateCustomerAction(customer.id, {
      businessName,
      category,
      status,
      relationshipManagerId: relationshipManagerId || null,
      primaryPhone,
      primaryEmail,
      gstTaxId,
      notes,
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onSaved();
  }

  return (
    <Dialog open={open} onClose={onClose} title="Edit Customer">
      <form onSubmit={handleSubmit} className="space-y-3">
        {error ? (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
            {error}
          </div>
        ) : null}
        <div>
          <label className="mb-1 block text-xs font-medium">Business Name *</label>
          <Input
            required
            value={businessName}
            onChange={(e) => setBusinessName(e.target.value)}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium">Category</label>
            <Select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {categories.map((c) => (
                <option key={c.id} value={c.code}>
                  {c.label}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Status</label>
            <Select
              value={status}
              onChange={(e) =>
                setStatus(e.target.value as CustomerRow["status"])
              }
            >
              <option value="active">Active</option>
              <option value="prospect">Prospect</option>
              <option value="inactive">Inactive</option>
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Primary Phone</label>
            <Input
              value={primaryPhone}
              onChange={(e) => setPrimaryPhone(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Primary Email</label>
            <Input
              type="email"
              value={primaryEmail}
              onChange={(e) => setPrimaryEmail(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">
              Relationship Manager
            </label>
            <Select
              value={relationshipManagerId}
              onChange={(e) => setRelationshipManagerId(e.target.value)}
            >
              <option value="">Unassigned</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.full_name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">GST / Tax ID</label>
            <Input
              value={gstTaxId}
              onChange={(e) => setGstTaxId(e.target.value)}
            />
          </div>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Notes</label>
          <Textarea
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? "Saving..." : "Save Changes"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function AddContactDialog({
  open,
  onClose,
  customerId,
  companyId,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  customerId: string;
  companyId: string;
  onSaved: (created: CustomerContactRow) => void;
}) {
  const [fullName, setFullName] = React.useState("");
  const [designation, setDesignation] = React.useState("");
  const [department, setDepartment] = React.useState("");
  const [phonesRaw, setPhonesRaw] = React.useState("");
  const [emailsRaw, setEmailsRaw] = React.useState("");
  const [isPrimary, setIsPrimary] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const phones = phonesRaw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const emails = emailsRaw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const res = await addCustomerContactAction({
      customerId,
      fullName,
      designation,
      department,
      phones,
      emails,
      isPrimary,
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    const nowIso = new Date().toISOString();
    const created: CustomerContactRow = {
      id: res.data.id,
      company_id: companyId,
      customer_id: customerId,
      full_name: fullName.trim(),
      designation: designation.trim() || null,
      department: department.trim() || null,
      phones,
      emails,
      is_primary: isPrimary,
      notes: null,
      created_at: nowIso,
      updated_at: nowIso,
      deleted_at: null,
    };
    setFullName("");
    setDesignation("");
    setDepartment("");
    setPhonesRaw("");
    setEmailsRaw("");
    setIsPrimary(false);
    onSaved(created);
  }

  return (
    <Dialog open={open} onClose={onClose} title="Add Customer Contact">
      <form onSubmit={handleSubmit} className="space-y-3">
        {error ? (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
            {error}
          </div>
        ) : null}
        <div>
          <label
            htmlFor="contact-full-name"
            className="mb-1 block text-xs font-medium"
          >
            Full Name *
          </label>
          <Input
            id="contact-full-name"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="contact-designation"
              className="mb-1 block text-xs font-medium"
            >
              Designation
            </label>
            <Input
              id="contact-designation"
              value={designation}
              onChange={(e) => setDesignation(e.target.value)}
            />
          </div>
          <div>
            <label
              htmlFor="contact-department"
              className="mb-1 block text-xs font-medium"
            >
              Department
            </label>
            <Input
              id="contact-department"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
            />
          </div>
        </div>
        <div>
          <label
            htmlFor="contact-phones"
            className="mb-1 block text-xs font-medium"
          >
            Phone Number(s) * (comma-separated for multiple)
          </label>
          <Input
            id="contact-phones"
            required
            value={phonesRaw}
            onChange={(e) => setPhonesRaw(e.target.value)}
            placeholder="+91 98200 11111, +91 98200 22222"
          />
        </div>
        <div>
          <label
            htmlFor="contact-emails"
            className="mb-1 block text-xs font-medium"
          >
            Email(s) (comma-separated for multiple)
          </label>
          <Input
            id="contact-emails"
            value={emailsRaw}
            onChange={(e) => setEmailsRaw(e.target.value)}
            placeholder="ops@company.com, owner@company.com"
          />
        </div>
        <label className="flex items-center gap-2 text-xs cursor-pointer">
          <input
            type="checkbox"
            checked={isPrimary}
            onChange={(e) => setIsPrimary(e.target.checked)}
          />
          Set as primary contact
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? "Adding..." : "Add Contact"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function LocationDialog({
  open,
  onClose,
  customerId,
  contacts,
  location,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  customerId: string;
  contacts: CustomerContactRow[];
  location: CustomerLocationRow | null;
  onSaved: (saved: CustomerLocationRow, mode: "create" | "edit") => void;
}) {
  const isEdit = Boolean(location);
  const [locationName, setLocationName] = React.useState(
    location?.location_name ?? ""
  );
  const [addressLine1, setAddressLine1] = React.useState(
    location?.address_line1 ?? ""
  );
  const [addressLine2, setAddressLine2] = React.useState(
    location?.address_line2 ?? ""
  );
  const [city, setCity] = React.useState(location?.city ?? "");
  const [state, setState] = React.useState(location?.state ?? "");
  const [postalCode, setPostalCode] = React.useState(
    location?.postal_code ?? ""
  );
  const [siteContactId, setSiteContactId] = React.useState(
    location?.site_contact_id ?? ""
  );
  const [isPrimary, setIsPrimary] = React.useState(
    location?.is_primary ?? false
  );
  const [pin, setPin] = React.useState<{
    lat: number | null;
    lng: number | null;
    geoSource: GeoSource | null;
  }>({
    lat: location?.lat ?? null,
    lng: location?.lng ?? null,
    geoSource: location?.geo_source ?? null,
  });
  const [geofenceRadiusM, setGeofenceRadiusM] = React.useState<number>(
    location?.geofence_radius_m ?? 150
  );
  const [pinValid, setPinValid] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!pinValid) {
      setError(
        "Fix the latitude, longitude, or geofence radius errors before saving."
      );
      return;
    }
    if ((pin.lat != null) !== (pin.lng != null)) {
      setError("Provide both latitude and longitude, or clear both.");
      return;
    }

    setSaving(true);
    setError(null);

    const payload = {
      customerId,
      locationName,
      addressLine1,
      addressLine2,
      city,
      state,
      postalCode,
      country: location?.country ?? "India",
      siteContactId: siteContactId || null,
      isPrimary,
      notes: location?.notes ?? "",
      lat: pin.lat,
      lng: pin.lng,
      geofenceRadiusM,
      geoSource: pin.lat != null && pin.lng != null ? pin.geoSource : null,
    };

    const res = location
      ? await updateCustomerLocationAction({
          ...payload,
          locationId: location.id,
        })
      : await addCustomerLocationAction(payload);

    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }

    onSaved(res.data.location, location ? "edit" : "create");
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={
        isEdit
          ? "Edit Business / Plant Location"
          : "Add Business / Plant Location"
      }
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        {error ? (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
            {error}
          </div>
        ) : null}
        <div>
          <label
            htmlFor="loc-name"
            className="mb-1 block text-xs font-medium"
          >
            Location / Unit Name *
          </label>
          <Input
            id="loc-name"
            required
            value={locationName}
            onChange={(e) => setLocationName(e.target.value)}
            placeholder="e.g., Unit 2 — Bhiwandi Print Plant"
          />
        </div>
        <div>
          <label
            htmlFor="loc-address1"
            className="mb-1 block text-xs font-medium"
          >
            Address Line 1 *
          </label>
          <Input
            id="loc-address1"
            required
            value={addressLine1}
            onChange={(e) => setAddressLine1(e.target.value)}
          />
        </div>
        <div>
          <label
            htmlFor="loc-address2"
            className="mb-1 block text-xs font-medium"
          >
            Address Line 2
          </label>
          <Input
            id="loc-address2"
            value={addressLine2}
            onChange={(e) => setAddressLine2(e.target.value)}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label
              htmlFor="loc-city"
              className="mb-1 block text-xs font-medium"
            >
              City *
            </label>
            <Input
              id="loc-city"
              required
              value={city}
              onChange={(e) => setCity(e.target.value)}
            />
          </div>
          <div>
            <label
              htmlFor="loc-state"
              className="mb-1 block text-xs font-medium"
            >
              State
            </label>
            <Input
              id="loc-state"
              value={state}
              onChange={(e) => setState(e.target.value)}
            />
          </div>
          <div>
            <label
              htmlFor="loc-postal"
              className="mb-1 block text-xs font-medium"
            >
              Postal Code
            </label>
            <Input
              id="loc-postal"
              value={postalCode}
              onChange={(e) => setPostalCode(e.target.value)}
            />
          </div>
        </div>
        <div>
          <label
            htmlFor="loc-site-contact"
            className="mb-1 block text-xs font-medium"
          >
            Site Contact
          </label>
          <Select
            id="loc-site-contact"
            value={siteContactId}
            onChange={(e) => setSiteContactId(e.target.value)}
          >
            <option value="">None</option>
            {contacts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.full_name}
              </option>
            ))}
          </Select>
        </div>

        <GeoPinInput
          label="Geofence Pin (Optional)"
          value={pin}
          onChange={setPin}
          radiusM={geofenceRadiusM}
          onRadiusChange={setGeofenceRadiusM}
          onValidityChange={setPinValid}
          showRadius={true}
        />

        <label className="flex items-center gap-2 text-xs cursor-pointer">
          <input
            type="checkbox"
            checked={isPrimary}
            onChange={(e) => setIsPrimary(e.target.checked)}
          />
          Set as primary site location
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving || !pinValid}>
            {saving
              ? isEdit
                ? "Saving..."
                : "Adding..."
              : isEdit
                ? "Save Location"
                : "Add Location"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

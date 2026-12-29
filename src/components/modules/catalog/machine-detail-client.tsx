"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Edit3,
  FileText,
  Link2,
  Package,
  Plus,
  Printer,
  QrCode,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import type {
  AmcContractRow,
  AttachmentRow,
  ProductCompatibilityRow,
  ProductRow,
  ServiceReportRow,
  ServiceTicketRow,
  ServiceVisitRow,
  VisitPartUsedRow,
} from "@/core/db/types";
import type { CommentWithAuthor } from "@/core/comments/comments-service";
import type { EmployeeDirectoryItem } from "@/modules/admin/service";
import { getWarrantyStatus } from "@/modules/catalog/schemas";
import type { MachineListItem, ProductListItem } from "@/modules/catalog/service";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { AttachmentsPanel } from "@/components/shared/attachments-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { MachineFormDialog } from "./machines-client";
import { MachineExportDialog } from "./machine-export-dialog";
import { encodeCode39 } from "@/lib/barcode";
import { formatDate } from "@/lib/utils";

interface Props {
  detail: {
    machine: MachineListItem & {
      customer: {
        id: string;
        business_name: string;
        customer_code: string;
        primary_phone: string | null;
      } | null;
      location: {
        id: string;
        location_name: string;
        address_line1: string;
        city: string;
        state: string | null;
      } | null;
      product: ProductRow | null;
      installation_engineer: {
        id: string;
        full_name: string;
        designation: string;
      } | null;
    };
    tickets: Array<
      ServiceTicketRow & {
        primary_engineer: { id: string; full_name: string } | null;
      }
    >;
    visits: Array<
      ServiceVisitRow & {
        lead_engineer: { id: string; full_name: string } | null;
        parts_used: VisitPartUsedRow[];
        reports: ServiceReportRow[];
      }
    >;
    partsReplaced: Array<
      VisitPartUsedRow & {
        visit_id: string;
        visit_date: string;
        ticket_id: string;
      }
    >;
    amcContracts: AmcContractRow[];
    attachments: Array<AttachmentRow & { signedUrl: string | null }>;
    comments: CommentWithAuthor[];
    kbArticles: Array<{
      id: string;
      article_code: string;
      title: string;
      article_type: string;
      error_code: string | null;
      summary: string | null;
    }>;
    compatibleProducts: Array<
      ProductCompatibilityRow & {
        compatible_product: {
          id: string;
          sku: string;
          name: string;
          product_type: string;
        } | null;
      }
    >;
  };
  machineProducts: ProductListItem[];
  customers: Array<{ id: string; business_name: string; customer_code: string }>;
  locations: Array<{
    id: string;
    customer_id: string;
    location_name: string;
    city: string;
  }>;
  employees: EmployeeDirectoryItem[];
  canEdit: boolean;
  canCreateTicket: boolean;
  canExport?: boolean;
  nowIso: string;
}

export function MachineDetailClient({
  detail,
  machineProducts,
  customers,
  locations,
  employees,
  canEdit,
  canCreateTicket,
  canExport = false,
  nowIso,
}: Props) {
  const router = useRouter();
  const [editOpen, setEditOpen] = React.useState(false);
  const [tagOpen, setTagOpen] = React.useState(false);
  const [exportOpen, setExportOpen] = React.useState(false);
  const {
    machine,
    tickets,
    visits,
    partsReplaced,
    attachments,
    kbArticles,
    compatibleProducts,
  } = detail;

  const installationTicket =
    tickets.find((t) =>
      ["installation", "commissioning"].includes(t.service_category_code)
    ) ?? null;
  const installationVisit = installationTicket
    ? visits.find((v) => v.ticket_id === installationTicket.id) ?? null
    : null;
  const installationReport =
    installationVisit && installationVisit.reports.length > 0
      ? installationVisit.reports[0]
      : null;

  const warranty = getWarrantyStatus(
    machine.warranty_end_date,
    new Date(nowIso)
  );
  const barcode = React.useMemo(
    () => encodeCode39(machine.serial_number || machine.machine_code),
    [machine.serial_number, machine.machine_code]
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${machine.machine_code} · ${machine.model_name}`}
        description={`${machine.brand || "Machine"} · Serial: ${
          machine.serial_number || "Unrecorded"
        } · Customer: ${machine.customer?.business_name ?? "—"}`}
        breadcrumbs={[
          { label: "Machine Registry", href: "/machines" },
          { label: machine.machine_code },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={machine.operational_status} />
            {canExport ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setExportOpen(true)}
              >
                <Download className="h-3.5 w-3.5" />
                Export Report
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setTagOpen(true)}
            >
              <QrCode className="h-3.5 w-3.5" />
              Asset Tag
            </Button>
            {canCreateTicket ? (
              <Link
                href={`/service/tickets?new=1&customerId=${machine.customer_id}`}
                className="inline-flex h-11 items-center gap-1.5 rounded-md bg-brand-primary px-3 text-xs font-medium text-white hover:bg-slate-800 sm:h-9"
              >
                <Plus className="h-3.5 w-3.5" />
                Log Service Ticket
              </Link>
            ) : null}
            {canEdit ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setEditOpen(true)}
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit Machine
              </Button>
            ) : null}
          </div>
        }
      />

      <MachineExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        recordCount={1}
        filters={{ machineId: machine.id }}
        title={`Export ${machine.machine_code} Installation Report`}
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ClipboardCheck className="h-4 w-4 text-brand-accent" />
            Installation &amp; Commissioning Report
          </CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            {installationVisit?.customer_confirmed ? (
              <Badge tone="emerald">
                <CheckCircle2 className="mr-1 h-3 w-3" />
                Customer Signed Off
              </Badge>
            ) : installationVisit ? (
              <StatusBadge status={installationVisit.visit_status} />
            ) : (
              <Badge tone="slate">
                {machine.installation_date ? "Registered" : "Pending Install"}
              </Badge>
            )}
            {installationVisit && installationReport ? (
              <a
                href={`/api/service/reports/${installationVisit.id}/pdf`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 items-center gap-1 rounded-md border border-border-default bg-surface px-2.5 text-xs font-medium text-brand-accent hover:bg-subtle"
              >
                <FileText className="h-3.5 w-3.5" />
                Field PDF ({installationReport.report_number})
              </a>
            ) : null}
          </div>
        </CardHeader>
        <CardContent className="space-y-3 text-xs">
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-md border border-border-default bg-canvas p-2.5">
              <p className="text-text-muted">Installation Date</p>
              <p className="mt-0.5 font-semibold text-text-primary">
                {machine.installation_date || "Not recorded"}
              </p>
            </div>
            <div className="rounded-md border border-border-default bg-canvas p-2.5">
              <p className="text-text-muted">Commissioning Engineer</p>
              <p className="mt-0.5 font-semibold text-text-primary">
                {installationVisit?.lead_engineer?.full_name ??
                  machine.installation_engineer?.full_name ??
                  "Unassigned"}
              </p>
            </div>
            <div className="rounded-md border border-border-default bg-canvas p-2.5">
              <p className="text-text-muted">Installation Ticket</p>
              {installationTicket ? (
                <Link
                  href={`/service/tickets?ticket=${installationTicket.id}`}
                  className="mt-0.5 block font-mono font-semibold text-brand-accent hover:underline"
                >
                  {installationTicket.ticket_number}
                </Link>
              ) : (
                <p className="mt-0.5 text-text-secondary">Direct registration</p>
              )}
            </div>
            <div className="rounded-md border border-border-default bg-canvas p-2.5">
              <p className="text-text-muted">Customer Sign-off / Files</p>
              <p className="mt-0.5 font-semibold text-text-primary">
                {installationVisit?.customer_acknowledged_by
                  ? `${installationVisit.customer_acknowledged_by}${
                      installationVisit.customer_rating
                        ? ` (${installationVisit.customer_rating}/5)`
                        : ""
                    }`
                  : `${attachments.length} uploaded file${attachments.length === 1 ? "" : "s"}`}
              </p>
            </div>
          </div>
          {installationVisit?.technical_findings ||
          installationVisit?.work_performed ||
          installationReport?.recommendations ? (
            <div className="space-y-1 rounded-md border border-border-default bg-canvas p-3 text-text-secondary">
              {installationVisit?.technical_findings ? (
                <p>
                  <strong className="text-text-primary">Findings:</strong>{" "}
                  {installationVisit.technical_findings}
                </p>
              ) : null}
              {installationVisit?.work_performed ? (
                <p>
                  <strong className="text-text-primary">Work Performed:</strong>{" "}
                  {installationVisit.work_performed}
                </p>
              ) : null}
              {installationReport?.recommendations ? (
                <p>
                  <strong className="text-text-primary">Recommendations:</strong>{" "}
                  {installationReport.recommendations}
                </p>
              ) : null}
            </div>
          ) : null}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* Ownership, Installation & Warranty */}
          <Card>
            <CardHeader>
              <CardTitle>Ownership, Installation &amp; Warranty</CardTitle>
              {warranty.status === "active" ? (
                <Badge tone="emerald">
                  <ShieldCheck className="mr-1 h-3 w-3" />
                  Under Warranty ({warranty.daysRemaining}d left)
                </Badge>
              ) : warranty.status === "expiring_soon" ? (
                <Badge tone="amber">
                  Expiring Soon ({warranty.daysRemaining}d)
                </Badge>
              ) : warranty.status === "expired" ? (
                <Badge tone="rose">Warranty Expired</Badge>
              ) : (
                <Badge tone="slate">No Warranty End Date</Badge>
              )}
            </CardHeader>
            <CardContent className="grid gap-4 text-xs sm:grid-cols-2">
              <div>
                <p className="text-text-muted">Customer Owner</p>
                <Link
                  href={`/customers/${machine.customer_id}`}
                  className="mt-0.5 block text-sm font-semibold text-brand-accent hover:underline"
                >
                  {machine.customer?.business_name ?? "Customer"}
                </Link>
                <p className="text-text-muted">
                  {machine.customer?.primary_phone || "—"}
                </p>
                {machine.customer?.primary_phone ? (
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    <a
                      href={`tel:${machine.customer.primary_phone}`}
                      className="inline-flex items-center rounded bg-subtle px-2 py-0.5 text-[11px] font-medium text-brand-accent hover:underline"
                    >
                      Call Customer
                    </a>
                    <a
                      href={`https://wa.me/${machine.customer.primary_phone.replace(/\D/g, "")}`}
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
                <p className="text-text-muted">Installation Location</p>
                <p className="mt-0.5 font-semibold text-text-primary">
                  {machine.location?.location_name ?? "Primary site"}
                </p>
                <p className="text-text-muted">
                  {machine.location
                    ? `${machine.location.address_line1}, ${machine.location.city}`
                    : "—"}
                </p>
                {machine.location ? (
                  <a
                    href={`https://maps.google.com/?q=${encodeURIComponent(
                      `${machine.location.address_line1}, ${machine.location.city}`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 inline-flex items-center rounded bg-subtle px-2 py-0.5 text-[11px] font-medium text-brand-accent hover:underline"
                  >
                    Open in Maps
                  </a>
                ) : null}
              </div>
              <div>
                <p className="text-text-muted">Catalogue Product Model</p>
                {machine.product ? (
                  <Link
                    href={`/catalog/${machine.product.id}`}
                    className="mt-0.5 block font-semibold text-brand-accent hover:underline"
                  >
                    {machine.product.sku} · {machine.product.name}
                  </Link>
                ) : (
                  <p className="mt-0.5 font-medium text-text-primary">
                    {machine.brand} {machine.model_name}
                  </p>
                )}
              </div>
              <div>
                <p className="text-text-muted">Installation Engineer</p>
                <p className="mt-0.5 font-semibold text-text-primary">
                  {machine.installation_engineer?.full_name ?? "Unassigned"}
                </p>
                <p className="text-text-muted">
                  Purchase: {machine.purchase_date || "—"} · Installed:{" "}
                  {machine.installation_date || "—"}
                </p>
              </div>
              <div>
                <p className="text-text-muted">Warranty Window</p>
                <p className="mt-0.5 font-medium text-text-primary">
                  {machine.warranty_start_date || "—"} to{" "}
                  {machine.warranty_end_date || "—"}
                </p>
              </div>
              <div>
                <p className="text-text-muted">Notes</p>
                <p className="mt-0.5 whitespace-pre-wrap text-text-secondary">
                  {machine.notes || "No machine notes recorded."}
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Service Tickets & Field Visits History */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Wrench className="h-4 w-4 text-text-muted" />
                Service Tickets &amp; Technical Findings ({tickets.length} tickets ·{" "}
                {visits.length} visits)
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {tickets.length === 0 ? (
                <p className="text-xs text-text-muted">
                  No service tickets recorded for this machine yet.
                </p>
              ) : (
                tickets.map((t) => {
                  const ticketVisits = visits.filter((v) => v.ticket_id === t.id);
                  return (
                    <div
                      key={t.id}
                      className="rounded-lg border border-border-default p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Link
                          href={`/service/tickets?ticket=${t.id}`}
                          className="font-mono font-semibold text-brand-accent hover:underline"
                        >
                          {t.ticket_number} ·{" "}
                          <span className="font-sans capitalize text-text-primary">
                            {t.service_category_code.replace(/_/g, " ")}
                          </span>
                        </Link>
                        <div className="flex items-center gap-2">
                          <Badge tone="slate">{t.priority}</Badge>
                          <StatusBadge status={t.status_code} />
                        </div>
                      </div>
                      <p className="mt-1.5 text-text-secondary">
                        {t.problem_description}
                      </p>
                      <p className="mt-1 text-[11px] text-text-muted">
                        Reported {formatDate(t.reported_at)} ·
                        Engineer: {t.primary_engineer?.full_name ?? "Unassigned"}
                      </p>

                      {ticketVisits.length > 0 ? (
                        <div className="mt-3 space-y-2 border-t border-border-default pt-2.5">
                          {ticketVisits.map((v) => (
                            <div
                              key={v.id}
                              className="rounded-md bg-canvas p-2.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-semibold text-text-primary">
                                  Visit #{v.visit_number} ·{" "}
                                  {v.lead_engineer?.full_name ?? "Engineer"} (
                                  {formatDate(v.scheduled_start_at)})
                                </span>
                                <div className="flex items-center gap-2">
                                  <StatusBadge status={v.visit_status} />
                                  {v.reports.length > 0 ? (
                                    <a
                                      href={`/api/service/reports/${v.id}/pdf`}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 rounded border border-border-default bg-surface px-2 py-0.5 text-[11px] font-medium text-brand-accent hover:bg-subtle"
                                    >
                                      <FileText className="h-3 w-3" />
                                      PDF Report
                                    </a>
                                  ) : null}
                                </div>
                              </div>
                              {v.diagnosis ? (
                                <p className="mt-1 text-text-secondary">
                                  <strong>Diagnosis:</strong> {v.diagnosis}
                                </p>
                              ) : null}
                              {v.technical_findings ? (
                                <p className="mt-0.5 text-text-secondary">
                                  <strong>Findings:</strong>{" "}
                                  {v.technical_findings}
                                </p>
                              ) : null}
                              {v.work_performed ? (
                                <p className="mt-0.5 text-text-secondary">
                                  <strong>Work Done:</strong> {v.work_performed}
                                </p>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>

          {/* Parts Replacement History */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Package className="h-4 w-4 text-text-muted" />
                Parts Replacement History ({partsReplaced.length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              {partsReplaced.length === 0 ? (
                <p className="text-xs text-text-muted">
                  No spare parts logged on service visits for this machine yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {/* Mobile Parts Cards */}
                  <div className="space-y-2 md:hidden">
                    {partsReplaced.map((p) => (
                      <div
                        key={p.id}
                        className="rounded-md border border-border-default bg-canvas p-3 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-medium text-text-primary">
                            {p.part_name}
                          </span>
                          <Badge tone="slate">Qty {p.quantity}</Badge>
                        </div>
                        <p className="mt-1 font-mono text-[11px] text-text-muted">
                          {p.part_number || "No part #"} · {formatDate(p.visit_date)}
                        </p>
                        {p.notes ? (
                          <p className="mt-1 text-text-secondary">{p.notes}</p>
                        ) : null}
                      </div>
                    ))}
                  </div>

                  {/* Desktop Table */}
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full text-left text-xs">
                    <thead className="border-b border-border-default text-text-muted">
                      <tr>
                        <th className="py-2 pr-3 font-medium">Part</th>
                        <th className="py-2 pr-3 font-medium">Part No.</th>
                        <th className="py-2 pr-3 font-medium">Qty</th>
                        <th className="py-2 pr-3 font-medium">Date</th>
                        <th className="py-2 font-medium">Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-default">
                      {partsReplaced.map((p) => (
                        <tr key={p.id}>
                          <td className="py-2 pr-3 font-medium text-text-primary">
                            {p.part_name}
                          </td>
                          <td className="py-2 pr-3 font-mono text-text-muted">
                            {p.part_number || "—"}
                          </td>
                          <td className="py-2 pr-3">{p.quantity}</td>
                          <td className="py-2 pr-3 text-text-muted">
                            {formatDate(p.visit_date)}
                          </td>
                          <td className="py-2 text-text-secondary">
                            {p.notes || "—"}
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

          <AttachmentsPanel
            entityType="machine"
            entityId={machine.id}
            attachments={attachments}
            canUpload={canEdit}
            canDelete={canEdit}
            title="Installation Reports, Photos & Machine Documents"
            description="Upload signed commissioning reports (PDF), installation site photos, and warranty documents."
          />
        </div>

        {/* Sidebar: AMC Contracts, Compatible Consumables & Relevant Manuals */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-text-muted" />
                AMC Contracts ({detail.amcContracts.length})
              </CardTitle>
              <Link
                href="/intelligence/amc"
                className="text-xs font-medium text-brand-accent hover:underline"
              >
                Manage
              </Link>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {detail.amcContracts.length === 0 ? (
                <p className="text-text-muted">
                  No AMC / Preventive Maintenance contract linked to this machine.
                </p>
              ) : (
                detail.amcContracts.map((amc) => (
                  <Link
                    key={amc.id}
                    href="/intelligence/amc"
                    className="block rounded-md border border-border-default p-2.5 hover:bg-subtle/60"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-text-primary">
                        {amc.contract_number}
                      </span>
                      <StatusBadge status={amc.status} />
                    </div>
                    <p className="mt-1 text-text-muted capitalize">
                      {amc.contract_type.replace(/_/g, " ")} ·{" "}
                      {amc.visits_used}/{amc.visits_included} PM visits
                    </p>
                    <p className="text-[11px] text-text-muted">
                      Ends: {amc.end_date} · Next PM: {amc.next_pm_due_date ?? "—"}
                    </p>
                  </Link>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Link2 className="h-4 w-4 text-text-muted" />
                Compatible Consumables &amp; Parts ({compatibleProducts.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {compatibleProducts.length === 0 ? (
                <p className="text-xs text-text-muted">
                  {machine.product
                    ? "Link consumables on the catalogue product page to show them here."
                    : "Assign a Catalogue Product Model to display compatible inks and parts."}
                </p>
              ) : (
                compatibleProducts.map((c) => (
                  <Link
                    key={c.id}
                    href={`/catalog/${c.compatible_product_id}`}
                    className="flex items-center justify-between gap-2 rounded-md border border-border-default p-2.5 text-xs hover:bg-subtle/60"
                  >
                    <div>
                      <p className="font-semibold text-text-primary">
                        {c.compatible_product?.name}
                      </p>
                      <p className="font-mono text-[11px] text-text-muted">
                        {c.compatible_product?.sku}
                      </p>
                    </div>
                    <Badge tone="slate">
                      {c.compatibility_type.replace(/_/g, " ")}
                    </Badge>
                  </Link>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-text-muted" />
                Manuals &amp; Troubleshooting ({kbArticles.length})
              </CardTitle>
              <Link
                href="/knowledge"
                className="text-xs font-medium text-brand-accent hover:underline"
              >
                All KB
              </Link>
            </CardHeader>
            <CardContent className="space-y-2">
              {kbArticles.length === 0 ? (
                <p className="text-xs text-text-muted">
                  No matching manuals or error-code articles yet.
                </p>
              ) : (
                kbArticles.map((kb) => (
                  <Link
                    key={kb.id}
                    href={`/knowledge/${kb.id}`}
                    className="block rounded-md border border-border-default p-2.5 text-xs hover:bg-subtle/60"
                  >
                    <p className="font-mono text-[11px] text-text-muted">
                      {kb.article_code} · {kb.article_type.replace(/_/g, " ")}
                    </p>
                    <p className="mt-0.5 font-semibold text-text-primary">
                      {kb.title}
                    </p>
                    {kb.error_code ? (
                      <p className="mt-0.5 font-mono text-[11px] text-amber-700">
                        Error: {kb.error_code}
                      </p>
                    ) : null}
                  </Link>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <MachineFormDialog
        open={editOpen}
        onClose={() => setEditOpen(false)}
        machineProducts={machineProducts}
        customers={customers}
        locations={locations}
        employees={employees}
        initialMachine={machine}
        onSaved={() => {
          setEditOpen(false);
          router.refresh();
        }}
      />

      <Dialog
        open={tagOpen}
        onClose={() => setTagOpen(false)}
        title="Printable Machine Asset Sticker"
        description="Attach this barcode sticker to the machine chassis for instant serial lookup."
      >
        <div className="space-y-4">
          <div className="rounded-lg border-2 border-dashed border-slate-300 bg-white p-5 text-slate-900 print:border-solid print:border-slate-900">
            <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-2.5">
              <div>
                <p className="text-[11px] font-medium text-text-muted">
                  Authorized Service Asset Tag
                </p>
                <p className="text-base font-bold text-slate-900">
                  {machine.brand ? `${machine.brand} ` : ""}
                  {machine.model_name}
                </p>
              </div>
              <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-xs font-bold text-white">
                {machine.machine_code}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <div>
                <p className="text-[10px] uppercase text-slate-500">Customer</p>
                <p className="font-semibold text-slate-900">
                  {machine.customer?.business_name ?? "Customer Account"}
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-slate-500">
                  Factory Serial
                </p>
                <p className="font-mono font-semibold text-slate-900">
                  {machine.serial_number || machine.machine_code}
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-slate-500">Location</p>
                <p className="text-slate-700">
                  {machine.location
                    ? `${machine.location.location_name}, ${machine.location.city}`
                    : "Primary Site"}
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-slate-500">
                  Warranty Valid Until
                </p>
                <p className="text-slate-700">
                  {machine.warranty_end_date ?? "Standard / AMC"}
                </p>
              </div>
            </div>

            <div className="mt-4 flex flex-col items-center rounded border border-slate-200 bg-slate-50 px-3 py-3">
              <svg
                viewBox={`0 0 ${barcode.totalWidth} 52`}
                className="h-12 w-full max-w-xs"
                role="img"
                aria-label={`Barcode for ${barcode.normalized}`}
              >
                {barcode.bars.map((bar, idx) => (
                  <rect
                    key={idx}
                    x={bar.x}
                    y={0}
                    width={bar.width}
                    height={52}
                    fill="#0f172a"
                  />
                ))}
              </svg>
              <p className="mt-1.5 font-mono text-[11px] font-semibold tracking-widest text-slate-800">
                *{barcode.normalized}*
              </p>
            </div>
          </div>

          <div className="flex justify-end gap-2 print:hidden">
            <Button variant="secondary" onClick={() => setTagOpen(false)}>
              Close
            </Button>
            <Button onClick={() => window.print()}>
              <Printer className="h-3.5 w-3.5" />
              Print Sticker
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}

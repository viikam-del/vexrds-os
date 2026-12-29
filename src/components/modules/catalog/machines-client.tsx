"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  Plus,
  Printer,
  Search,
  ShieldCheck,
} from "lucide-react";
import { createMachineAction, updateMachineAction } from "@/modules/catalog/actions";
import {
  getWarrantyStatus,
  MACHINE_STATUS_OPTIONS,
} from "@/modules/catalog/schemas";
import type {
  MachineListItem,
  ProductListItem,
} from "@/modules/catalog/service";
import type { EmployeeDirectoryItem } from "@/modules/admin/service";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import {
  FormAlert,
  FormField,
  FormFooter,
  FormSection,
} from "@/components/ui/form-layout";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { addYearsMinusOneDay } from "@/lib/form-presets";
import { MachineExportDialog } from "./machine-export-dialog";

interface Props {
  machines: MachineListItem[];
  machineProducts: ProductListItem[];
  customers: Array<{ id: string; business_name: string; customer_code: string }>;
  locations: Array<{
    id: string;
    customer_id: string;
    location_name: string;
    city: string;
  }>;
  employees: EmployeeDirectoryItem[];
  canCreate: boolean;
  canExport?: boolean;
  initialCreateOpen?: boolean;
  initialCustomerId?: string;
  initialProductId?: string;
  nowIso: string;
}

export function MachinesClient({
  machines,
  machineProducts,
  customers,
  locations,
  employees,
  canCreate,
  canExport = false,
  initialCreateOpen = false,
  initialCustomerId = "",
  initialProductId = "",
  nowIso,
}: Props) {
  const router = useRouter();
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [createOpen, setCreateOpen] = React.useState(initialCreateOpen);
  const [exportOpen, setExportOpen] = React.useState(false);
  const now = React.useMemo(() => new Date(nowIso), [nowIso]);

  const filtered = React.useMemo(() => {
    return machines.filter((m) => {
      if (statusFilter !== "all" && m.operational_status !== statusFilter) {
        return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const inst = m.installation_summary;
        const hit =
          m.machine_code.toLowerCase().includes(q) ||
          m.model_name.toLowerCase().includes(q) ||
          m.brand.toLowerCase().includes(q) ||
          (m.serial_number ?? "").toLowerCase().includes(q) ||
          (m.customer?.business_name ?? "").toLowerCase().includes(q) ||
          (inst?.installationTicketNumber ?? "").toLowerCase().includes(q) ||
          (inst?.installationReportNumber ?? "").toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [machines, statusFilter, search]);

  const activeCount = machines.filter(
    (m) => m.operational_status === "active"
  ).length;
  const repairCount = machines.filter(
    (m) => m.operational_status === "under_repair"
  ).length;
  const underWarrantyCount = machines.filter((m) => {
    const w = getWarrantyStatus(m.warranty_end_date, now);
    return w.status === "active" || w.status === "expiring_soon";
  }).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Machine Registry &amp; Installation Reports"
        description="Installed printing machinery by customer, serial number, commissioning reports, warranty window, and custom exports."
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Machine Registry" },
        ]}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link
              href="/catalog"
              className="inline-flex h-11 items-center gap-1.5 rounded-md border border-border-default bg-surface px-3 text-xs font-medium text-text-primary hover:bg-subtle sm:h-9"
            >
              Product Catalogue
            </Link>
            {canExport ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setExportOpen(true)}
              >
                <Download className="h-3.5 w-3.5" />
                Export Reports
              </Button>
            ) : null}
            {canCreate ? (
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                <Plus className="h-3.5 w-3.5" />
                Register Machine
              </Button>
            ) : null}
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="flex items-center justify-between">
            <div>
              <p className="text-xs text-text-muted">Registered Machines</p>
              <p className="mt-1 text-2xl font-semibold text-text-primary">
                {machines.length}
              </p>
            </div>
            <Printer className="h-5 w-5 text-text-muted" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center justify-between">
            <div>
              <p className="text-xs text-text-muted">Active In Field</p>
              <p className="mt-1 text-2xl font-semibold text-emerald-700">
                {activeCount}
              </p>
            </div>
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center justify-between">
            <div>
              <p className="text-xs text-text-muted">Under Repair</p>
              <p
                className={`mt-1 text-2xl font-semibold ${
                  repairCount > 0 ? "text-amber-700" : "text-text-primary"
                }`}
              >
                {repairCount}
              </p>
            </div>
            <AlertTriangle className="h-5 w-5 text-amber-600" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center justify-between">
            <div>
              <p className="text-xs text-text-muted">Under Warranty</p>
              <p className="mt-1 text-2xl font-semibold text-blue-700">
                {underWarrantyCount}
              </p>
            </div>
            <ShieldCheck className="h-5 w-5 text-blue-600" />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:min-w-[220px] sm:flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-text-muted" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search machine ID, serial number, customer, brand, or model..."
              className="pl-9"
            />
          </div>
          <div className="w-full sm:w-52">
            <Select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="all">All Operational Statuses</option>
              {MACHINE_STATUS_OPTIONS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </Select>
          </div>
        </CardContent>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Printer}
          title="No machines found"
          description="Register sold and installed printing machines with serial numbers, warranty dates, and installation engineer assignments."
          action={
            canCreate ? (
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                <Plus className="h-3.5 w-3.5" />
                Register Machine
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          {/* Mobile Machine Cards */}
          <div className="space-y-3 md:hidden">
            {filtered.map((m) => {
              const w = getWarrantyStatus(m.warranty_end_date, now);
              const inst = m.installation_summary;
              return (
                <div
                  key={m.id}
                  className="rounded-lg border border-border-default bg-surface p-4 text-xs shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <Link
                        href={`/machines/${m.id}`}
                        className="font-mono text-sm font-semibold text-brand-accent hover:underline"
                      >
                        {m.machine_code}
                      </Link>
                      <p className="mt-0.5 font-medium text-text-primary">
                        {m.brand ? `${m.brand} ` : ""}
                        {m.model_name}
                      </p>
                      <p className="font-mono text-[11px] text-text-muted">
                        SN: {m.serial_number || "Not recorded"}
                      </p>
                    </div>
                    <StatusBadge status={m.operational_status} />
                  </div>
                  <div className="mt-2.5 space-y-1 text-text-secondary">
                    <Link
                      href={`/customers/${m.customer_id}`}
                      className="block font-medium text-text-primary hover:underline"
                    >
                      {m.customer?.business_name ?? "Customer"}
                    </Link>
                    {m.location ? (
                      <p className="text-text-muted">
                        {m.location.location_name}, {m.location.city}
                      </p>
                    ) : null}
                  </div>
                  <div className="mt-2.5 rounded-md border border-border-default bg-canvas px-2.5 py-2 text-[11px]">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="font-medium text-text-primary">
                        {inst?.installationReportNumber
                          ? `Report ${inst.installationReportNumber}`
                          : inst?.installationTicketNumber
                            ? `Ticket ${inst.installationTicketNumber}`
                            : m.installation_date
                              ? "Registered Installation"
                              : "Pending Installation"}
                      </span>
                      {inst?.customerConfirmed ? (
                        <Badge tone="emerald">Signed</Badge>
                      ) : inst?.installationVisitStatus ? (
                        <StatusBadge status={inst.installationVisitStatus} />
                      ) : null}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-text-muted">
                      <span>
                        {m.installation_engineer?.full_name
                          ? `Eng: ${m.installation_engineer.full_name}`
                          : "Unassigned"}
                        {inst?.attachmentsCount
                          ? ` · ${inst.attachmentsCount} file${inst.attachmentsCount > 1 ? "s" : ""}`
                          : ""}
                      </span>
                      {inst?.installationVisitId && inst?.installationReportId ? (
                        <a
                          href={`/api/service/reports/${inst.installationVisitId}/pdf`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-brand-accent hover:underline"
                        >
                          <FileText className="h-3 w-3" />
                          PDF
                        </a>
                      ) : null}
                    </div>
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-border-default pt-2.5">
                    <span className="text-text-muted">
                      Installed: {m.installation_date || "—"}
                    </span>
                    {w.status === "active" ? (
                      <Badge tone="emerald">
                        Valid ({w.daysRemaining}d left)
                      </Badge>
                    ) : w.status === "expiring_soon" ? (
                      <Badge tone="amber">
                        Expiring ({w.daysRemaining}d)
                      </Badge>
                    ) : w.status === "expired" ? (
                      <Badge tone="rose">Expired</Badge>
                    ) : (
                      <Badge tone="slate">Unrecorded</Badge>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden overflow-x-auto rounded-lg border border-border-default bg-surface md:block">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border-default bg-subtle/60 text-text-secondary">
                <tr>
                  <th className="px-4 py-3 font-medium">Machine ID / Serial</th>
                  <th className="px-4 py-3 font-medium">Model &amp; Brand</th>
                  <th className="px-4 py-3 font-medium">Customer &amp; Site</th>
                  <th className="px-4 py-3 font-medium">Installation Report</th>
                  <th className="px-4 py-3 font-medium">Warranty</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-default">
                {filtered.map((m) => {
                  const w = getWarrantyStatus(m.warranty_end_date, now);
                  const inst = m.installation_summary;
                  return (
                    <tr key={m.id} className="hover:bg-subtle/40">
                      <td className="px-4 py-3">
                        <Link
                          href={`/machines/${m.id}`}
                          className="font-mono font-semibold text-brand-accent hover:underline"
                        >
                          {m.machine_code}
                        </Link>
                        <p className="mt-0.5 font-mono text-[11px] text-text-muted">
                          SN: {m.serial_number || "Not recorded"}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-text-primary">
                          {m.model_name}
                        </p>
                        <p className="text-text-muted">{m.brand || "—"}</p>
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          href={`/customers/${m.customer_id}`}
                          className="font-medium text-text-primary hover:underline"
                        >
                          {m.customer?.business_name ?? "Customer"}
                        </Link>
                        {m.location ? (
                          <p className="text-text-muted">
                            {m.location.location_name}, {m.location.city}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-text-secondary">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium text-text-primary">
                            {m.installation_date || "Pending"}
                          </span>
                          {inst?.customerConfirmed ? (
                            <Badge tone="emerald">Signed</Badge>
                          ) : null}
                          {inst?.installationVisitId && inst?.installationReportId ? (
                            <a
                              href={`/api/service/reports/${inst.installationVisitId}/pdf`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded border border-border-default bg-canvas px-1.5 py-0.5 text-[11px] font-medium text-brand-accent hover:bg-subtle"
                            >
                              <FileText className="h-3 w-3" />
                              {inst.installationReportNumber || "PDF"}
                            </a>
                          ) : inst?.installationTicketNumber ? (
                            <Link
                              href={`/service/tickets?ticket=${inst.installationTicketId}`}
                              className="font-mono text-[11px] text-brand-accent hover:underline"
                            >
                              {inst.installationTicketNumber}
                            </Link>
                          ) : null}
                        </div>
                        <p className="mt-0.5 text-[11px] text-text-muted">
                          {m.installation_engineer
                            ? `By ${m.installation_engineer.full_name}`
                            : "Unassigned"}
                          {inst?.attachmentsCount
                            ? ` · ${inst.attachmentsCount} file${inst.attachmentsCount > 1 ? "s" : ""}`
                            : ""}
                          {inst?.totalTickets
                            ? ` · ${inst.totalTickets} ticket${inst.totalTickets > 1 ? "s" : ""}`
                            : ""}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        {w.status === "active" ? (
                          <Badge tone="emerald">
                            Valid ({w.daysRemaining}d left)
                          </Badge>
                        ) : w.status === "expiring_soon" ? (
                          <Badge tone="amber">
                            Expiring ({w.daysRemaining}d)
                          </Badge>
                        ) : w.status === "expired" ? (
                          <Badge tone="rose">Expired</Badge>
                        ) : (
                          <Badge tone="slate">Unrecorded</Badge>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={m.operational_status} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <MachineFormDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        machineProducts={machineProducts}
        customers={customers}
        locations={locations}
        employees={employees}
        initialCustomerId={initialCustomerId}
        onSaved={(id) => {
          setCreateOpen(false);
          router.push(`/machines/${id}`);
          router.refresh();
        }}
      />

      <MachineExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        recordCount={filtered.length}
        filters={{
          q: search,
          status: statusFilter,
          customerId: initialCustomerId || undefined,
          productId: initialProductId || undefined,
        }}
      />
    </div>
  );
}

export function MachineFormDialog({
  open,
  onClose,
  machineProducts,
  customers,
  locations,
  employees,
  initialCustomerId = "",
  initialMachine,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  machineProducts: ProductListItem[];
  customers: Array<{ id: string; business_name: string; customer_code: string }>;
  locations: Array<{
    id: string;
    customer_id: string;
    location_name: string;
    city: string;
  }>;
  employees: EmployeeDirectoryItem[];
  initialCustomerId?: string;
  initialMachine?: MachineListItem | null;
  onSaved: (id: string) => void;
}) {
  const [customerId, setCustomerId] = React.useState(
    initialMachine?.customer_id || initialCustomerId || customers[0]?.id || ""
  );
  const [customerLocationId, setCustomerLocationId] = React.useState(
    initialMachine?.customer_location_id ?? ""
  );
  const [productId, setProductId] = React.useState(
    initialMachine?.product_id ?? ""
  );
  const [brand, setBrand] = React.useState(initialMachine?.brand ?? "");
  const [modelName, setModelName] = React.useState(
    initialMachine?.model_name ?? ""
  );
  const [serialNumber, setSerialNumber] = React.useState(
    initialMachine?.serial_number ?? ""
  );
  const [purchaseDate, setPurchaseDate] = React.useState(
    initialMachine?.purchase_date ?? ""
  );
  const [installationDate, setInstallationDate] = React.useState(
    initialMachine?.installation_date ?? ""
  );
  const [warrantyStartDate, setWarrantyStartDate] = React.useState(
    initialMachine?.warranty_start_date ?? ""
  );
  const [warrantyEndDate, setWarrantyEndDate] = React.useState(
    initialMachine?.warranty_end_date ?? ""
  );
  const [installationEngineerId, setInstallationEngineerId] = React.useState(
    initialMachine?.installation_engineer_id ?? ""
  );
  const [operationalStatus, setOperationalStatus] = React.useState<string>(
    initialMachine?.operational_status ?? "active"
  );
  const [notes, setNotes] = React.useState(initialMachine?.notes ?? "");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const customerLocations = locations.filter((l) => l.customer_id === customerId);

  function handleSelectProduct(pid: string) {
    setProductId(pid);
    const prod = machineProducts.find((p) => p.id === pid);
    if (prod) {
      if (!brand) setBrand(prod.brand);
      if (!modelName) setModelName(prod.model || prod.name);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);

    const payload = {
      ...(initialMachine ? { id: initialMachine.id } : {}),
      customerId,
      customerLocationId: customerLocationId || null,
      productId: productId || null,
      brand,
      modelName,
      serialNumber,
      purchaseDate,
      installationDate,
      warrantyStartDate,
      warrantyEndDate,
      installationEngineerId: installationEngineerId || null,
      operationalStatus,
      notes,
    };

    const res = initialMachine
      ? await updateMachineAction(payload)
      : await createMachineAction(payload);

    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onSaved(res.data.id);
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={initialMachine ? `Edit ${initialMachine.machine_code}` : "Register Installed Machine"}
      description="Link a serialized machine instance to a customer account, location, and warranty schedule."
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <FormAlert message={error} />

        <FormSection title="1. Customer & Factory Site">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Customer" required>
              <Select
                value={customerId}
                onChange={(e) => {
                  setCustomerId(e.target.value);
                  setCustomerLocationId("");
                }}
                disabled={Boolean(initialMachine)}
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.business_name} ({c.customer_code})
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Installation Location">
              <Select
                value={customerLocationId}
                onChange={(e) => setCustomerLocationId(e.target.value)}
              >
                <option value="">Default / Unspecified</option>
                {customerLocations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.location_name} ({l.city})
                  </option>
                ))}
              </Select>
            </FormField>
          </div>
        </FormSection>

        <FormSection title="2. Machine Asset & Serial">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Catalogue Product Model">
              <Select
                value={productId}
                onChange={(e) => handleSelectProduct(e.target.value)}
              >
                <option value="">Custom / Non-catalogue Model</option>
                {machineProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.sku} · {p.name}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Factory Serial Number">
              <Input
                value={serialNumber}
                onChange={(e) => setSerialNumber(e.target.value)}
                placeholder="Unique chassis serial number"
              />
            </FormField>
            <FormField label="Brand">
              <Input
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="e.g., Mimaki / VEXRDS"
              />
            </FormField>
            <FormField label="Model Name" required>
              <Input
                value={modelName}
                onChange={(e) => setModelName(e.target.value)}
                placeholder="e.g., VEX-DTF-600 Pro"
                required
              />
            </FormField>
            <FormField label="Installation Engineer">
              <Select
                value={installationEngineerId}
                onChange={(e) => setInstallationEngineerId(e.target.value)}
              >
                <option value="">Not assigned</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.full_name} ({emp.designation})
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Operational Status">
              <Select
                value={operationalStatus}
                onChange={(e) => setOperationalStatus(e.target.value)}
              >
                {MACHINE_STATUS_OPTIONS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>
        </FormSection>

        <FormSection
          title="3. Purchase, Installation & Warranty"
          rightSlot={
            <button
              type="button"
              onClick={() => {
                const start =
                  installationDate ||
                  purchaseDate ||
                  new Date().toISOString().slice(0, 10);
                setWarrantyStartDate(start);
                setWarrantyEndDate(addYearsMinusOneDay(start, 1));
              }}
              className="min-h-8 rounded border border-border-default bg-surface px-2.5 py-1 text-[11px] font-medium text-brand-accent hover:bg-subtle cursor-pointer"
            >
              + Set 1-Yr Warranty from Install
            </button>
          }
        >
          <div className="grid gap-3 sm:grid-cols-4">
            <FormField label="Purchase Date">
              <Input
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
              />
            </FormField>
            <FormField label="Installation Date">
              <Input
                type="date"
                value={installationDate}
                onChange={(e) => setInstallationDate(e.target.value)}
              />
            </FormField>
            <FormField label="Warranty Start">
              <Input
                type="date"
                value={warrantyStartDate}
                onChange={(e) => setWarrantyStartDate(e.target.value)}
              />
            </FormField>
            <FormField label="Warranty End">
              <Input
                type="date"
                value={warrantyEndDate}
                onChange={(e) => setWarrantyEndDate(e.target.value)}
              />
            </FormField>
          </div>
          <FormField label="Commissioning & Machine Notes">
            <Textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Stabilizer voltage readings, RIP dongle ID, printhead serials, or ink set installed..."
            />
          </FormField>
        </FormSection>

        <FormFooter
          onCancel={onClose}
          saving={saving}
          submitLabel={initialMachine ? "Save Machine" : "Register Machine"}
        />
      </form>
    </Dialog>
  );
}

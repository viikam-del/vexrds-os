"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Building2,
  Download,
  ExternalLink,
  Plus,
  Search,
} from "lucide-react";
import type { SystemConfigRow } from "@/core/db/types";
import type { EmployeeDirectoryItem } from "@/modules/admin/service";
import type { DuplicateMatch } from "@/modules/customers/duplicate-check";
import type { CustomerListItem } from "@/modules/customers/service";
import {
  checkDuplicatesAction,
  createCustomerAction,
} from "@/modules/customers/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatDate } from "@/lib/utils";

interface Props {
  customers: CustomerListItem[];
  categories: SystemConfigRow[];
  employees: EmployeeDirectoryItem[];
  canCreate: boolean;
  canExport: boolean;
  openNewOnLoad?: boolean;
}

export function CustomersDirectoryClient({
  customers,
  categories,
  employees,
  canCreate,
  canExport,
  openNewOnLoad = false,
}: Props) {
  const router = useRouter();
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [categoryFilter, setCategoryFilter] = React.useState("all");
  const [createOpen, setCreateOpen] = React.useState(openNewOnLoad);

  const categoryLabels = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) map.set(c.code, c.label);
    return map;
  }, [categories]);

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (statusFilter !== "all" && c.status !== statusFilter) return false;
      if (categoryFilter !== "all" && c.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        c.business_name.toLowerCase().includes(q) ||
        c.customer_code.toLowerCase().includes(q) ||
        (c.primary_phone ?? "").toLowerCase().includes(q) ||
        (c.primary_email ?? "").toLowerCase().includes(q)
      );
    });
  }, [customers, search, statusFilter, categoryFilter]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-text-muted" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search business, code, phone..."
              className="pl-9"
            />
          </div>
          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full sm:w-36"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="prospect">Prospect</option>
            <option value="inactive">Inactive</option>
          </Select>
          <Select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full sm:w-48"
          >
            <option value="all">All Categories</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.code}>
                {cat.label}
              </option>
            ))}
          </Select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canExport ? (
            <a
              href="/api/customers/export"
              className="inline-flex h-11 items-center gap-1.5 rounded-md border border-border-default bg-surface px-3 text-xs font-medium text-text-primary hover:bg-subtle sm:h-9"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </a>
          ) : null}
          {canCreate ? (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              New Customer
            </Button>
          ) : null}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No customers found"
          description={
            customers.length === 0
              ? "Add your first printing machinery or consumables customer to establish your central Customer 360 directory."
              : "No customers match your current search or filters."
          }
          action={
            canCreate && customers.length === 0 ? (
              <Button onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" />
                Add Customer
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          {/* Mobile Card List */}
          <div className="space-y-3 md:hidden">
            {filtered.map((customer) => (
              <div
                key={customer.id}
                className="rounded-lg border border-border-default bg-surface p-4 text-xs shadow-2xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <Link
                    href={`/customers/${customer.id}`}
                    className="text-sm font-semibold text-brand-accent hover:underline"
                  >
                    {customer.business_name}
                  </Link>
                  <StatusBadge status={customer.status} />
                </div>
                <p className="mt-0.5 font-mono text-text-muted">
                  {customer.customer_code} ·{" "}
                  <span className="font-sans">
                    {categoryLabels.get(customer.category) ?? customer.category}
                  </span>
                </p>
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-border-default pt-2.5">
                  <div>
                    <p className="text-text-secondary">
                      RM: {customer.relationship_manager?.full_name ?? "Unassigned"}
                    </p>
                    {customer.primary_phone ? (
                      <a
                        href={`tel:${customer.primary_phone}`}
                        className="mt-0.5 inline-block font-medium text-brand-accent"
                      >
                        {customer.primary_phone}
                      </a>
                    ) : null}
                  </div>
                  <Link
                    href={`/customers/${customer.id}`}
                    className="inline-flex h-9 items-center rounded-md border border-border-default bg-canvas px-3 font-medium text-text-primary hover:bg-subtle"
                  >
                    Open 360 →
                  </Link>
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
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Primary Contact</th>
                  <th className="px-4 py-3">Relationship Manager</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-default">
                {filtered.map((customer) => (
                  <tr key={customer.id} className="hover:bg-canvas/70">
                    <td className="px-4 py-3">
                      <Link
                        href={`/customers/${customer.id}`}
                        className="font-medium text-text-primary hover:text-brand-accent"
                      >
                        {customer.business_name}
                      </Link>
                      <p className="font-mono text-xs text-text-muted">
                        {customer.customer_code}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-text-secondary">
                      {categoryLabels.get(customer.category) ?? customer.category}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="text-text-primary">
                        {customer.primary_phone || "—"}
                      </p>
                      <p className="text-text-muted">
                        {customer.primary_email || ""}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-text-secondary">
                      {customer.relationship_manager?.full_name ?? "Unassigned"}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={customer.status} />
                    </td>
                    <td className="px-4 py-3 text-right text-xs text-text-muted">
                      {formatDate(customer.updated_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </div>
        </div>
      )}

      <CreateCustomerDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        categories={categories}
        employees={employees}
        onCreated={(id) => {
          setCreateOpen(false);
          router.push(`/customers/${id}`);
          router.refresh();
        }}
      />
    </div>
  );
}

function CreateCustomerDialog({
  open,
  onClose,
  categories,
  employees,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  categories: SystemConfigRow[];
  employees: EmployeeDirectoryItem[];
  onCreated: (customerId: string) => void;
}) {
  const defaultCategory =
    categories.find((c) => c.is_default)?.code ??
    categories[0]?.code ??
    "commercial_print";

  const [businessName, setBusinessName] = React.useState("");
  const [category, setCategory] = React.useState(defaultCategory);
  const [status, setStatus] = React.useState<"active" | "prospect">("active");
  const [relationshipManagerId, setRelationshipManagerId] = React.useState("");
  const [primaryPhone, setPrimaryPhone] = React.useState("");
  const [primaryEmail, setPrimaryEmail] = React.useState("");
  const [primaryContactName, setPrimaryContactName] = React.useState("");
  const [primaryContactDesignation, setPrimaryContactDesignation] =
    React.useState("");
  const [city, setCity] = React.useState("");
  const [addressLine1, setAddressLine1] = React.useState("");
  const [gstTaxId, setGstTaxId] = React.useState("");
  const [notes, setNotes] = React.useState("");

  const [duplicates, setDuplicates] = React.useState<DuplicateMatch[]>([]);
  const [confirmNotDuplicate, setConfirmNotDuplicate] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    const hasEnoughInput =
      businessName.trim().length >= 3 ||
      primaryPhone.trim().length >= 7 ||
      Boolean(primaryEmail.trim());

    const timer = setTimeout(async () => {
      if (!hasEnoughInput) {
        setDuplicates([]);
        setConfirmNotDuplicate(false);
        return;
      }
      const res = await checkDuplicatesAction({
        businessName,
        primaryPhone,
        primaryEmail,
      });
      if (res.ok) {
        setDuplicates(res.data);
        if (res.data.length === 0) setConfirmNotDuplicate(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [open, businessName, primaryPhone, primaryEmail]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);

    const res = await createCustomerAction({
      businessName,
      category,
      status,
      relationshipManagerId: relationshipManagerId || null,
      primaryPhone,
      primaryEmail,
      gstTaxId,
      primaryContactName,
      primaryContactDesignation,
      billingAddress:
        addressLine1 || city
          ? { line1: addressLine1, city, country: "India" }
          : undefined,
      notes,
      confirmNotDuplicate,
    });

    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      if (
        res.code === "DUPLICATE_FOUND" &&
        res.details &&
        typeof res.details === "object" &&
        "matches" in res.details
      ) {
        setDuplicates((res.details as { matches: DuplicateMatch[] }).matches);
      }
      return;
    }

    onCreated(res.data.id);
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New Customer"
      description="Automatic duplicate detection checks business name, phone, and email before creating."
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error ? (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
            {error}
          </div>
        ) : null}

        {duplicates.length > 0 ? (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200">
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="h-4 w-4 text-amber-700 dark:text-amber-400" />
              Potential Duplicate Customer Detected
            </div>
            <div className="mt-2 space-y-1.5">
              {duplicates.map((m) => (
                <div
                  key={m.customerId}
                  className="flex items-center justify-between rounded bg-white/80 px-2.5 py-1.5 dark:bg-surface/80"
                >
                  <div>
                    <span className="font-semibold">{m.businessName}</span>{" "}
                    <span className="font-mono text-[11px] text-text-muted">
                      ({m.customerCode})
                    </span>
                    <span className="ml-2 text-[11px] text-amber-800 dark:text-amber-300">
                      Matched on: {m.reasons.join(", ")}
                    </span>
                  </div>
                  <Link
                    href={`/customers/${m.customerId}`}
                    className="inline-flex items-center gap-1 font-medium text-brand-accent hover:underline"
                  >
                    Open Record
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                </div>
              ))}
            </div>
            <label className="mt-2.5 flex items-center gap-2 font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={confirmNotDuplicate}
                onChange={(e) => setConfirmNotDuplicate(e.target.checked)}
              />
              I verified these are different businesses — create as a distinct customer
            </label>
          </div>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-text-primary">
              Business / Company Name *
            </label>
            <Input
              required
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              placeholder="e.g., Apex Digital Prints Pvt Ltd"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-text-primary">
              Category *
            </label>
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
            <label className="mb-1 block text-xs font-medium text-text-primary">
              Status
            </label>
            <Select
              value={status}
              onChange={(e) =>
                setStatus(e.target.value as "active" | "prospect")
              }
            >
              <option value="active">Active Customer</option>
              <option value="prospect">Prospect</option>
            </Select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-text-primary">
              Primary Phone
            </label>
            <Input
              value={primaryPhone}
              onChange={(e) => setPrimaryPhone(e.target.value)}
              placeholder="+91 98..."
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-text-primary">
              Primary Email
            </label>
            <Input
              type="email"
              value={primaryEmail}
              onChange={(e) => setPrimaryEmail(e.target.value)}
              placeholder="accounts@customer.com"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-text-primary">
              Primary Contact Person
            </label>
            <Input
              value={primaryContactName}
              onChange={(e) => setPrimaryContactName(e.target.value)}
              placeholder="e.g., Rajesh Sharma"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-text-primary">
              Contact Role / Designation
            </label>
            <Input
              value={primaryContactDesignation}
              onChange={(e) => setPrimaryContactDesignation(e.target.value)}
              placeholder="e.g., Production Head"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-text-primary">
              Relationship Manager
            </label>
            <Select
              value={relationshipManagerId}
              onChange={(e) => setRelationshipManagerId(e.target.value)}
            >
              <option value="">Unassigned</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.full_name} ({e.designation})
                </option>
              ))}
            </Select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-text-primary">
              GST / Tax ID
            </label>
            <Input
              value={gstTaxId}
              onChange={(e) => setGstTaxId(e.target.value)}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-text-primary">
              Primary Site Address
            </label>
            <Input
              value={addressLine1}
              onChange={(e) => setAddressLine1(e.target.value)}
              placeholder="Street / Industrial Estate"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-text-primary">
              City
            </label>
            <Input
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="e.g., Surat"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-text-primary">
              Notes
            </label>
            <Textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Machine fleet overview, special terms, or site access notes..."
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={saving || (duplicates.length > 0 && !confirmNotDuplicate)}
          >
            {saving ? "Creating..." : "Create Customer"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

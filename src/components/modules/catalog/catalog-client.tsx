"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Box, Layers, Plus, Printer, Search, Wrench } from "lucide-react";
import type { SystemConfigRow } from "@/core/db/types";
import {
  createProductAction,
} from "@/modules/catalog/actions";
import { PRODUCT_TYPE_OPTIONS } from "@/modules/catalog/schemas";
import type { ProductListItem } from "@/modules/catalog/service";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

interface Props {
  products: ProductListItem[];
  categories: SystemConfigRow[];
  canCreate: boolean;
  initialCreateOpen?: boolean;
}

const TYPE_TONE: Record<string, "blue" | "emerald" | "amber" | "slate"> = {
  machine: "blue",
  consumable: "emerald",
  spare_part: "amber",
  accessory: "slate",
};

export function CatalogClient({
  products,
  categories,
  canCreate,
  initialCreateOpen = false,
}: Props) {
  const router = useRouter();
  const [search, setSearch] = React.useState("");
  const [typeFilter, setTypeFilter] = React.useState("all");
  const [categoryFilter, setCategoryFilter] = React.useState("all");
  const [createOpen, setCreateOpen] = React.useState(initialCreateOpen);

  const categoryLabel = React.useCallback(
    (code: string) => categories.find((c) => c.code === code)?.label ?? code,
    [categories]
  );

  const filtered = React.useMemo(() => {
    return products.filter((p) => {
      if (typeFilter !== "all" && p.product_type !== typeFilter) return false;
      if (categoryFilter !== "all" && p.category_code !== categoryFilter) {
        return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hit =
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.brand.toLowerCase().includes(q) ||
          p.model.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [products, typeFilter, categoryFilter, search]);

  const machinesCount = products.filter((p) => p.product_type === "machine").length;
  const consumablesCount = products.filter(
    (p) => p.product_type === "consumable"
  ).length;
  const partsCount = products.filter(
    (p) => p.product_type === "spare_part" || p.product_type === "accessory"
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Product Catalogue"
        description="Industrial printing machinery models, consumables, spare parts, and compatibility specifications."
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Product Catalogue" },
        ]}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link
              href="/machines"
              className="inline-flex h-11 items-center gap-1.5 rounded-md border border-border-default bg-surface px-3 text-xs font-medium text-text-primary hover:bg-subtle sm:h-9"
            >
              <Printer className="h-3.5 w-3.5" />
              Machine Registry
            </Link>
            {canCreate ? (
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                <Plus className="h-3.5 w-3.5" />
                Add Product
              </Button>
            ) : null}
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="flex items-center justify-between">
            <div>
              <p className="text-xs text-text-muted">Total Catalog Items</p>
              <p className="mt-1 text-2xl font-semibold text-text-primary">
                {products.length}
              </p>
            </div>
            <Box className="h-5 w-5 text-text-muted" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center justify-between">
            <div>
              <p className="text-xs text-text-muted">Printer Models</p>
              <p className="mt-1 text-2xl font-semibold text-blue-700">
                {machinesCount}
              </p>
            </div>
            <Printer className="h-5 w-5 text-blue-600" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center justify-between">
            <div>
              <p className="text-xs text-text-muted">Consumables</p>
              <p className="mt-1 text-2xl font-semibold text-emerald-700">
                {consumablesCount}
              </p>
            </div>
            <Layers className="h-5 w-5 text-emerald-600" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center justify-between">
            <div>
              <p className="text-xs text-text-muted">Spare Parts &amp; Accessories</p>
              <p className="mt-1 text-2xl font-semibold text-amber-700">
                {partsCount}
              </p>
            </div>
            <Wrench className="h-5 w-5 text-amber-600" />
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:min-w-[220px] sm:flex-1">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-text-muted sm:top-2.5" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search SKU, product name, brand, or model..."
              className="pl-9"
            />
          </div>
          <div className="w-full sm:w-44">
            <Select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
            >
              <option value="all">All Product Types</option>
              {PRODUCT_TYPE_OPTIONS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </Select>
          </div>
          <div className="w-full sm:w-48">
            <Select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="all">All Categories</option>
              {categories.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </Select>
          </div>
        </CardContent>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Box}
          title="No products match your filters"
          description="Add industrial printers, DTF/UV/Sublimation inks, printheads, dampers, and spare parts to your central catalogue."
          action={
            canCreate ? (
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                <Plus className="h-3.5 w-3.5" />
                Add Product
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((p) => (
            <Link key={p.id} href={`/catalog/${p.id}`} className="group">
              <Card className="h-full transition-colors group-hover:border-border-strong">
                <CardContent className="flex h-full flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-mono text-xs font-medium text-text-muted">
                        {p.sku}
                      </span>
                      <Badge tone={TYPE_TONE[p.product_type] ?? "slate"}>
                        {p.product_type.replace(/_/g, " ")}
                      </Badge>
                    </div>
                    <h3 className="mt-1.5 text-sm font-semibold text-text-primary group-hover:text-brand-accent">
                      {p.name}
                    </h3>
                    <p className="mt-0.5 text-xs text-text-secondary">
                      {[p.brand, p.model].filter(Boolean).join(" · ") ||
                        categoryLabel(p.category_code)}
                    </p>
                    {p.description ? (
                      <p className="mt-2 line-clamp-2 text-xs text-text-muted">
                        {p.description}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-default pt-2.5 text-[11px] text-text-muted">
                    <span>{categoryLabel(p.category_code)}</span>
                    <div className="flex items-center gap-2">
                      <Badge
                        tone={
                          Number(p.stock_qty ?? 0) <= 0
                            ? "rose"
                            : Number(p.stock_qty ?? 0) <= Number(p.reorder_level ?? 0)
                              ? "amber"
                              : "emerald"
                        }
                      >
                        Stock: {p.stock_qty ?? 0} {p.unit_of_measure ?? "pcs"}
                      </Badge>
                      {p.product_type === "machine" ? (
                        <span>{p.machines_count ?? 0} installed</span>
                      ) : null}
                      <span>{p.compatible_count ?? 0} compat</span>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}

      <ProductFormDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        categories={categories}
        onSaved={(id) => {
          setCreateOpen(false);
          router.push(`/catalog/${id}`);
          router.refresh();
        }}
      />
    </div>
  );
}

export function ProductFormDialog({
  open,
  onClose,
  categories,
  initialProduct,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  categories: SystemConfigRow[];
  initialProduct?: ProductListItem | null;
  onSaved: (id: string) => void;
}) {
  const [sku, setSku] = React.useState(initialProduct?.sku ?? "");
  const [name, setName] = React.useState(initialProduct?.name ?? "");
  const [brand, setBrand] = React.useState(initialProduct?.brand ?? "");
  const [model, setModel] = React.useState(initialProduct?.model ?? "");
  const [productType, setProductType] = React.useState<string>(
    initialProduct?.product_type ?? "machine"
  );
  const [categoryCode, setCategoryCode] = React.useState(
    initialProduct?.category_code ?? categories[0]?.code ?? "dtf_printers"
  );
  const [description, setDescription] = React.useState(
    initialProduct?.description ?? ""
  );
  const [stockQty, setStockQty] = React.useState(
    String(initialProduct?.stock_qty ?? 0)
  );
  const [reorderLevel, setReorderLevel] = React.useState(
    String(initialProduct?.reorder_level ?? 2)
  );
  const [unitOfMeasure, setUnitOfMeasure] = React.useState(
    initialProduct?.unit_of_measure ?? "pcs"
  );
  const [unitPrice, setUnitPrice] = React.useState(
    String(initialProduct?.unit_price ?? 0)
  );
  const [specText, setSpecText] = React.useState(() => {
    if (!initialProduct?.specifications) return "";
    return Object.entries(initialProduct.specifications)
      .map(([k, v]) => `${k}: ${String(v)}`)
      .join("\n");
  });
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);

    const specifications: Record<string, string> = {};
    for (const line of specText.split("\n")) {
      const idx = line.indexOf(":");
      if (idx > 0) {
        const key = line.slice(0, idx).trim();
        const val = line.slice(idx + 1).trim();
        if (key && val) specifications[key] = val;
      }
    }

    const payload = {
      ...(initialProduct ? { id: initialProduct.id } : {}),
      sku,
      name,
      brand,
      model,
      productType,
      categoryCode,
      description,
      stockQty: Math.max(0, Number(stockQty) || 0),
      reorderLevel: Math.max(0, Number(reorderLevel) || 0),
      unitOfMeasure: unitOfMeasure || "pcs",
      unitPrice: Math.max(0, Number(unitPrice) || 0),
      specifications,
    };

    const res = initialProduct
      ? await (await import("@/modules/catalog/actions")).updateProductAction(
          payload
        )
      : await createProductAction(payload);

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
      title={initialProduct ? "Edit Product" : "Add Product to Catalogue"}
      description="Maintain accurate SKUs, models, and specifications shared across Sales and Service."
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Product Name *
            </label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. VEXRDS Pro 60cm DTF Printer"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              SKU *
            </label>
            <Input
              value={sku}
              onChange={(e) => setSku(e.target.value)}
              placeholder="e.g. VEX-DTF-600"
              required
            />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Product Type
            </label>
            <Select
              value={productType}
              onChange={(e) => setProductType(e.target.value)}
            >
              {PRODUCT_TYPE_OPTIONS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Category
            </label>
            <Select
              value={categoryCode}
              onChange={(e) => setCategoryCode(e.target.value)}
            >
              {categories.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Brand
            </label>
            <Input
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="e.g. Mimaki / Epson / VEXRDS"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Model Code
            </label>
            <Input
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="e.g. TX-604 i3200"
            />
          </div>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-text-secondary">
            Description
          </label>
          <Textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Overview, ideal applications, printhead configuration..."
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Stock Qty
            </label>
            <Input
              type="number"
              min="0"
              step="0.5"
              value={stockQty}
              onChange={(e) => setStockQty(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Reorder Alert At
            </label>
            <Input
              type="number"
              min="0"
              step="0.5"
              value={reorderLevel}
              onChange={(e) => setReorderLevel(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Unit
            </label>
            <Input
              value={unitOfMeasure}
              onChange={(e) => setUnitOfMeasure(e.target.value)}
              placeholder="pcs / liters / rolls"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Unit Price
            </label>
            <Input
              type="number"
              min="0"
              step="1"
              value={unitPrice}
              onChange={(e) => setUnitPrice(e.target.value)}
            />
          </div>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-text-secondary">
            Specifications (one Key: Value per line)
          </label>
          <Textarea
            rows={4}
            value={specText}
            onChange={(e) => setSpecText(e.target.value)}
            placeholder={"Print Width: 600 mm\nPrintheads: Dual Epson i3200-A1\nPower Supply: 220V AC 50Hz\nInk Compatibility: CMYK + White Pigment"}
          />
        </div>
        {error ? (
          <p className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/50 dark:text-red-300">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving
              ? "Saving..."
              : initialProduct
                ? "Save Changes"
                : "Create Product"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

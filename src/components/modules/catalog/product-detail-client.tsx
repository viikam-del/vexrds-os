"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Edit3,
  Link2,
  Printer,
  Trash2,
} from "lucide-react";
import type {
  AttachmentRow,
  ProductCompatibilityRow,
  ProductRow,
  SystemConfigRow,
} from "@/core/db/types";
import {
  adjustProductStockAction,
  linkCompatibleProductAction,
  unlinkCompatibleProductAction,
} from "@/modules/catalog/actions";
import type { ProductListItem } from "@/modules/catalog/service";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { AttachmentsPanel } from "@/components/shared/attachments-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { ProductFormDialog } from "./catalog-client";
import { formatNumber } from "@/lib/utils";

interface Props {
  detail: {
    product: ProductRow;
    compatibleItems: Array<
      ProductCompatibilityRow & {
        compatible_product: Pick<
          ProductRow,
          "id" | "sku" | "name" | "brand" | "model" | "product_type" | "category_code"
        > | null;
      }
    >;
    compatibleForMachines: Array<
      ProductCompatibilityRow & {
        machine_product: Pick<
          ProductRow,
          "id" | "sku" | "name" | "brand" | "model" | "product_type" | "category_code"
        > | null;
      }
    >;
    installedMachines: Array<{
      id: string;
      machine_code: string;
      serial_number: string | null;
      operational_status: string;
      installation_date: string | null;
      customer: { id: string; business_name: string } | null;
    }>;
    kbArticles: Array<{
      id: string;
      article_code: string;
      title: string;
      article_type: string;
      error_code: string | null;
      summary: string | null;
      updated_at: string;
    }>;
    attachments: Array<AttachmentRow & { signedUrl: string | null }>;
  };
  allProducts: ProductListItem[];
  categories: SystemConfigRow[];
  canEdit: boolean;
  canCreateCompat: boolean;
  canCreateKb: boolean;
}

export function ProductDetailClient({
  detail,
  allProducts,
  categories,
  canEdit,
  canCreateCompat,
  canCreateKb,
}: Props) {
  const router = useRouter();
  const {
    product,
    compatibleItems,
    compatibleForMachines,
    installedMachines,
    kbArticles,
    attachments,
  } = detail;
  const [editOpen, setEditOpen] = React.useState(false);

  const linkableConsumables = allProducts.filter(
    (p) => p.id !== product.id && p.product_type !== "machine"
  );
  const [targetItemId, setTargetItemId] = React.useState(
    linkableConsumables[0]?.id ?? ""
  );
  const [compatType, setCompatType] = React.useState<
    "consumable" | "spare_part" | "accessory"
  >("consumable");
  const [compatNotes, setCompatNotes] = React.useState("");
  const [linking, setLinking] = React.useState(false);
  const [compatError, setCompatError] = React.useState<string | null>(null);
  const [stockDelta, setStockDelta] = React.useState("5");
  const [stockReason, setStockReason] = React.useState("");
  const [adjustingStock, setAdjustingStock] = React.useState(false);
  const [stockMsg, setStockMsg] = React.useState<string | null>(null);

  const categoryLabel =
    categories.find((c) => c.code === product.category_code)?.label ??
    product.category_code;

  async function handleAdjustStock(sign: 1 | -1) {
    const num = Math.abs(Number(stockDelta) || 0);
    if (num <= 0) return;
    setAdjustingStock(true);
    setStockMsg(null);
    const res = await adjustProductStockAction({
      productId: product.id,
      delta: sign * num,
      reason: stockReason,
    });
    setAdjustingStock(false);
    if (!res.ok) {
      setStockMsg(`Error: ${res.error}`);
      return;
    }
    setStockReason("");
    setStockMsg(`Updated stock to ${res.data.stockQty} ${product.unit_of_measure}`);
    router.refresh();
  }

  async function handleAddCompatibility(e: React.FormEvent) {
    e.preventDefault();
    if (!targetItemId) return;
    setLinking(true);
    setCompatError(null);
    const res = await linkCompatibleProductAction({
      machineProductId: product.id,
      compatibleProductId: targetItemId,
      compatibilityType: compatType,
      notes: compatNotes,
    });
    setLinking(false);
    if (!res.ok) {
      setCompatError(res.error);
      return;
    }
    setCompatNotes("");
    router.refresh();
  }

  async function handleRemoveLink(linkId: string) {
    await unlinkCompatibleProductAction(linkId, product.id);
    router.refresh();
  }

  const specEntries = Object.entries(product.specifications ?? {});

  return (
    <div className="space-y-6">
      <PageHeader
        title={product.name}
        description={`${product.sku} · ${categoryLabel}${
          product.brand ? ` · ${product.brand}` : ""
        }${product.model ? ` ${product.model}` : ""}`}
        breadcrumbs={[
          { label: "Product Catalogue", href: "/catalog" },
          { label: product.sku },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={product.is_active ? "emerald" : "slate"}>
              {product.is_active ? "Active" : "Inactive"}
            </Badge>
            {canEdit ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setEditOpen(true)}
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit Product
              </Button>
            ) : null}
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Overview &amp; Technical Specifications</CardTitle>
              <Badge tone="blue">
                {product.product_type.replace(/_/g, " ")}
              </Badge>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              {product.description ? (
                <p className="whitespace-pre-wrap text-text-secondary">
                  {product.description}
                </p>
              ) : (
                <p className="text-xs text-text-muted">
                  No description recorded.
                </p>
              )}

              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-text-muted">
                  Stock &amp; Pricing
                </h4>
                <div className="mb-4 grid gap-2 sm:grid-cols-4">
                  <div className="rounded-md border border-border-default bg-canvas px-3 py-2 text-xs">
                    <p className="text-text-muted">On Hand</p>
                    <p className="mt-0.5 text-sm font-semibold text-text-primary">
                      {product.stock_qty ?? 0} {product.unit_of_measure ?? "pcs"}
                    </p>
                  </div>
                  <div className="rounded-md border border-border-default bg-canvas px-3 py-2 text-xs">
                    <p className="text-text-muted">Reorder Level</p>
                    <p className="mt-0.5 font-semibold text-text-primary">
                      {product.reorder_level ?? 2} {product.unit_of_measure ?? "pcs"}
                    </p>
                  </div>
                  <div className="rounded-md border border-border-default bg-canvas px-3 py-2 text-xs">
                    <p className="text-text-muted">Unit Price</p>
                    <p className="mt-0.5 font-semibold text-text-primary">
                      {formatNumber(product.unit_price ?? 0)}
                    </p>
                  </div>
                  <div className="rounded-md border border-border-default bg-canvas px-3 py-2 text-xs">
                    <p className="text-text-muted">Stock Health</p>
                    <Badge
                      tone={
                        Number(product.stock_qty ?? 0) <= 0
                          ? "rose"
                          : Number(product.stock_qty ?? 0) <=
                              Number(product.reorder_level ?? 0)
                            ? "amber"
                            : "emerald"
                      }
                    >
                      {Number(product.stock_qty ?? 0) <= 0
                        ? "Out of Stock"
                        : Number(product.stock_qty ?? 0) <=
                            Number(product.reorder_level ?? 0)
                          ? "Low Stock"
                          : "In Stock"}
                    </Badge>
                  </div>
                </div>

                {canEdit ? (
                  <div className="mb-4 flex flex-wrap items-center gap-2 rounded-md border border-border-default bg-canvas p-2.5 text-xs">
                    <Input
                      type="number"
                      min="0.5"
                      step="0.5"
                      value={stockDelta}
                      onChange={(e) => setStockDelta(e.target.value)}
                      className="h-8 w-20"
                    />
                    <Input
                      value={stockReason}
                      onChange={(e) => setStockReason(e.target.value)}
                      placeholder="Adjustment note (e.g. PO #102 received)"
                      className="h-8 min-w-[180px] flex-1"
                    />
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={adjustingStock}
                      onClick={() => handleAdjustStock(1)}
                    >
                      + Stock In
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={adjustingStock}
                      onClick={() => handleAdjustStock(-1)}
                    >
                      - Deduct
                    </Button>
                    {stockMsg ? (
                      <span className="text-text-secondary">{stockMsg}</span>
                    ) : null}
                  </div>
                ) : null}

                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-text-muted">
                  Specifications
                </h4>
                {specEntries.length === 0 ? (
                  <p className="text-xs text-text-muted">
                    No technical specifications entered yet.
                  </p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {specEntries.map(([k, v]) => (
                      <div
                        key={k}
                        className="rounded-md border border-border-default bg-canvas px-3 py-2 text-xs"
                      >
                        <p className="text-text-muted">{k}</p>
                        <p className="mt-0.5 font-semibold text-text-primary">
                          {String(v)}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Compatibility */}
          {product.product_type === "machine" ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Link2 className="h-4 w-4 text-text-muted" />
                  Compatible Consumables &amp; Spare Parts ({compatibleItems.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {compatibleItems.length === 0 ? (
                  <p className="text-xs text-text-muted">
                    No compatible inks, films, or spare parts linked yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {compatibleItems.map((link) => (
                      <div
                        key={link.id}
                        className="flex items-center justify-between gap-3 rounded-md border border-border-default p-2.5 text-xs"
                      >
                        <Link
                          href={`/catalog/${link.compatible_product_id}`}
                          className="min-w-0 flex-1 hover:text-brand-accent"
                        >
                          <p className="font-semibold text-text-primary">
                            {link.compatible_product?.name ?? "Item"} ·{" "}
                            <span className="font-mono text-text-muted">
                              {link.compatible_product?.sku}
                            </span>
                          </p>
                          <p className="text-text-muted">
                            {link.compatibility_type.replace(/_/g, " ")}
                            {link.notes ? ` · ${link.notes}` : ""}
                          </p>
                        </Link>
                        {canEdit ? (
                          <button
                            type="button"
                            onClick={() => handleRemoveLink(link.id)}
                            className="rounded p-1 text-text-muted hover:bg-red-50 hover:text-red-600 cursor-pointer"
                            title="Remove compatibility link"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}

                {canCreateCompat && linkableConsumables.length > 0 ? (
                  <form
                    onSubmit={handleAddCompatibility}
                    className="grid gap-2 rounded-md border border-border-default bg-canvas p-3 sm:grid-cols-4"
                  >
                    <div className="sm:col-span-2">
                      <Select
                        value={targetItemId}
                        onChange={(e) => setTargetItemId(e.target.value)}
                      >
                        {linkableConsumables.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.sku} · {c.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <Select
                      value={compatType}
                      onChange={(e) =>
                        setCompatType(
                          e.target.value as
                            | "consumable"
                            | "spare_part"
                            | "accessory"
                        )
                      }
                    >
                      <option value="consumable">Consumable</option>
                      <option value="spare_part">Spare Part</option>
                      <option value="accessory">Accessory</option>
                    </Select>
                    <Button type="submit" size="sm" disabled={linking}>
                      {linking ? "Linking..." : "Link Item"}
                    </Button>
                    <div className="sm:col-span-4">
                      <Input
                        value={compatNotes}
                        onChange={(e) => setCompatNotes(e.target.value)}
                        placeholder="Optional compatibility note (e.g. Recommended for DX7/i3200 heads)"
                      />
                    </div>
                    {compatError ? (
                      <p className="text-xs text-red-600 sm:col-span-4">
                        {compatError}
                      </p>
                    ) : null}
                  </form>
                ) : null}
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>
                  Compatible Printer Models ({compatibleForMachines.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {compatibleForMachines.length === 0 ? (
                  <p className="text-xs text-text-muted">
                    Not linked to any machine models yet. Open a printer model to link this item.
                  </p>
                ) : (
                  compatibleForMachines.map((link) => (
                    <Link
                      key={link.id}
                      href={`/catalog/${link.machine_product_id}`}
                      className="flex items-center justify-between rounded-md border border-border-default p-2.5 text-xs hover:bg-subtle/60"
                    >
                      <div>
                        <p className="font-semibold text-text-primary">
                          {link.machine_product?.name}
                        </p>
                        <p className="text-text-muted">
                          {link.machine_product?.sku}
                          {link.notes ? ` · ${link.notes}` : ""}
                        </p>
                      </div>
                      <Badge tone="blue">
                        {link.compatibility_type.replace(/_/g, " ")}
                      </Badge>
                    </Link>
                  ))
                )}
              </CardContent>
            </Card>
          )}

          <AttachmentsPanel
            entityType="product"
            entityId={product.id}
            attachments={attachments}
            canUpload={canEdit}
            canDelete={canEdit}
          />
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-text-muted" />
                Technical Knowledge ({kbArticles.length})
              </CardTitle>
              {canCreateKb ? (
                <Link
                  href={`/knowledge?new=1&productId=${product.id}`}
                  className="text-xs font-medium text-brand-accent hover:underline"
                >
                  + Add Manual/SOP
                </Link>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-2">
              {kbArticles.length === 0 ? (
                <p className="text-xs text-text-muted">
                  No manuals, error codes, or SOPs linked to this product yet.
                </p>
              ) : (
                kbArticles.map((kb) => (
                  <Link
                    key={kb.id}
                    href={`/knowledge/${kb.id}`}
                    className="block rounded-md border border-border-default p-2.5 text-xs hover:bg-subtle/60"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-text-muted">
                        {kb.article_code}
                      </span>
                      <Badge tone="slate">
                        {kb.article_type.replace(/_/g, " ")}
                      </Badge>
                    </div>
                    <p className="mt-1 font-semibold text-text-primary">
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

          {product.product_type === "machine" ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Printer className="h-4 w-4 text-text-muted" />
                  Installed Machines ({installedMachines.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {installedMachines.length === 0 ? (
                  <p className="text-xs text-text-muted">
                    No customer machines registered under this model yet.
                  </p>
                ) : (
                  installedMachines.map((m) => (
                    <Link
                      key={m.id}
                      href={`/machines/${m.id}`}
                      className="flex items-center justify-between gap-2 rounded-md border border-border-default p-2.5 text-xs hover:bg-subtle/60"
                    >
                      <div>
                        <p className="font-mono font-semibold text-text-primary">
                          {m.machine_code}
                        </p>
                        <p className="text-text-muted">
                          {m.customer?.business_name ?? "Customer"}
                          {m.serial_number ? ` · SN ${m.serial_number}` : ""}
                        </p>
                      </div>
                      <StatusBadge status={m.operational_status} />
                    </Link>
                  ))
                )}
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>

      <ProductFormDialog
        open={editOpen}
        onClose={() => setEditOpen(false)}
        categories={categories}
        initialProduct={product}
        onSaved={() => {
          setEditOpen(false);
          router.refresh();
        }}
      />
    </div>
  );
}

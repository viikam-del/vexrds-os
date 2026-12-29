import crypto from "node:crypto";
import type { z } from "zod";
import type { AuthContext } from "@/core/auth/context";
import { hasPermission } from "@/core/auth/permissions";
import { logActivity } from "@/core/activity/activity-service";
import { writeAuditLog } from "@/core/audit/audit-service";
import { listEntityComments, type CommentWithAuthor } from "@/core/comments/comments-service";
import { createServerSupabaseClient } from "@/core/db/server";
import { generateNextScopedCode } from "@/core/db/code-generator";
import type {
  AmcContractRow,
  AttachmentRow,
  CustomerShareLinkRow,
  KbArticleRow,
  MachineInstanceRow,
  ProductCompatibilityRow,
  ProductRow,
  ServiceReportRow,
  ServiceTicketRow,
  ServiceVisitRow,
  VisitPartUsedRow,
} from "@/core/db/types";
import {
  ConflictError,
  NotFoundError,
  PermissionError,
} from "@/core/errors/app-error";
import {
  listEntityAttachmentCounts,
  listEntityAttachments,
  type AttachmentCounts,
} from "@/core/files/storage-service";
import type {
  createKbArticleSchema,
  createKbShareLinkSchema,
  createMachineSchema,
  createProductSchema,
  linkCompatibilitySchema,
  updateKbArticleSchema,
  updateMachineSchema,
  updateProductSchema,
} from "./schemas";

function requireAnyPermission(
  ctx: AuthContext,
  checks: Array<{ module: string; action: string }>
): void {
  const ok = checks.some((c) => hasPermission(ctx.permissions, c.module, c.action));
  if (!ok) {
    const primary = checks[0];
    throw new PermissionError(primary.module, primary.action);
  }
}

export interface ProductListItem extends ProductRow {
  machines_count?: number;
  compatible_count?: number;
}

export interface MachineInstallationReportSummary {
  installationTicketId: string | null;
  installationTicketNumber: string | null;
  installationTicketStatus: string | null;
  installationVisitId: string | null;
  installationVisitStatus: string | null;
  installationCompletedAt: string | null;
  installationReportId: string | null;
  installationReportNumber: string | null;
  installationReportGeneratedAt: string | null;
  installationFindings: string | null;
  installationWorkPerformed: string | null;
  installationRecommendations: string | null;
  customerAcknowledgedBy: string | null;
  customerConfirmed: boolean;
  customerRating: number | null;
  totalTickets: number;
  openTickets: number;
  attachmentsCount: number;
}

export interface MachineListItem extends MachineInstanceRow {
  customer: {
    id: string;
    business_name: string;
    customer_code: string;
    primary_phone?: string | null;
  } | null;
  location: {
    id: string;
    location_name: string;
    city: string;
    address_line1?: string;
    state?: string | null;
  } | null;
  product: { id: string; name: string; sku: string } | null;
  installation_engineer: { id: string; full_name: string } | null;
  installation_summary?: MachineInstallationReportSummary;
}

export interface KbArticleView extends KbArticleRow {
  product: { id: string; name: string; sku: string; brand: string; model: string } | null;
  author: { id: string; full_name: string } | null;
  media_counts?: AttachmentCounts;
}

// =============================================================================
// PRODUCTS & COMPATIBILITY
// =============================================================================

export async function listProducts(
  ctx: AuthContext,
  filters?: { category?: string; productType?: string; query?: string }
): Promise<ProductListItem[]> {
  requireAnyPermission(ctx, [
    { module: "catalog", action: "view" },
    { module: "service", action: "view" },
  ]);
  const supabase = await createServerSupabaseClient();

  let query = supabase
    .from("products")
    .select("*")
    .eq("company_id", ctx.company.id)
    .is("deleted_at", null)
    .order("name", { ascending: true });

  if (filters?.category) {
    query = query.eq("category_code", filters.category);
  }
  if (filters?.productType) {
    query = query.eq("product_type", filters.productType);
  }
  if (filters?.query?.trim()) {
    const pattern = `%${filters.query.trim()}%`;
    query = query.or(
      `name.ilike.${pattern},sku.ilike.${pattern},brand.ilike.${pattern},model.ilike.${pattern}`
    );
  }

  const [{ data, error }, { data: machinesData }, { data: compatData }] =
    await Promise.all([
      query,
      supabase
        .from("machine_instances")
        .select("product_id")
        .eq("company_id", ctx.company.id)
        .is("deleted_at", null)
        .not("product_id", "is", null),
      supabase
        .from("product_compatibility")
        .select("machine_product_id, compatible_product_id")
        .eq("company_id", ctx.company.id),
    ]);

  if (error) {
    throw new Error(`Failed to list products: ${error.message}`);
  }

  const machineCount = new Map<string, number>();
  for (const m of machinesData ?? []) {
    if (m.product_id) {
      machineCount.set(m.product_id, (machineCount.get(m.product_id) ?? 0) + 1);
    }
  }

  const compatCount = new Map<string, number>();
  for (const c of compatData ?? []) {
    compatCount.set(
      c.machine_product_id,
      (compatCount.get(c.machine_product_id) ?? 0) + 1
    );
    compatCount.set(
      c.compatible_product_id,
      (compatCount.get(c.compatible_product_id) ?? 0) + 1
    );
  }

  return ((data ?? []) as ProductRow[]).map((p) => ({
    ...p,
    machines_count: machineCount.get(p.id) ?? 0,
    compatible_count: compatCount.get(p.id) ?? 0,
  }));
}

export async function getProductDetail(ctx: AuthContext, productId: string) {
  requireAnyPermission(ctx, [
    { module: "catalog", action: "view" },
    { module: "service", action: "view" },
  ]);
  const supabase = await createServerSupabaseClient();

  const { data: product, error } = await supabase
    .from("products")
    .select("*")
    .eq("company_id", ctx.company.id)
    .eq("id", productId)
    .is("deleted_at", null)
    .maybeSingle<ProductRow>();

  if (error || !product) {
    throw new NotFoundError("Product");
  }

  const [
    compatFromMachineRes,
    compatForMachinesRes,
    machinesRes,
    kbRes,
    attachments,
  ] = await Promise.all([
    supabase
      .from("product_compatibility")
      .select(
        "*, compatible_product:products!product_compatibility_compatible_product_id_fkey (id, sku, name, brand, model, product_type, category_code)"
      )
      .eq("company_id", ctx.company.id)
      .eq("machine_product_id", product.id),
    supabase
      .from("product_compatibility")
      .select(
        "*, machine_product:products!product_compatibility_machine_product_id_fkey (id, sku, name, brand, model, product_type, category_code)"
      )
      .eq("company_id", ctx.company.id)
      .eq("compatible_product_id", product.id),
    supabase
      .from("machine_instances")
      .select(
        "id, machine_code, serial_number, operational_status, installation_date, customer:customers!machine_instances_customer_id_fkey (id, business_name)"
      )
      .eq("company_id", ctx.company.id)
      .eq("product_id", product.id)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(40),
    supabase
      .from("kb_articles")
      .select("id, article_code, title, article_type, error_code, summary, updated_at")
      .eq("company_id", ctx.company.id)
      .eq("product_id", product.id)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false }),
    listEntityAttachments(ctx.company.id, "product", product.id),
  ]);

  return {
    product,
    compatibleItems: (compatFromMachineRes.data ?? []) as unknown as Array<
      ProductCompatibilityRow & {
        compatible_product: Pick<
          ProductRow,
          "id" | "sku" | "name" | "brand" | "model" | "product_type" | "category_code"
        > | null;
      }
    >,
    compatibleForMachines: (compatForMachinesRes.data ?? []) as unknown as Array<
      ProductCompatibilityRow & {
        machine_product: Pick<
          ProductRow,
          "id" | "sku" | "name" | "brand" | "model" | "product_type" | "category_code"
        > | null;
      }
    >,
    installedMachines: (machinesRes.data ?? []) as unknown as Array<{
      id: string;
      machine_code: string;
      serial_number: string | null;
      operational_status: string;
      installation_date: string | null;
      customer: { id: string; business_name: string } | null;
    }>,
    kbArticles: (kbRes.data ?? []) as Array<{
      id: string;
      article_code: string;
      title: string;
      article_type: string;
      error_code: string | null;
      summary: string | null;
      updated_at: string;
    }>,
    attachments,
  };
}

export async function createProduct(
  ctx: AuthContext,
  input: z.infer<typeof createProductSchema>
): Promise<ProductRow> {
  requireAnyPermission(ctx, [{ module: "catalog", action: "create" }]);
  const supabase = await createServerSupabaseClient();

  const { data, error } = await supabase
    .from("products")
    .insert({
      company_id: ctx.company.id,
      sku: input.sku,
      name: input.name,
      brand: input.brand,
      model: input.model,
      category_code: input.categoryCode,
      product_type: input.productType,
      description: input.description || null,
      specifications: input.specifications,
      stock_qty: input.stockQty ?? 0,
      reorder_level: input.reorderLevel ?? 2,
      unit_of_measure: input.unitOfMeasure ?? "pcs",
      unit_price: input.unitPrice ?? 0,
      is_active: input.isActive,
      created_by: ctx.employee.id,
      updated_by: ctx.employee.id,
    })
    .select("*")
    .single<ProductRow>();

  if (error) {
    if (error.code === "23505") {
      throw new ConflictError(`A product with SKU "${input.sku}" already exists.`);
    }
    throw new Error(`Failed to create product: ${error.message}`);
  }

  await Promise.all([
    logActivity(ctx, {
      action: "created",
      entityType: "product",
      entityId: data.id,
      summary: `Added product "${data.name}" (${data.sku}) to catalog`,
    }),
    writeAuditLog(ctx, {
      action: "create",
      entityType: "product",
      entityId: data.id,
      newValues: { sku: data.sku, name: data.name, product_type: data.product_type },
    }),
  ]);

  return data;
}

export async function updateProduct(
  ctx: AuthContext,
  input: z.infer<typeof updateProductSchema>
): Promise<ProductRow> {
  requireAnyPermission(ctx, [{ module: "catalog", action: "edit" }]);
  const supabase = await createServerSupabaseClient();

  const updates: Record<string, unknown> = { updated_by: ctx.employee.id };
  if (input.sku !== undefined) updates.sku = input.sku;
  if (input.name !== undefined) updates.name = input.name;
  if (input.brand !== undefined) updates.brand = input.brand;
  if (input.model !== undefined) updates.model = input.model;
  if (input.categoryCode !== undefined) updates.category_code = input.categoryCode;
  if (input.productType !== undefined) updates.product_type = input.productType;
  if (input.description !== undefined) updates.description = input.description || null;
  if (input.specifications !== undefined) updates.specifications = input.specifications;
  if (input.stockQty !== undefined) updates.stock_qty = input.stockQty;
  if (input.reorderLevel !== undefined) updates.reorder_level = input.reorderLevel;
  if (input.unitOfMeasure !== undefined) updates.unit_of_measure = input.unitOfMeasure;
  if (input.unitPrice !== undefined) updates.unit_price = input.unitPrice;
  if (input.isActive !== undefined) updates.is_active = input.isActive;

  const { data, error } = await supabase
    .from("products")
    .update(updates)
    .eq("company_id", ctx.company.id)
    .eq("id", input.id)
    .is("deleted_at", null)
    .select("*")
    .single<ProductRow>();

  if (error || !data) {
    if (error?.code === "23505") {
      throw new ConflictError(`A product with SKU "${input.sku}" already exists.`);
    }
    throw new Error(`Failed to update product: ${error?.message ?? "Not found"}`);
  }

  await logActivity(ctx, {
    action: "updated",
    entityType: "product",
    entityId: data.id,
    summary: `Updated product "${data.name}" (${data.sku})`,
  });

  return data;
}

export async function adjustProductStock(
  ctx: AuthContext,
  input: { productId: string; delta: number; reason?: string }
): Promise<ProductRow> {
  requireAnyPermission(ctx, [
    { module: "catalog", action: "edit" },
    { module: "service", action: "edit" },
  ]);
  const supabase = await createServerSupabaseClient();

  const { data: current } = await supabase
    .from("products")
    .select("*")
    .eq("company_id", ctx.company.id)
    .eq("id", input.productId)
    .is("deleted_at", null)
    .maybeSingle<ProductRow>();

  if (!current) {
    throw new NotFoundError("Product");
  }

  const nextQty = Math.max(0, Number(current.stock_qty ?? 0) + input.delta);
  const { data: updated, error } = await supabase
    .from("products")
    .update({ stock_qty: nextQty, updated_by: ctx.employee.id })
    .eq("company_id", ctx.company.id)
    .eq("id", current.id)
    .select("*")
    .single<ProductRow>();

  if (error || !updated) {
    throw new Error(`Failed to adjust stock: ${error?.message ?? "Unknown error"}`);
  }

  await logActivity(ctx, {
    action: "adjusted_stock",
    entityType: "product",
    entityId: updated.id,
    summary: `Stock ${input.delta > 0 ? `+${input.delta}` : input.delta} ${updated.unit_of_measure} on ${updated.sku} (now ${nextQty})${
      input.reason ? ` — ${input.reason}` : ""
    }`,
  });

  return updated;
}

export async function linkCompatibleProduct(
  ctx: AuthContext,
  input: z.infer<typeof linkCompatibilitySchema>
): Promise<ProductCompatibilityRow> {
  requireAnyPermission(ctx, [
    { module: "catalog", action: "edit" },
    { module: "catalog", action: "create" },
  ]);
  const supabase = await createServerSupabaseClient();

  const { data, error } = await supabase
    .from("product_compatibility")
    .insert({
      company_id: ctx.company.id,
      machine_product_id: input.machineProductId,
      compatible_product_id: input.compatibleProductId,
      compatibility_type: input.compatibilityType,
      notes: input.notes || null,
      created_by: ctx.employee.id,
    })
    .select("*")
    .single<ProductCompatibilityRow>();

  if (error) {
    if (error.code === "23505") {
      throw new ConflictError("These products are already linked as compatible.");
    }
    throw new Error(`Failed to link compatible item: ${error.message}`);
  }

  return data;
}

export async function unlinkCompatibleProduct(
  ctx: AuthContext,
  linkId: string
): Promise<void> {
  requireAnyPermission(ctx, [{ module: "catalog", action: "edit" }]);
  const supabase = await createServerSupabaseClient();

  const { error } = await supabase
    .from("product_compatibility")
    .delete()
    .eq("company_id", ctx.company.id)
    .eq("id", linkId);

  if (error) {
    throw new Error(`Failed to remove compatibility link: ${error.message}`);
  }
}

// =============================================================================
// MACHINE REGISTRY & HISTORY
// =============================================================================

async function generateMachineCode(companyId: string): Promise<string> {
  const supabase = await createServerSupabaseClient();
  const year = new Date().getFullYear();
  return generateNextScopedCode(supabase, {
    table: "machine_instances",
    column: "machine_code",
    companyId,
    prefix: `MCH-${year}`,
    padLength: 4,
  });
}

export async function listMachines(
  ctx: AuthContext,
  filters?: {
    customerId?: string;
    productId?: string;
    machineId?: string;
    status?: string;
    query?: string;
  }
): Promise<MachineListItem[]> {
  requireAnyPermission(ctx, [
    { module: "catalog", action: "view" },
    { module: "service", action: "view" },
    { module: "customers", action: "view" },
  ]);
  const supabase = await createServerSupabaseClient();

  let query = supabase
    .from("machine_instances")
    .select(
      `
      *,
      customer:customers!machine_instances_customer_id_fkey (id, business_name, customer_code, primary_phone),
      location:customer_locations!machine_instances_customer_location_id_fkey (id, location_name, city, address_line1, state),
      product:products!machine_instances_product_id_fkey (id, name, sku),
      installation_engineer:employees!machine_instances_installation_engineer_id_fkey (id, full_name)
    `
    )
    .eq("company_id", ctx.company.id)
    .is("deleted_at", null)
    .order("created_at", { ascending: false });

  if (filters?.customerId) {
    query = query.eq("customer_id", filters.customerId);
  }
  if (filters?.productId) {
    query = query.eq("product_id", filters.productId);
  }
  if (filters?.machineId) {
    query = query.eq("id", filters.machineId);
  }
  if (filters?.status) {
    query = query.eq("operational_status", filters.status);
  }
  if (filters?.query?.trim()) {
    const pattern = `%${filters.query.trim()}%`;
    query = query.or(
      `machine_code.ilike.${pattern},model_name.ilike.${pattern},brand.ilike.${pattern},serial_number.ilike.${pattern}`
    );
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Failed to list machines: ${error.message}`);
  }

  const rows = (data ?? []) as unknown as MachineListItem[];
  if (rows.length === 0) return rows;

  const machineIds = rows.map((m) => m.id);
  const [ticketsRes, attachmentCounts] = await Promise.all([
    supabase
      .from("service_tickets")
      .select("id, machine_id, ticket_number, service_category_code, status_code, reported_at")
      .eq("company_id", ctx.company.id)
      .in("machine_id", machineIds)
      .is("deleted_at", null)
      .order("reported_at", { ascending: false }),
    listEntityAttachmentCounts(ctx.company.id, "machine", machineIds),
  ]);

  const tickets = (ticketsRes.data ?? []) as Array<{
    id: string;
    machine_id: string | null;
    ticket_number: string;
    service_category_code: string;
    status_code: string;
    reported_at: string;
  }>;

  const installTickets = tickets.filter((t) =>
    ["installation", "commissioning"].includes(t.service_category_code)
  );
  const installTicketIds = installTickets.map((t) => t.id);

  const visitsByTicket = new Map<
    string,
    {
      id: string;
      visit_status: string;
      service_end_at: string | null;
      diagnosis: string | null;
      technical_findings: string | null;
      work_performed: string | null;
      customer_acknowledged_by: string | null;
      customer_confirmed: boolean;
      customer_rating: number | null;
      reports: Array<{
        id: string;
        report_number: string;
        generated_at: string;
        recommendations: string | null;
      }>;
    }
  >();

  if (installTicketIds.length > 0) {
    const { data: visitsData } = await supabase
      .from("service_visits")
      .select(
        `
        id,
        ticket_id,
        visit_status,
        service_end_at,
        diagnosis,
        technical_findings,
        work_performed,
        customer_acknowledged_by,
        customer_confirmed,
        customer_rating,
        reports:service_reports (id, report_number, generated_at, recommendations)
      `
      )
      .eq("company_id", ctx.company.id)
      .in("ticket_id", installTicketIds)
      .order("visit_number", { ascending: false });

    for (const v of (visitsData ?? []) as Array<{
      id: string;
      ticket_id: string;
      visit_status: string;
      service_end_at: string | null;
      diagnosis: string | null;
      technical_findings: string | null;
      work_performed: string | null;
      customer_acknowledged_by: string | null;
      customer_confirmed: boolean;
      customer_rating: number | null;
      reports: Array<{
        id: string;
        report_number: string;
        generated_at: string;
        recommendations: string | null;
      }>;
    }>) {
      if (!visitsByTicket.has(v.ticket_id)) {
        visitsByTicket.set(v.ticket_id, v);
      }
    }
  }

  return rows.map((m) => {
    const mTickets = tickets.filter((t) => t.machine_id === m.id);
    const openCount = mTickets.filter(
      (t) => !["resolved", "closed", "cancelled"].includes(t.status_code)
    ).length;
    const instTicket =
      mTickets.find((t) =>
        ["installation", "commissioning"].includes(t.service_category_code)
      ) ?? null;
    const instVisit = instTicket ? visitsByTicket.get(instTicket.id) ?? null : null;
    const instReport =
      instVisit?.reports && instVisit.reports.length > 0
        ? instVisit.reports[0]
        : null;

    return {
      ...m,
      installation_summary: {
        installationTicketId: instTicket?.id ?? null,
        installationTicketNumber: instTicket?.ticket_number ?? null,
        installationTicketStatus: instTicket?.status_code ?? null,
        installationVisitId: instVisit?.id ?? null,
        installationVisitStatus: instVisit?.visit_status ?? null,
        installationCompletedAt: instVisit?.service_end_at ?? null,
        installationReportId: instReport?.id ?? null,
        installationReportNumber: instReport?.report_number ?? null,
        installationReportGeneratedAt: instReport?.generated_at ?? null,
        installationFindings:
          instVisit?.technical_findings || instVisit?.diagnosis || null,
        installationWorkPerformed: instVisit?.work_performed ?? null,
        installationRecommendations: instReport?.recommendations ?? null,
        customerAcknowledgedBy: instVisit?.customer_acknowledged_by ?? null,
        customerConfirmed: Boolean(instVisit?.customer_confirmed),
        customerRating: instVisit?.customer_rating ?? null,
        totalTickets: mTickets.length,
        openTickets: openCount,
        attachmentsCount: attachmentCounts[m.id]?.total ?? 0,
      },
    };
  });
}

export async function getMachineDetail(ctx: AuthContext, machineId: string) {
  requireAnyPermission(ctx, [
    { module: "catalog", action: "view" },
    { module: "service", action: "view" },
    { module: "customers", action: "view" },
  ]);
  const supabase = await createServerSupabaseClient();

  const { data: machine, error } = await supabase
    .from("machine_instances")
    .select(
      `
      *,
      customer:customers!machine_instances_customer_id_fkey (id, business_name, customer_code, primary_phone),
      location:customer_locations!machine_instances_customer_location_id_fkey (id, location_name, address_line1, city, state),
      product:products!machine_instances_product_id_fkey (*),
      installation_engineer:employees!machine_instances_installation_engineer_id_fkey (id, full_name, designation)
    `
    )
    .eq("company_id", ctx.company.id)
    .eq("id", machineId)
    .is("deleted_at", null)
    .maybeSingle();

  if (error || !machine) {
    throw new NotFoundError("Machine");
  }

  const machineTyped = machine as unknown as MachineListItem & {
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

  // Query service tickets linked directly by machine_id or matching serial number
  let ticketsQuery = supabase
    .from("service_tickets")
    .select(
      `
      *,
      primary_engineer:employees!service_tickets_primary_engineer_id_fkey (id, full_name)
    `
    )
    .eq("company_id", ctx.company.id)
    .is("deleted_at", null)
    .order("reported_at", { ascending: false });

  if (machineTyped.serial_number) {
    ticketsQuery = ticketsQuery.or(
      `machine_id.eq.${machineTyped.id},machine_serial_snapshot.eq.${machineTyped.serial_number}`
    );
  } else {
    ticketsQuery = ticketsQuery.eq("machine_id", machineTyped.id);
  }

  const [ticketsRes, attachments, comments, kbRes, compatRes, amcRes] = await Promise.all([
    ticketsQuery,
    listEntityAttachments(ctx.company.id, "machine", machineTyped.id),
    listEntityComments(ctx.company.id, "machine", machineTyped.id),
    machineTyped.product_id
      ? supabase
          .from("kb_articles")
          .select("id, article_code, title, article_type, error_code, summary")
          .eq("company_id", ctx.company.id)
          .eq("is_published", true)
          .is("deleted_at", null)
          .or(
            `product_id.eq.${machineTyped.product_id},product_category_code.eq.${
              machineTyped.product?.category_code ?? "none"
            }`
          )
          .order("updated_at", { ascending: false })
          .limit(12)
      : Promise.resolve({ data: [] }),
    machineTyped.product_id
      ? supabase
          .from("product_compatibility")
          .select(
            "*, compatible_product:products!product_compatibility_compatible_product_id_fkey (id, sku, name, product_type)"
          )
          .eq("company_id", ctx.company.id)
          .eq("machine_product_id", machineTyped.product_id)
      : Promise.resolve({ data: [] }),
    supabase
      .from("amc_contracts")
      .select("*")
      .eq("company_id", ctx.company.id)
      .eq("machine_id", machineTyped.id)
      .is("deleted_at", null)
      .order("end_date", { ascending: false }),
  ]);

  const tickets = (ticketsRes.data ?? []) as unknown as Array<
    ServiceTicketRow & { primary_engineer: { id: string; full_name: string } | null }
  >;

  let visits: Array<
    ServiceVisitRow & {
      lead_engineer: { id: string; full_name: string } | null;
      parts_used: VisitPartUsedRow[];
      reports: ServiceReportRow[];
    }
  > = [];

  if (tickets.length > 0) {
    const ticketIds = tickets.map((t) => t.id);
    const { data: visitsData } = await supabase
      .from("service_visits")
      .select(
        `
        *,
        lead_engineer:employees!service_visits_lead_engineer_id_fkey (id, full_name),
        parts_used:visit_parts_used (*),
        reports:service_reports (*)
      `
      )
      .eq("company_id", ctx.company.id)
      .in("ticket_id", ticketIds)
      .order("scheduled_start_at", { ascending: false });

    visits = (visitsData ?? []) as unknown as typeof visits;
  }

  const allPartsReplaced = visits.flatMap((v) =>
    v.parts_used.map((p) => ({
      ...p,
      visit_id: v.id,
      visit_date: v.service_end_at ?? v.scheduled_start_at,
      ticket_id: v.ticket_id,
    }))
  );

  return {
    machine: machineTyped,
    tickets,
    visits,
    partsReplaced: allPartsReplaced,
    amcContracts: (amcRes.data ?? []) as AmcContractRow[],
    attachments: attachments as Array<AttachmentRow & { signedUrl: string | null }>,
    comments: comments as CommentWithAuthor[],
    kbArticles: (kbRes.data ?? []) as Array<{
      id: string;
      article_code: string;
      title: string;
      article_type: string;
      error_code: string | null;
      summary: string | null;
    }>,
    compatibleProducts: (compatRes.data ?? []) as unknown as Array<
      ProductCompatibilityRow & {
        compatible_product: {
          id: string;
          sku: string;
          name: string;
          product_type: string;
        } | null;
      }
    >,
  };
}

export async function createMachine(
  ctx: AuthContext,
  input: z.infer<typeof createMachineSchema>
): Promise<MachineInstanceRow> {
  requireAnyPermission(ctx, [
    { module: "catalog", action: "create" },
    { module: "service", action: "create" },
  ]);
  const supabase = await createServerSupabaseClient();
  const machineCode = await generateMachineCode(ctx.company.id);

  let brand = input.brand;
  let modelName = input.modelName;
  if (input.productId) {
    const { data: prod } = await supabase
      .from("products")
      .select("brand, model, name")
      .eq("id", input.productId)
      .maybeSingle();
    if (prod) {
      brand = brand || prod.brand || "";
      modelName = modelName || prod.model || prod.name;
    }
  }

  const { data, error } = await supabase
    .from("machine_instances")
    .insert({
      company_id: ctx.company.id,
      machine_code: machineCode,
      customer_id: input.customerId,
      customer_location_id: input.customerLocationId ?? null,
      product_id: input.productId ?? null,
      brand,
      model_name: modelName,
      serial_number: input.serialNumber || null,
      purchase_date: input.purchaseDate || null,
      installation_date: input.installationDate || null,
      warranty_start_date: input.warrantyStartDate || null,
      warranty_end_date: input.warrantyEndDate || null,
      installation_engineer_id: input.installationEngineerId ?? null,
      operational_status: input.operationalStatus,
      notes: input.notes || null,
      created_by: ctx.employee.id,
      updated_by: ctx.employee.id,
    })
    .select("*")
    .single<MachineInstanceRow>();

  if (error) {
    if (error.code === "23505") {
      throw new ConflictError(
        `A machine with serial number "${input.serialNumber}" is already registered.`
      );
    }
    throw new Error(`Failed to register machine: ${error.message}`);
  }

  await Promise.all([
    logActivity(ctx, {
      action: "registered_machine",
      entityType: "machine",
      entityId: data.id,
      customerId: data.customer_id,
      summary: `Registered machine ${data.machine_code} (${data.model_name}${
        data.serial_number ? ` · SN ${data.serial_number}` : ""
      })`,
    }),
    writeAuditLog(ctx, {
      action: "create",
      entityType: "machine_instance",
      entityId: data.id,
      newValues: {
        machine_code: data.machine_code,
        serial_number: data.serial_number,
        customer_id: data.customer_id,
      },
    }),
  ]);

  return data;
}

export async function updateMachine(
  ctx: AuthContext,
  input: z.infer<typeof updateMachineSchema>
): Promise<MachineInstanceRow> {
  requireAnyPermission(ctx, [
    { module: "catalog", action: "edit" },
    { module: "service", action: "edit" },
  ]);
  const supabase = await createServerSupabaseClient();

  const updates: Record<string, unknown> = { updated_by: ctx.employee.id };
  if (input.customerLocationId !== undefined)
    updates.customer_location_id = input.customerLocationId;
  if (input.productId !== undefined) updates.product_id = input.productId;
  if (input.brand !== undefined) updates.brand = input.brand;
  if (input.modelName !== undefined) updates.model_name = input.modelName;
  if (input.serialNumber !== undefined)
    updates.serial_number = input.serialNumber || null;
  if (input.purchaseDate !== undefined)
    updates.purchase_date = input.purchaseDate || null;
  if (input.installationDate !== undefined)
    updates.installation_date = input.installationDate || null;
  if (input.warrantyStartDate !== undefined)
    updates.warranty_start_date = input.warrantyStartDate || null;
  if (input.warrantyEndDate !== undefined)
    updates.warranty_end_date = input.warrantyEndDate || null;
  if (input.installationEngineerId !== undefined)
    updates.installation_engineer_id = input.installationEngineerId;
  if (input.operationalStatus !== undefined)
    updates.operational_status = input.operationalStatus;
  if (input.notes !== undefined) updates.notes = input.notes || null;

  const { data, error } = await supabase
    .from("machine_instances")
    .update(updates)
    .eq("company_id", ctx.company.id)
    .eq("id", input.id)
    .is("deleted_at", null)
    .select("*")
    .single<MachineInstanceRow>();

  if (error || !data) {
    if (error?.code === "23505") {
      throw new ConflictError(
        `A machine with serial number "${input.serialNumber}" is already registered.`
      );
    }
    throw new Error(`Failed to update machine: ${error?.message ?? "Not found"}`);
  }

  await logActivity(ctx, {
    action: "updated_machine",
    entityType: "machine",
    entityId: data.id,
    customerId: data.customer_id,
    summary: `Updated machine ${data.machine_code} (${data.operational_status})`,
  });

  return data;
}

// =============================================================================
// TECHNICAL KNOWLEDGE BASE
// =============================================================================

async function generateKbCode(companyId: string): Promise<string> {
  const supabase = await createServerSupabaseClient();
  return generateNextScopedCode(supabase, {
    table: "kb_articles",
    column: "article_code",
    companyId,
    prefix: "KB",
    padLength: 4,
  });
}

export async function listKbArticles(
  ctx: AuthContext,
  filters?: {
    articleType?: string;
    categoryCode?: string;
    brand?: string;
    productId?: string;
    errorCode?: string;
    query?: string;
  }
): Promise<KbArticleView[]> {
  requireAnyPermission(ctx, [
    { module: "catalog", action: "view" },
    { module: "service", action: "view" },
  ]);
  const supabase = await createServerSupabaseClient();

  let query = supabase
    .from("kb_articles")
    .select(
      `
      *,
      product:products!kb_articles_product_id_fkey (id, name, sku, brand, model),
      author:employees!kb_articles_created_by_fkey (id, full_name)
    `
    )
    .eq("company_id", ctx.company.id)
    .is("deleted_at", null)
    .order("updated_at", { ascending: false });

  if (filters?.articleType) {
    query = query.eq("article_type", filters.articleType);
  }
  if (filters?.categoryCode) {
    query = query.eq("product_category_code", filters.categoryCode);
  }
  if (filters?.brand) {
    query = query.ilike("brand", `%${filters.brand.trim()}%`);
  }
  if (filters?.productId) {
    query = query.eq("product_id", filters.productId);
  }
  if (filters?.errorCode) {
    query = query.ilike("error_code", `%${filters.errorCode.trim()}%`);
  }
  if (filters?.query?.trim()) {
    const pattern = `%${filters.query.trim()}%`;
    query = query.or(
      `title.ilike.${pattern},article_code.ilike.${pattern},error_code.ilike.${pattern},technical_topic.ilike.${pattern},summary.ilike.${pattern},problem_category.ilike.${pattern}`
    );
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Failed to list knowledge articles: ${error.message}`);
  }
  const rows = (data ?? []) as unknown as KbArticleView[];
  const countsMap = await listEntityAttachmentCounts(
    ctx.company.id,
    "kb_document",
    rows.map((r) => r.id)
  );
  return rows.map((r) => ({
    ...r,
    media_counts: countsMap[r.id] ?? { total: 0, images: 0, pdfs: 0, videos: 0 },
  }));
}

export async function getKbArticleDetail(ctx: AuthContext, articleId: string) {
  requireAnyPermission(ctx, [
    { module: "catalog", action: "view" },
    { module: "service", action: "view" },
  ]);
  const supabase = await createServerSupabaseClient();

  const { data: article, error } = await supabase
    .from("kb_articles")
    .select(
      `
      *,
      product:products!kb_articles_product_id_fkey (id, name, sku, brand, model),
      author:employees!kb_articles_created_by_fkey (id, full_name)
    `
    )
    .eq("company_id", ctx.company.id)
    .eq("id", articleId)
    .is("deleted_at", null)
    .maybeSingle();

  if (error || !article) {
    throw new NotFoundError("Knowledge article");
  }

  const [attachments, comments] = await Promise.all([
    listEntityAttachments(ctx.company.id, "kb_document", articleId),
    listEntityComments(ctx.company.id, "kb_document", articleId),
  ]);

  return {
    article: article as unknown as KbArticleView,
    attachments,
    comments,
  };
}

export async function createKbArticle(
  ctx: AuthContext,
  input: z.infer<typeof createKbArticleSchema>
): Promise<KbArticleRow> {
  requireAnyPermission(ctx, [
    { module: "catalog", action: "create" },
    { module: "catalog", action: "edit" },
    { module: "service", action: "edit" },
  ]);
  const supabase = await createServerSupabaseClient();
  const articleCode = await generateKbCode(ctx.company.id);

  const { data, error } = await supabase
    .from("kb_articles")
    .insert({
      company_id: ctx.company.id,
      article_code: articleCode,
      title: input.title,
      article_type: input.articleType,
      product_category_code: input.productCategoryCode || null,
      brand: input.brand || null,
      product_id: input.productId ?? null,
      problem_category: input.problemCategory || null,
      error_code: input.errorCode || null,
      technical_topic: input.technicalTopic || null,
      summary: input.summary || null,
      content_markdown: input.contentMarkdown,
      video_url: input.videoUrl || null,
      media_links: input.mediaLinks ?? [],
      tags: input.tags,
      is_published: input.isPublished,
      created_by: ctx.employee.id,
      updated_by: ctx.employee.id,
    })
    .select("*")
    .single<KbArticleRow>();

  if (error || !data) {
    throw new Error(`Failed to create knowledge article: ${error?.message ?? "Unknown error"}`);
  }

  await logActivity(ctx, {
    action: "created_kb_article",
    entityType: "kb_document",
    entityId: data.id,
    summary: `Published knowledge article ${data.article_code}: "${data.title}"`,
  });

  return data;
}

export async function updateKbArticle(
  ctx: AuthContext,
  input: z.infer<typeof updateKbArticleSchema>
): Promise<KbArticleRow> {
  requireAnyPermission(ctx, [
    { module: "catalog", action: "edit" },
    { module: "catalog", action: "create" },
    { module: "service", action: "edit" },
  ]);
  const supabase = await createServerSupabaseClient();

  const updates: Record<string, unknown> = { updated_by: ctx.employee.id };
  if (input.title !== undefined) updates.title = input.title;
  if (input.articleType !== undefined) updates.article_type = input.articleType;
  if (input.productCategoryCode !== undefined)
    updates.product_category_code = input.productCategoryCode || null;
  if (input.brand !== undefined) updates.brand = input.brand || null;
  if (input.productId !== undefined) updates.product_id = input.productId;
  if (input.problemCategory !== undefined)
    updates.problem_category = input.problemCategory || null;
  if (input.errorCode !== undefined) updates.error_code = input.errorCode || null;
  if (input.technicalTopic !== undefined)
    updates.technical_topic = input.technicalTopic || null;
  if (input.summary !== undefined) updates.summary = input.summary || null;
  if (input.contentMarkdown !== undefined)
    updates.content_markdown = input.contentMarkdown;
  if (input.videoUrl !== undefined) updates.video_url = input.videoUrl || null;
  if (input.mediaLinks !== undefined) updates.media_links = input.mediaLinks;
  if (input.tags !== undefined) updates.tags = input.tags;
  if (input.isPublished !== undefined) updates.is_published = input.isPublished;

  const { data, error } = await supabase
    .from("kb_articles")
    .update(updates)
    .eq("company_id", ctx.company.id)
    .eq("id", input.id)
    .is("deleted_at", null)
    .select("*")
    .single<KbArticleRow>();

  if (error || !data) {
    throw new PermissionError("catalog", "edit");
  }

  return data;
}

export async function archiveKbArticle(
  ctx: AuthContext,
  articleId: string
): Promise<void> {
  requireAnyPermission(ctx, [{ module: "catalog", action: "delete" }]);
  const supabase = await createServerSupabaseClient();

  const { error } = await supabase
    .from("kb_articles")
    .update({
      deleted_at: new Date().toISOString(),
      updated_by: ctx.employee.id,
    })
    .eq("company_id", ctx.company.id)
    .eq("id", articleId);

  if (error) {
    throw new Error(`Failed to archive knowledge article: ${error.message}`);
  }
}

export async function createKbShareLink(
  ctx: AuthContext,
  input: z.infer<typeof createKbShareLinkSchema>
): Promise<{
  link: CustomerShareLinkRow;
  sharePath: string;
  article: KbArticleView;
}> {
  requireAnyPermission(ctx, [
    { module: "catalog", action: "view" },
    { module: "crm", action: "view" },
    { module: "service", action: "view" },
  ]);
  const supabase = await createServerSupabaseClient();

  const { data: article } = await supabase
    .from("kb_articles")
    .select(
      `
      *,
      product:products!kb_articles_product_id_fkey (id, name, sku, brand, model),
      author:employees!kb_articles_created_by_fkey (id, full_name)
    `
    )
    .eq("company_id", ctx.company.id)
    .eq("id", input.articleId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!article) {
    throw new NotFoundError("Knowledge article");
  }

  const nowIso = new Date().toISOString();
  const { data: existing } = await supabase
    .from("customer_share_links")
    .select("*")
    .eq("company_id", ctx.company.id)
    .eq("entity_type", "kb_document")
    .eq("entity_id", input.articleId)
    .gt("expires_at", nowIso)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle<CustomerShareLinkRow>();

  if (existing) {
    return {
      link: existing,
      sharePath: `/share/kb/${existing.token}`,
      article: article as unknown as KbArticleView,
    };
  }

  const token = crypto.randomBytes(24).toString("base64url");
  const expiresAt = new Date(
    Date.now() + (input.expiresInDays ?? 30) * 24 * 60 * 60 * 1000
  ).toISOString();

  const { data: link, error } = await supabase
    .from("customer_share_links")
    .insert({
      company_id: ctx.company.id,
      entity_type: "kb_document",
      entity_id: input.articleId,
      token,
      expires_at: expiresAt,
      created_by: ctx.employee.id,
    })
    .select("*")
    .single<CustomerShareLinkRow>();

  if (error || !link) {
    throw new Error(`Failed to create KB share link: ${error?.message ?? "Unknown"}`);
  }

  await logActivity(ctx, {
    action: "kb_share_link.created",
    summary: `Generated share link for KB document ${(article as KbArticleRow).article_code}`,
    entityType: "kb_document",
    entityId: input.articleId,
  });

  return {
    link,
    sharePath: `/share/kb/${link.token}`,
    article: article as unknown as KbArticleView,
  };
}

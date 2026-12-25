import type { z } from "zod";
import type { AuthContext } from "@/core/auth/context";
import { requirePermission } from "@/core/auth/context";
import { logActivity } from "@/core/activity/activity-service";
import { writeAuditLog } from "@/core/audit/audit-service";
import { generateNextScopedCode } from "@/core/db/code-generator";
import { createServerSupabaseClient } from "@/core/db/server";
import type {
  SalesQuoteItemRow,
  SalesQuoteRow,
} from "@/core/db/types";
import { NotFoundError, ValidationError } from "@/core/errors/app-error";
import {
  calculateQuoteTotals,
  type createSalesQuoteSchema,
  type updateSalesQuoteStatusSchema,
} from "./schemas";

export interface SalesQuoteView extends SalesQuoteRow {
  items: SalesQuoteItemRow[];
  creator: { id: string; full_name: string } | null;
}

export interface SalesQuotePdfDetail {
  quote: SalesQuoteRow;
  items: SalesQuoteItemRow[];
  company: {
    name: string;
    contact_email: string | null;
    contact_phone: string | null;
    currency: string;
  };
  customer: {
    business_name: string;
    customer_code: string;
    billing_address: string | null;
    primary_phone: string | null;
    primary_email: string | null;
  } | null;
  opportunity: {
    opportunity_code: string;
    title: string;
  } | null;
  creatorName: string;
}

export async function listSalesQuotesForOpportunity(
  ctx: AuthContext,
  opportunityId: string
): Promise<SalesQuoteView[]> {
  requirePermission(ctx, "crm", "view");
  const supabase = await createServerSupabaseClient();

  const { data: quotes, error } = await supabase
    .from("sales_quotes")
    .select("*")
    .eq("company_id", ctx.company.id)
    .eq("opportunity_id", opportunityId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(`Failed to fetch quotes: ${error.message}`);
  }

  const quoteRows = (quotes ?? []) as SalesQuoteRow[];
  if (quoteRows.length === 0) return [];

  const quoteIds = quoteRows.map((q) => q.id);
  const creatorIds = [
    ...new Set(quoteRows.map((q) => q.created_by).filter(Boolean) as string[]),
  ];

  const [{ data: itemsData }, { data: empsData }] = await Promise.all([
    supabase
      .from("sales_quote_items")
      .select("*")
      .eq("company_id", ctx.company.id)
      .in("quote_id", quoteIds)
      .order("sort_order", { ascending: true }),
    creatorIds.length > 0
      ? supabase
          .from("employees")
          .select("id, full_name")
          .eq("company_id", ctx.company.id)
          .in("id", creatorIds)
      : Promise.resolve({ data: [] }),
  ]);

  const itemsByQuote = new Map<string, SalesQuoteItemRow[]>();
  for (const item of (itemsData ?? []) as SalesQuoteItemRow[]) {
    const arr = itemsByQuote.get(item.quote_id) ?? [];
    arr.push(item);
    itemsByQuote.set(item.quote_id, arr);
  }

  const empLookup = new Map<string, { id: string; full_name: string }>();
  for (const emp of (empsData ?? []) as Array<{ id: string; full_name: string }>) {
    empLookup.set(emp.id, emp);
  }

  return quoteRows.map((q) => ({
    ...q,
    items: itemsByQuote.get(q.id) ?? [],
    creator: q.created_by ? (empLookup.get(q.created_by) ?? null) : null,
  }));
}

export async function createSalesQuote(
  ctx: AuthContext,
  input: z.infer<typeof createSalesQuoteSchema>
): Promise<SalesQuoteView> {
  requirePermission(ctx, "crm", "create");
  const supabase = await createServerSupabaseClient();

  const { data: opp } = await supabase
    .from("sales_opportunities")
    .select("id, title, customer_id, currency")
    .eq("company_id", ctx.company.id)
    .eq("id", input.opportunityId)
    .is("deleted_at", null)
    .maybeSingle<{
      id: string;
      title: string;
      customer_id: string | null;
      currency: string;
    }>();

  if (!opp) {
    throw new NotFoundError("Sales opportunity");
  }

  const totals = calculateQuoteTotals(input.items, input.taxRate);
  const quoteNumber = await generateNextScopedCode(supabase, {
    table: "sales_quotes",
    column: "quote_number",
    companyId: ctx.company.id,
    prefix: `QT-${new Date().getFullYear()}`,
    padLength: 4,
  });

  const { data: quote, error: insertError } = await supabase
    .from("sales_quotes")
    .insert({
      company_id: ctx.company.id,
      quote_number: quoteNumber,
      opportunity_id: opp.id,
      customer_id: opp.customer_id,
      title: input.title,
      status: "draft",
      valid_until: input.validUntil || null,
      currency: opp.currency || ctx.company.currency || "INR",
      tax_rate: input.taxRate,
      subtotal: totals.subtotal,
      tax_amount: totals.taxAmount,
      total_amount: totals.totalAmount,
      terms_notes: input.termsNotes || null,
      created_by: ctx.employee.id,
      updated_by: ctx.employee.id,
    })
    .select("*")
    .single<SalesQuoteRow>();

  if (insertError || !quote) {
    throw new Error(
      `Failed to create quotation: ${insertError?.message ?? "Unknown error"}`
    );
  }

  const itemsPayload = input.items.map((item, idx) => ({
    company_id: ctx.company.id,
    quote_id: quote.id,
    product_id: item.productId || null,
    item_name: item.itemName,
    sku_snapshot: item.skuSnapshot || null,
    description: item.description || null,
    quantity: item.quantity,
    unit_price: item.unitPrice,
    discount_pct: item.discountPct ?? 0,
    line_total: totals.lineTotals[idx] ?? 0,
    sort_order: idx,
  }));

  const { data: insertedItems, error: itemsError } = await supabase
    .from("sales_quote_items")
    .insert(itemsPayload)
    .select("*");

  if (itemsError) {
    throw new Error(`Failed to save quotation items: ${itemsError.message}`);
  }

  const sideEffects: Array<PromiseLike<unknown>> = [
    logActivity(ctx, {
      action: "sales_quote.created",
      summary: `Prepared quotation ${quote.quote_number} (${quote.currency} ${totals.totalAmount.toLocaleString("en-IN")}) for "${opp.title}"`,
      entityType: "opportunity",
      entityId: opp.id,
      customerId: opp.customer_id,
    }),
    writeAuditLog(ctx, {
      action: "sales_quote.created",
      entityType: "sales_quote",
      entityId: quote.id,
      newValues: {
        quote_number: quote.quote_number,
        opportunity_id: opp.id,
        total_amount: totals.totalAmount,
      },
    }),
    supabase.from("customer_interactions").insert({
      company_id: ctx.company.id,
      customer_id: opp.customer_id,
      opportunity_id: opp.id,
      interaction_type: "discussion",
      summary: `Prepared quotation ${quote.quote_number} (${quote.currency} ${totals.totalAmount.toLocaleString("en-IN")})`,
      employee_id: ctx.employee.id,
    }),
  ];

  if (input.syncOpportunityValue && totals.totalAmount > 0) {
    sideEffects.push(
      supabase
        .from("sales_opportunities")
        .update({
          estimated_value: totals.totalAmount,
          updated_by: ctx.employee.id,
        })
        .eq("company_id", ctx.company.id)
        .eq("id", opp.id)
    );
  }

  await Promise.all(sideEffects);

  return {
    ...quote,
    items: (insertedItems ?? []) as SalesQuoteItemRow[],
    creator: { id: ctx.employee.id, full_name: ctx.employee.full_name },
  };
}

export async function updateSalesQuoteStatus(
  ctx: AuthContext,
  input: z.infer<typeof updateSalesQuoteStatusSchema>
): Promise<SalesQuoteRow> {
  requirePermission(ctx, "crm", "edit");
  const supabase = await createServerSupabaseClient();

  const { data: existing } = await supabase
    .from("sales_quotes")
    .select("*")
    .eq("company_id", ctx.company.id)
    .eq("id", input.quoteId)
    .is("deleted_at", null)
    .maybeSingle<SalesQuoteRow>();

  if (!existing) {
    throw new NotFoundError("Quotation");
  }

  if (existing.status === input.status) {
    return existing;
  }

  const nowIso = new Date().toISOString();
  const patch: Record<string, unknown> = {
    status: input.status,
    updated_by: ctx.employee.id,
  };
  if (input.status === "sent" && !existing.sent_at) {
    patch.sent_at = nowIso;
  }
  if (input.status === "accepted" && !existing.accepted_at) {
    patch.accepted_at = nowIso;
  }

  const { data: updated, error } = await supabase
    .from("sales_quotes")
    .update(patch)
    .eq("company_id", ctx.company.id)
    .eq("id", existing.id)
    .select("*")
    .single<SalesQuoteRow>();

  if (error || !updated) {
    throw new Error(`Failed to update quotation status: ${error?.message ?? "Unknown"}`);
  }

  await Promise.all([
    logActivity(ctx, {
      action: "sales_quote.status_updated",
      summary: `Marked quotation ${updated.quote_number} as ${input.status}`,
      entityType: "opportunity",
      entityId: updated.opportunity_id,
      customerId: updated.customer_id,
    }),
    writeAuditLog(ctx, {
      action: "sales_quote.status_updated",
      entityType: "sales_quote",
      entityId: updated.id,
      previousValues: { status: existing.status },
      newValues: { status: input.status },
    }),
  ]);

  return updated;
}

export async function getSalesQuoteDetail(
  ctx: AuthContext,
  quoteId: string
): Promise<SalesQuotePdfDetail> {
  requirePermission(ctx, "crm", "view");
  const supabase = await createServerSupabaseClient();

  const { data: quote } = await supabase
    .from("sales_quotes")
    .select("*")
    .eq("company_id", ctx.company.id)
    .eq("id", quoteId)
    .is("deleted_at", null)
    .maybeSingle<SalesQuoteRow>();

  if (!quote) {
    throw new NotFoundError("Quotation");
  }

  const [itemsRes, custRes, oppRes, empRes] = await Promise.all([
    supabase
      .from("sales_quote_items")
      .select("*")
      .eq("company_id", ctx.company.id)
      .eq("quote_id", quote.id)
      .order("sort_order", { ascending: true }),
    quote.customer_id
      ? supabase
          .from("customers")
          .select(
            "business_name, customer_code, billing_address, primary_phone, primary_email"
          )
          .eq("company_id", ctx.company.id)
          .eq("id", quote.customer_id)
          .maybeSingle<{
            business_name: string;
            customer_code: string;
            billing_address: string | null;
            primary_phone: string | null;
            primary_email: string | null;
          }>()
      : Promise.resolve({ data: null }),
    supabase
      .from("sales_opportunities")
      .select("opportunity_code, title, lead_id")
      .eq("company_id", ctx.company.id)
      .eq("id", quote.opportunity_id)
      .maybeSingle<{ opportunity_code: string; title: string; lead_id: string | null }>(),
    quote.created_by
      ? supabase
          .from("employees")
          .select("full_name")
          .eq("company_id", ctx.company.id)
          .eq("id", quote.created_by)
          .maybeSingle<{ full_name: string }>()
      : Promise.resolve({ data: null }),
  ]);

  if (itemsRes.error) {
    throw new ValidationError(`Could not read quote items: ${itemsRes.error.message}`);
  }

  let customerFallback = custRes.data ?? null;
  if (!customerFallback && oppRes.data?.lead_id) {
    const { data: leadRow } = await supabase
      .from("leads")
      .select("business_name, lead_name, lead_code, address, city, phone, email")
      .eq("company_id", ctx.company.id)
      .eq("id", oppRes.data.lead_id)
      .maybeSingle<{
        business_name: string | null;
        lead_name: string;
        lead_code: string;
        address: string | null;
        city: string | null;
        phone: string | null;
        email: string | null;
      }>();
    if (leadRow) {
      customerFallback = {
        business_name: leadRow.business_name || leadRow.lead_name,
        customer_code: leadRow.lead_code,
        billing_address:
          [leadRow.address, leadRow.city].filter(Boolean).join(", ") || null,
        primary_phone: leadRow.phone,
        primary_email: leadRow.email,
      };
    }
  }

  return {
    quote,
    items: (itemsRes.data ?? []) as SalesQuoteItemRow[],
    company: {
      name: ctx.company.name,
      contact_email: ctx.company.contact_email,
      contact_phone: ctx.company.contact_phone,
      currency: ctx.company.currency,
    },
    customer: customerFallback,
    opportunity: oppRes.data
      ? { opportunity_code: oppRes.data.opportunity_code, title: oppRes.data.title }
      : null,
    creatorName: empRes.data?.full_name ?? ctx.employee.full_name,
  };
}

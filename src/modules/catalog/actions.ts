"use server";

import { revalidatePath } from "next/cache";
import { requireActionAuthContext } from "@/core/auth/context";
import { toActionError, type ActionResult } from "@/core/errors/app-error";
import {
  adjustStockSchema,
  createKbArticleSchema,
  createKbShareLinkSchema,
  createMachineSchema,
  createProductSchema,
  linkCompatibilitySchema,
  updateKbArticleSchema,
  updateMachineSchema,
  updateProductSchema,
} from "./schemas";
import {
  adjustProductStock,
  archiveKbArticle,
  createKbArticle,
  createKbShareLink,
  createMachine,
  createProduct,
  linkCompatibleProduct,
  unlinkCompatibleProduct,
  updateKbArticle,
  updateMachine,
  updateProduct,
} from "./service";

function revalidateCatalogPaths(customerId?: string | null) {
  revalidatePath("/catalog");
  revalidatePath("/machines");
  revalidatePath("/knowledge");
  revalidatePath("/service/tickets");
  revalidatePath("/service/my-day");
  if (customerId) {
    revalidatePath(`/customers/${customerId}`);
  }
}

export async function createProductAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = createProductSchema.parse(raw);
    const created = await createProduct(ctx, parsed);
    revalidateCatalogPaths();
    return { ok: true, data: { id: created.id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function updateProductAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = updateProductSchema.parse(raw);
    const updated = await updateProduct(ctx, parsed);
    revalidateCatalogPaths();
    revalidatePath(`/catalog/${updated.id}`);
    return { ok: true, data: { id: updated.id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function adjustProductStockAction(
  raw: unknown
): Promise<ActionResult<{ id: string; stockQty: number }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = adjustStockSchema.parse(raw);
    const updated = await adjustProductStock(ctx, parsed);
    revalidateCatalogPaths();
    revalidatePath(`/catalog/${updated.id}`);
    return {
      ok: true,
      data: { id: updated.id, stockQty: Number(updated.stock_qty) },
    };
  } catch (err) {
    return toActionError(err);
  }
}

export async function linkCompatibleProductAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = linkCompatibilitySchema.parse(raw);
    const link = await linkCompatibleProduct(ctx, parsed);
    revalidatePath(`/catalog/${parsed.machineProductId}`);
    revalidatePath(`/catalog/${parsed.compatibleProductId}`);
    return { ok: true, data: { id: link.id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function unlinkCompatibleProductAction(
  linkId: string,
  productId: string
): Promise<ActionResult<{ deleted: boolean }>> {
  try {
    const ctx = await requireActionAuthContext();
    await unlinkCompatibleProduct(ctx, linkId);
    revalidatePath(`/catalog/${productId}`);
    return { ok: true, data: { deleted: true } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function createMachineAction(
  raw: unknown
): Promise<ActionResult<{ id: string; machineCode: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = createMachineSchema.parse(raw);
    const created = await createMachine(ctx, parsed);
    revalidateCatalogPaths(created.customer_id);
    return {
      ok: true,
      data: { id: created.id, machineCode: created.machine_code },
    };
  } catch (err) {
    return toActionError(err);
  }
}

export async function updateMachineAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = updateMachineSchema.parse(raw);
    const updated = await updateMachine(ctx, parsed);
    revalidateCatalogPaths(updated.customer_id);
    revalidatePath(`/machines/${updated.id}`);
    return { ok: true, data: { id: updated.id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function createKbArticleAction(
  raw: unknown
): Promise<ActionResult<{ id: string; articleCode: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = createKbArticleSchema.parse(raw);
    const created = await createKbArticle(ctx, parsed);
    revalidatePath("/knowledge");
    revalidatePath("/service/my-day");
    if (created.product_id) {
      revalidatePath(`/catalog/${created.product_id}`);
    }
    return {
      ok: true,
      data: { id: created.id, articleCode: created.article_code },
    };
  } catch (err) {
    return toActionError(err);
  }
}

export async function updateKbArticleAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = updateKbArticleSchema.parse(raw);
    const updated = await updateKbArticle(ctx, parsed);
    revalidatePath("/knowledge");
    revalidatePath(`/knowledge/${updated.id}`);
    return { ok: true, data: { id: updated.id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function archiveKbArticleAction(
  articleId: string
): Promise<ActionResult<{ archived: boolean }>> {
  try {
    const ctx = await requireActionAuthContext();
    await archiveKbArticle(ctx, articleId);
    revalidatePath("/knowledge");
    return { ok: true, data: { archived: true } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function createKbShareLinkAction(
  raw: unknown
): Promise<
  ActionResult<{
    token: string;
    sharePath: string;
    shareUrl: string;
    whatsappUrl: string;
  }>
> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = createKbShareLinkSchema.parse(raw);
    const created = await createKbShareLink(ctx, parsed);
    const appUrl =
      process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || "http://localhost:3000";
    const shareUrl = `${appUrl}${created.sharePath}`;
    const label = created.article.product?.name
      ? `${created.article.title} (${created.article.product.name})`
      : created.article.title;
    const whatsappText = encodeURIComponent(
      `Hello, please find ${ctx.company.name} machine details, brochure & media for *${label}* here:\n${shareUrl}`
    );
    return {
      ok: true,
      data: {
        token: created.link.token,
        sharePath: created.sharePath,
        shareUrl,
        whatsappUrl: `https://wa.me/?text=${whatsappText}`,
      },
    };
  } catch (err) {
    return toActionError(err);
  }
}

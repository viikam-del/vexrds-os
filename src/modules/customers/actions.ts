"use server";

import { revalidatePath } from "next/cache";
import { requireActionAuthContext, requirePermission } from "@/core/auth/context";
import { addEntityComment } from "@/core/comments/comments-service";
import { toActionError, type ActionResult } from "@/core/errors/app-error";
import {
  createCustomerSchema,
  customerContactSchema,
  customerLocationSchema,
  updateCustomerSchema,
} from "./schemas";
import {
  addCustomerContact,
  addCustomerLocation,
  archiveCustomer,
  checkCustomerDuplicates,
  createCustomer,
  updateCustomer,
} from "./service";
import type { DuplicateMatch } from "./duplicate-check";

export async function checkDuplicatesAction(input: {
  businessName: string;
  primaryPhone?: string;
  primaryEmail?: string;
}): Promise<ActionResult<DuplicateMatch[]>> {
  try {
    const ctx = await requireActionAuthContext();
    const matches = await checkCustomerDuplicates(ctx, input);
    return { ok: true, data: matches };
  } catch (err) {
    return toActionError(err);
  }
}

export async function createCustomerAction(
  raw: unknown
): Promise<ActionResult<{ id: string; customerCode: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = createCustomerSchema.parse(raw);
    const created = await createCustomer(ctx, parsed);
    revalidatePath("/customers");
    return {
      ok: true,
      data: { id: created.id, customerCode: created.customer_code },
    };
  } catch (err) {
    return toActionError(err);
  }
}

export async function updateCustomerAction(
  customerId: string,
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = updateCustomerSchema.parse(raw);
    const updated = await updateCustomer(ctx, customerId, parsed);
    revalidatePath("/customers");
    revalidatePath(`/customers/${customerId}`);
    return { ok: true, data: { id: updated.id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function archiveCustomerAction(
  customerId: string
): Promise<ActionResult<void>> {
  try {
    const ctx = await requireActionAuthContext();
    await archiveCustomer(ctx, customerId);
    revalidatePath("/customers");
    return { ok: true, data: undefined };
  } catch (err) {
    return toActionError(err);
  }
}

export async function addCustomerContactAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = customerContactSchema.parse(raw);
    const contact = await addCustomerContact(ctx, parsed);
    revalidatePath(`/customers/${parsed.customerId}`);
    return { ok: true, data: { id: contact.id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function addCustomerLocationAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = customerLocationSchema.parse(raw);
    const loc = await addCustomerLocation(ctx, parsed);
    revalidatePath(`/customers/${parsed.customerId}`);
    return { ok: true, data: { id: loc.id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function addCustomerCommentAction(input: {
  customerId: string;
  body: string;
  isInternal: boolean;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    requirePermission(ctx, "customers", "view");
    const comment = await addEntityComment(ctx, {
      entityType: "customer",
      entityId: input.customerId,
      body: input.body,
      isInternal: input.isInternal,
      customerId: input.customerId,
    });
    revalidatePath(`/customers/${input.customerId}`);
    return { ok: true, data: { id: comment.id } };
  } catch (err) {
    return toActionError(err);
  }
}

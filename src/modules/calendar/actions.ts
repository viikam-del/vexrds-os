"use server";

import { revalidatePath } from "next/cache";
import { requireActionAuthContext } from "@/core/auth/context";
import { toActionError, type ActionResult } from "@/core/errors/app-error";
import {
  createCalendarEventSchema,
  createUnavailabilitySchema,
  respondEventInviteSchema,
  updateCalendarEventSchema,
} from "./schemas";
import type { ScheduleConflict } from "./conflict-check";
import {
  checkEmployeeConflicts,
  createCalendarEvent,
  createUnavailability,
  respondToEventInvite,
  updateCalendarEvent,
} from "./service";

export async function checkConflictsAction(input: {
  employeeIds: string[];
  startAt: string;
  endAt: string;
  excludeEventId?: string;
}): Promise<ActionResult<ScheduleConflict[]>> {
  try {
    const ctx = await requireActionAuthContext();
    const conflicts = await checkEmployeeConflicts(ctx, input);
    return { ok: true, data: conflicts };
  } catch (err) {
    return toActionError(err);
  }
}

export async function createCalendarEventAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = createCalendarEventSchema.parse(raw);
    const created = await createCalendarEvent(ctx, parsed);
    revalidatePath("/calendar");
    revalidatePath("/");
    if (created.customer_id) {
      revalidatePath(`/customers/${created.customer_id}`);
    }
    return { ok: true, data: { id: created.id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function updateCalendarEventAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = updateCalendarEventSchema.parse(raw);
    const updated = await updateCalendarEvent(ctx, parsed);
    revalidatePath("/calendar");
    revalidatePath("/");
    if (updated.customer_id) {
      revalidatePath(`/customers/${updated.customer_id}`);
    }
    return { ok: true, data: { id: updated.id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function respondEventInviteAction(
  raw: unknown
): Promise<ActionResult<void>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = respondEventInviteSchema.parse(raw);
    await respondToEventInvite(ctx, parsed);
    revalidatePath("/calendar");
    revalidatePath("/");
    return { ok: true, data: undefined };
  } catch (err) {
    return toActionError(err);
  }
}

export async function createUnavailabilityAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = createUnavailabilitySchema.parse(raw);
    const created = await createUnavailability(ctx, parsed);
    revalidatePath("/calendar");
    return { ok: true, data: { id: created.id } };
  } catch (err) {
    return toActionError(err);
  }
}

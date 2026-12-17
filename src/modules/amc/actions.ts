"use server";

import { revalidatePath } from "next/cache";
import { requireActionAuthContext } from "@/core/auth/context";
import { toActionError, type ActionResult } from "@/core/errors/app-error";
import { createAmcContractSchema } from "./schemas";
import {
  createAmcContract,
  createAmcRenewalOpportunity,
  scheduleAmcPmTicket,
} from "./service";

export async function createAmcContractAction(
  raw: unknown
): Promise<ActionResult<{ id: string; contractNumber: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = createAmcContractSchema.parse(raw);
    const created = await createAmcContract(ctx, parsed);
    revalidatePath("/intelligence/amc");
    revalidatePath("/service");
    revalidatePath(`/customers/${created.customer_id}`);
    revalidatePath(`/machines/${created.machine_id}`);
    return {
      ok: true,
      data: { id: created.id, contractNumber: created.contract_number },
    };
  } catch (err) {
    return toActionError(err);
  }
}

export async function scheduleAmcPmTicketAction(
  contractId: string
): Promise<ActionResult<{ ticketId: string; ticketNumber: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const res = await scheduleAmcPmTicket(ctx, contractId);
    revalidatePath("/intelligence/amc");
    revalidatePath("/service/tickets");
    revalidatePath("/service/dispatch");
    return { ok: true, data: res };
  } catch (err) {
    return toActionError(err);
  }
}

export async function createAmcRenewalOpportunityAction(
  contractId: string
): Promise<ActionResult<{ opportunityId: string; opportunityCode: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const res = await createAmcRenewalOpportunity(ctx, contractId);
    revalidatePath("/intelligence/amc");
    revalidatePath("/crm");
    revalidatePath("/crm/pipeline");
    return { ok: true, data: res };
  } catch (err) {
    return toActionError(err);
  }
}

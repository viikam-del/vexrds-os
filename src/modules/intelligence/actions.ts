"use server";

import { revalidatePath } from "next/cache";
import { requireActionAuthContext } from "@/core/auth/context";
import { toActionError, type ActionResult } from "@/core/errors/app-error";
import {
  askAssistantSchema,
  extractBusinessCardSchema,
  extractVoiceCrmSchema,
  toggleAutomationRuleSchema,
} from "./schemas";
import { answerGroundedQuery, type GroundedAssistantReply } from "./assistant";
import {
  runAutomationRulesNow,
  toggleAutomationRule,
} from "./automation";
import {
  extractBusinessCardData,
  extractVoiceCrmData,
  type ExtractedLeadDraft,
  type ExtractedVoiceCrm,
} from "./extraction";

export async function askAssistantAction(
  raw: unknown
): Promise<ActionResult<GroundedAssistantReply>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = askAssistantSchema.parse(raw);
    const reply = await answerGroundedQuery(ctx, parsed);
    return { ok: true, data: reply };
  } catch (err) {
    return toActionError(err);
  }
}

export async function extractBusinessCardAction(
  raw: unknown
): Promise<ActionResult<{ draft: ExtractedLeadDraft; provider: string }>> {
  try {
    await requireActionAuthContext();
    const parsed = extractBusinessCardSchema.parse(raw);
    const res = await extractBusinessCardData(parsed);
    return { ok: true, data: res };
  } catch (err) {
    return toActionError(err);
  }
}

export async function extractVoiceCrmAction(
  raw: unknown
): Promise<ActionResult<{ extracted: ExtractedVoiceCrm; provider: string }>> {
  try {
    await requireActionAuthContext();
    const parsed = extractVoiceCrmSchema.parse(raw);
    const res = await extractVoiceCrmData({ transcript: parsed.transcript });
    return { ok: true, data: res };
  } catch (err) {
    return toActionError(err);
  }
}

export async function toggleAutomationRuleAction(
  raw: unknown
): Promise<ActionResult<{ id: string; isActive: boolean }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = toggleAutomationRuleSchema.parse(raw);
    const updated = await toggleAutomationRule(ctx, parsed.id, parsed.isActive);
    revalidatePath("/intelligence/predictive");
    return {
      ok: true,
      data: { id: updated.id, isActive: updated.is_active },
    };
  } catch (err) {
    return toActionError(err);
  }
}

export async function runAutomationRulesAction(): Promise<
  ActionResult<{ rulesEvaluated: number; notificationsCreated: number }>
> {
  try {
    const ctx = await requireActionAuthContext();
    const res = await runAutomationRulesNow(ctx);
    revalidatePath("/intelligence/predictive");
    revalidatePath("/management");
    return { ok: true, data: res };
  } catch (err) {
    return toActionError(err);
  }
}

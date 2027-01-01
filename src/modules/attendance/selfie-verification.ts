import { hasPermission, resolveEffectivePermissions } from "@/core/auth/permissions";
import type { AuthContext } from "@/core/auth/context";
import { writeAuditLog } from "@/core/audit/audit-service";
import { createAdminSupabaseClient, createServerSupabaseClient } from "@/core/db/server";
import { dispatchWebPushForNotifications } from "@/core/notifications/push-service";
import type { OverrideEffect, VerificationStatus } from "@/core/db/types";
import { NotFoundError, PermissionError, ValidationError } from "@/core/errors/app-error";
import { callGeminiText } from "@/modules/intelligence/gemini-client";

const ATTENDANCE_SELFIE_BUCKET = "attendance-selfies";
const VERIFY_TIMEOUT_MS = 8_000;

export interface ParsedSelfieVerification {
  verdict: Extract<VerificationStatus, "verified" | "mismatch" | "failed">;
  score: number | null;
  reason: string;
}

function inferImageMimeType(path: string, blobType?: string): "image/jpeg" | "image/webp" {
  const lowerType = (blobType ?? "").toLowerCase();
  if (lowerType.includes("webp") || path.toLowerCase().endsWith(".webp")) {
    return "image/webp";
  }
  return "image/jpeg";
}

function clampScore(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const clamped = Math.min(1, Math.max(0, value));
  return Math.round(clamped * 10_000) / 10_000;
}

/**
 * Pure parser for Gemini selfie verification JSON responses.
 * Safely maps malformed or inconclusive outputs to `failed` rather than false `mismatch`.
 */
export function parseSelfieVerificationResponse(
  rawText: string
): ParsedSelfieVerification {
  const cleaned = rawText
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        parsed = JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
      } catch {
        parsed = null;
      }
    }
  }

  if (!parsed || typeof parsed !== "object") {
    return {
      verdict: "failed",
      score: null,
      reason: "Could not parse AI verification output.",
    };
  }

  const score = clampScore(parsed.score ?? parsed.confidence);
  const rawStatus =
    typeof parsed.status === "string" ? parsed.status.trim().toLowerCase() : "";
  const samePerson =
    typeof parsed.same_person === "boolean" ? parsed.same_person : null;
  const reason =
    typeof parsed.reason === "string" && parsed.reason.trim()
      ? parsed.reason.trim().slice(0, 140)
      : "";

  if (rawStatus === "failed") {
    return {
      verdict: "failed",
      score: null,
      reason: reason || "Face not clearly visible for comparison.",
    };
  }

  if (samePerson === false || rawStatus === "mismatch") {
    return {
      verdict: "mismatch",
      score: score ?? 0.2,
      reason: reason || "Selfie does not match employee reference photo.",
    };
  }

  if (samePerson === true || rawStatus === "verified") {
    if (score !== null && score < 0.55) {
      return {
        verdict: "mismatch",
        score,
        reason: reason || "Low confidence match against reference photo.",
      };
    }
    return {
      verdict: "verified",
      score: score ?? 0.9,
      reason: reason || "Matches employee reference photo.",
    };
  }

  return {
    verdict: "failed",
    score: null,
    reason: reason || "Inconclusive face comparison result.",
  };
}

/**
 * Compares a checkpoint selfie against the employee's reference selfie via Gemini
 * and persists `verification_status` and `verification_score` server-side.
 * Never throws on AI errors — marks `failed` so attendance punches are never blocked.
 */
export async function runGeminiSelfieVerification(params: {
  companyId: string;
  employeeId: string;
  employeeName: string;
  checkpointId: string;
  selfieStoragePath: string;
  referenceSelfiePath: string;
}): Promise<{
  status: VerificationStatus;
  score: number | null;
  reason: string;
}> {
  if (!process.env.GEMINI_API_KEY) {
    return {
      status: "not_checked",
      score: null,
      reason: "GEMINI_API_KEY is not configured.",
    };
  }

  if (
    !params.selfieStoragePath.startsWith(`${params.companyId}/`) ||
    !params.referenceSelfiePath.startsWith(`${params.companyId}/`) ||
    params.selfieStoragePath.includes("..") ||
    params.referenceSelfiePath.includes("..")
  ) {
    return {
      status: "failed",
      score: null,
      reason: "Invalid selfie storage path.",
    };
  }

  let admin;
  try {
    admin = createAdminSupabaseClient();
  } catch {
    return {
      status: "not_checked",
      score: null,
      reason: "Administrative client unavailable for verification update.",
    };
  }

  try {
    const [refRes, punchRes] = await Promise.all([
      admin.storage
        .from(ATTENDANCE_SELFIE_BUCKET)
        .download(params.referenceSelfiePath),
      admin.storage
        .from(ATTENDANCE_SELFIE_BUCKET)
        .download(params.selfieStoragePath),
    ]);

    if (refRes.error || !refRes.data || punchRes.error || !punchRes.data) {
      await admin
        .from("location_checkpoints")
        .update({ verification_status: "failed", verification_score: null })
        .eq("company_id", params.companyId)
        .eq("id", params.checkpointId);
      return {
        status: "failed",
        score: null,
        reason: "Could not download selfies from private storage.",
      };
    }

    const [refBuf, punchBuf] = await Promise.all([
      refRes.data.arrayBuffer(),
      punchRes.data.arrayBuffer(),
    ]);

    const refMime = inferImageMimeType(params.referenceSelfiePath, refRes.data.type);
    const punchMime = inferImageMimeType(params.selfieStoragePath, punchRes.data.type);

    const aiRes = await callGeminiText({
      systemInstruction:
        "You are an attendance identity verification assistant. Compare Image 1 (reference photo of the employee) with Image 2 (live punch selfie). Account for lighting, eyewear, facial hair changes, or camera angle. Only mark mismatch when clearly a different person. Mark failed if either face is obscured, too blurry, or missing. Respond with STRICT JSON ONLY: {\"same_person\": boolean, \"status\": \"verified\" | \"mismatch\" | \"failed\", \"score\": number_between_0_and_1, \"reason\": \"short phrase\"}.",
      input: [
        {
          type: "text",
          text: `Compare Reference Photo (first image) and Punch Selfie (second image) for ${params.employeeName}.`,
        },
        {
          type: "image",
          data: Buffer.from(refBuf).toString("base64"),
          mime_type: refMime,
        },
        {
          type: "image",
          data: Buffer.from(punchBuf).toString("base64"),
          mime_type: punchMime,
        },
      ],
      temperature: 0.1,
      timeoutMs: VERIFY_TIMEOUT_MS,
    });

    const parsed = parseSelfieVerificationResponse(aiRes.text);

    await admin
      .from("location_checkpoints")
      .update({
        verification_status: parsed.verdict,
        verification_score: parsed.score,
      })
      .eq("company_id", params.companyId)
      .eq("id", params.checkpointId);

    if (parsed.verdict === "mismatch") {
      const { data: empRows } = await admin
        .from("employees")
        .select(
          `
          id, status, deleted_at,
          employee_roles (role:roles (role_permissions (permission:permissions (module, action)))),
          employee_permission_overrides (effect, permission:permissions (module, action))
        `
        )
        .eq("company_id", params.companyId)
        .eq("status", "active")
        .is("deleted_at", null);

      const recipientIds: string[] = [];
      for (const empRow of (empRows ?? []) as unknown as Array<{
        id: string;
        status: string;
        deleted_at: string | null;
        employee_roles: Array<{
          role: {
            role_permissions: Array<{
              permission: { module: string; action: string } | null;
            }> | null;
          } | null;
        }> | null;
        employee_permission_overrides: Array<{
          effect: OverrideEffect;
          permission: { module: string; action: string } | null;
        }> | null;
      }>) {
        if (empRow.id === params.employeeId) continue;
        const roleGrants = (empRow.employee_roles ?? []).flatMap((er) =>
          (er.role?.role_permissions ?? [])
            .map((rp) => rp.permission)
            .filter((p): p is { module: string; action: string } => Boolean(p))
        );
        const overrides = (empRow.employee_permission_overrides ?? [])
          .filter((ov) => Boolean(ov.permission))
          .map((ov) => ({
            effect: ov.effect,
            module: ov.permission!.module,
            action: ov.permission!.action,
          }));
        const eff = resolveEffectivePermissions({
          employeeStatus: empRow.status,
          deletedAt: empRow.deleted_at,
          roleGrants,
          overrides,
        });
        if (hasPermission(eff, "attendance", "view_pii")) {
          recipientIds.push(empRow.id);
        }
      }

      if (recipientIds.length > 0) {
        await admin.from("notifications").insert(
          recipientIds.map((recipientEmployeeId) => ({
            company_id: params.companyId,
            recipient_employee_id: recipientEmployeeId,
            type: "attendance_selfie_mismatch",
            title: `Selfie mismatch flagged: ${params.employeeName}`,
            body: parsed.reason,
            entity_type: "location_checkpoint",
            entity_id: params.checkpointId,
            action_url: "/admin/attendance?tab=today",
          }))
        );
        await dispatchWebPushForNotifications(
          recipientIds.map((recipientEmployeeId) => ({
            companyId: params.companyId,
            recipientEmployeeId,
            type: "attendance_selfie_mismatch",
            title: `Selfie mismatch flagged: ${params.employeeName}`,
            body: parsed.reason,
            entityId: params.checkpointId,
            actionUrl: "/admin/attendance?tab=today",
          }))
        ).catch(() => {});
      }
    }

    return {
      status: parsed.verdict,
      score: parsed.score,
      reason: parsed.reason,
    };
  } catch {
    await admin
      .from("location_checkpoints")
      .update({ verification_status: "failed", verification_score: null })
      .eq("company_id", params.companyId)
      .eq("id", params.checkpointId);

    return {
      status: "failed",
      score: null,
      reason: "AI selfie check failed or timed out.",
    };
  }
}

/**
 * Authorized on-demand verification / re-verification for an existing checkpoint selfie.
 */
export async function verifyCheckpointSelfieOnDemand(
  ctx: AuthContext,
  checkpointId: string
): Promise<{
  checkpointId: string;
  status: VerificationStatus;
  score: number | null;
  reason: string;
}> {
  if (
    !hasPermission(ctx.permissions, "attendance", "view_pii") &&
    !hasPermission(ctx.permissions, "attendance", "manage")
  ) {
    throw new PermissionError("attendance", "view_pii");
  }

  const supabase = await createServerSupabaseClient();
  const { data: cp, error: cpErr } = await supabase
    .from("location_checkpoints")
    .select("id, employee_id")
    .eq("company_id", ctx.company.id)
    .eq("id", checkpointId)
    .maybeSingle<{ id: string; employee_id: string }>();

  if (cpErr || !cp) {
    throw new NotFoundError("Checkpoint");
  }

  const [{ data: piiRows }, { data: profile }, { data: emp }] = await Promise.all([
    supabase.rpc("get_checkpoint_pii", { p_checkpoint_ids: [cp.id] }),
    supabase
      .from("employee_attendance_profiles")
      .select("reference_selfie_path")
      .eq("company_id", ctx.company.id)
      .eq("employee_id", cp.employee_id)
      .maybeSingle<{ reference_selfie_path: string | null }>(),
    supabase
      .from("employees")
      .select("full_name")
      .eq("company_id", ctx.company.id)
      .eq("id", cp.employee_id)
      .maybeSingle<{ full_name: string }>(),
  ]);

  const selfiePath =
    ((piiRows ?? []) as Array<{ selfie_storage_path: string | null }>)[0]
      ?.selfie_storage_path ?? null;

  if (!selfiePath) {
    throw new ValidationError("This checkpoint does not have an attached selfie.");
  }
  if (!profile?.reference_selfie_path) {
    throw new ValidationError(
      "Upload a reference photo for this employee in Attendance Setup before running AI verification."
    );
  }

  const result = await runGeminiSelfieVerification({
    companyId: ctx.company.id,
    employeeId: cp.employee_id,
    employeeName: emp?.full_name ?? "Employee",
    checkpointId: cp.id,
    selfieStoragePath: selfiePath,
    referenceSelfiePath: profile.reference_selfie_path,
  });

  await writeAuditLog(ctx, {
    action: "attendance_selfie.verified",
    entityType: "location_checkpoint",
    entityId: cp.id,
    newValues: {
      verification_status: result.status,
      verification_score: result.score,
    },
    metadata: {
      employee_id: cp.employee_id,
      reason: result.reason,
    },
  });

  return {
    checkpointId: cp.id,
    ...result,
  };
}

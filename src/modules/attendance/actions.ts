"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireActionAuthContext } from "@/core/auth/context";
import {
  toActionError,
  ValidationError,
  type ActionResult,
} from "@/core/errors/app-error";
import {
  adjustLeaveBalanceSchema,
  createHolidaySchema,
  createLeaveRequestSchema,
  createRegularizationSchema,
  decideCompOffSchema,
  decideLeaveSchema,
  manualOverrideSchema,
  pinCustomerLocationSchema,
  punchCheckpointSchema,
  updatePolicySchema,
  upsertEmployeeProfileSchema,
} from "./schemas";
import {
  runAttendanceAlertsNow,
  type RunAttendanceAlertsResult,
} from "./alerts-runner";
import { verifyCheckpointSelfieOnDemand } from "./selfie-verification";
import {
  adjustLeaveBalance,
  applyManualOverride,
  decideCompOffProposal,
  decideLeaveRequest,
  deleteCompanyHoliday,
  getSignedSelfieUrl,
  pinCustomerLocationCoords,
  recordPunchCheckpoint,
  submitLeaveRequest,
  submitRegularizationRequest,
  uploadAttendanceSelfie,
  uploadEmployeeReferenceSelfie,
  upsertAttendancePolicy,
  upsertCompanyHoliday,
  upsertEmployeeAttendanceProfile,
  type PunchCheckpointResult,
  type UploadSelfieResult,
} from "./service";

function revalidateAttendancePaths() {
  revalidatePath("/attendance");
  revalidatePath("/admin/attendance");
  revalidatePath("/calendar");
  revalidatePath("/service/dispatch");
  revalidatePath("/service/my-day");
  revalidatePath("/management/approvals");
}

function parseInput<S extends z.ZodType>(
  schema: S,
  raw: unknown
): z.infer<S> {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Invalid input.",
      parsed.error.flatten()
    );
  }
  return parsed.data;
}

export async function updateAttendancePolicyAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = parseInput(updatePolicySchema, raw);
    const saved = await upsertAttendancePolicy(ctx, parsed);
    revalidateAttendancePaths();
    return { ok: true, data: { id: saved.id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function upsertEmployeeAttendanceProfileAction(
  raw: unknown
): Promise<ActionResult<{ employeeId: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = parseInput(upsertEmployeeProfileSchema, raw);
    const saved = await upsertEmployeeAttendanceProfile(ctx, parsed);
    revalidateAttendancePaths();
    return { ok: true, data: { employeeId: saved.employee_id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function recordPunchCheckpointAction(
  raw: unknown,
  selfieFormData?: FormData
): Promise<ActionResult<PunchCheckpointResult>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = parseInput(punchCheckpointSchema, raw);

    let selfieFile: { blob: Blob; mimeType?: string } | null = null;
    if (selfieFormData) {
      const candidate = selfieFormData.get("file");
      if (candidate instanceof Blob && candidate.size > 0) {
        selfieFile = { blob: candidate, mimeType: candidate.type };
      }
    }

    const result = await recordPunchCheckpoint(ctx, parsed, { selfieFile });
    revalidateAttendancePaths();
    return { ok: true, data: result };
  } catch (err) {
    return toActionError(err);
  }
}

export async function uploadAttendanceSelfieAction(
  formData: FormData
): Promise<ActionResult<UploadSelfieResult>> {
  try {
    const ctx = await requireActionAuthContext();
    const file = formData.get("file");
    const checkpointDate = formData.get("checkpointDate");
    const checkpointId = formData.get("checkpointId");

    if (!(file instanceof Blob)) {
      throw new ValidationError("Selfie image file is required.");
    }
    if (typeof checkpointDate !== "string" || !checkpointDate.trim()) {
      throw new ValidationError("checkpointDate (YYYY-MM-DD) is required.");
    }

    const result = await uploadAttendanceSelfie(ctx, {
      blob: file,
      mimeType: file.type,
      checkpointDate: checkpointDate.trim(),
      checkpointId:
        typeof checkpointId === "string" && checkpointId.trim()
          ? checkpointId.trim()
          : undefined,
    });
    return { ok: true, data: result };
  } catch (err) {
    return toActionError(err);
  }
}

export async function getSignedSelfieUrlAction(
  checkpointId: string
): Promise<ActionResult<{ url: string | null }>> {
  try {
    const ctx = await requireActionAuthContext();
    const url = await getSignedSelfieUrl(ctx, checkpointId);
    return { ok: true, data: { url } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function applyManualOverrideAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = parseInput(manualOverrideSchema, raw);
    const saved = await applyManualOverride(ctx, parsed);
    revalidateAttendancePaths();
    return { ok: true, data: { id: saved.id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function upsertCompanyHolidayAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = parseInput(createHolidaySchema, raw);
    const saved = await upsertCompanyHoliday(ctx, parsed);
    revalidateAttendancePaths();
    return { ok: true, data: { id: saved.id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function deleteCompanyHolidayAction(
  holidayId: string
): Promise<ActionResult<void>> {
  try {
    const ctx = await requireActionAuthContext();
    await deleteCompanyHoliday(ctx, holidayId);
    revalidateAttendancePaths();
    return { ok: true, data: undefined };
  } catch (err) {
    return toActionError(err);
  }
}

export async function adjustLeaveBalanceAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = parseInput(adjustLeaveBalanceSchema, raw);
    const saved = await adjustLeaveBalance(ctx, parsed);
    revalidateAttendancePaths();
    return { ok: true, data: { id: saved.id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function submitLeaveRequestAction(
  raw: unknown
): Promise<ActionResult<{ id: string; approvalRequestId: string | null }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = parseInput(createLeaveRequestSchema, raw);
    const created = await submitLeaveRequest(ctx, parsed);
    revalidateAttendancePaths();
    return {
      ok: true,
      data: {
        id: created.id,
        approvalRequestId: created.approval_request_id,
      },
    };
  } catch (err) {
    return toActionError(err);
  }
}

export async function decideLeaveRequestAction(
  raw: unknown
): Promise<ActionResult<{ id: string; status: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = parseInput(decideLeaveSchema, raw);
    const updated = await decideLeaveRequest(ctx, parsed);
    revalidateAttendancePaths();
    return { ok: true, data: { id: updated.id, status: updated.status } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function submitRegularizationRequestAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = parseInput(createRegularizationSchema, raw);
    const created = await submitRegularizationRequest(ctx, parsed);
    revalidateAttendancePaths();
    return { ok: true, data: { id: created.id } };
  } catch (err) {
    return toActionError(err);
  }
}

export async function pinCustomerLocationCoordsAction(
  raw: unknown
): Promise<ActionResult<{ id: string; lat: number | null; lng: number | null }>> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = parseInput(pinCustomerLocationSchema, raw);
    const pinned = await pinCustomerLocationCoords(ctx, parsed);
    revalidateAttendancePaths();
    return {
      ok: true,
      data: {
        id: pinned.id,
        lat: pinned.lat ?? null,
        lng: pinned.lng ?? null,
      },
    };
  } catch (err) {
    return toActionError(err);
  }
}

export async function runAttendanceAlertsAction(): Promise<
  ActionResult<RunAttendanceAlertsResult>
> {
  try {
    const ctx = await requireActionAuthContext();
    const res = await runAttendanceAlertsNow(ctx);
    revalidateAttendancePaths();
    return { ok: true, data: res };
  } catch (err) {
    return toActionError(err);
  }
}

export async function decideCompOffProposalAction(
  raw: unknown
): Promise<
  ActionResult<{
    attendanceDayId: string;
    status: "credited" | "dismissed";
    creditDays: number;
  }>
> {
  try {
    const ctx = await requireActionAuthContext();
    const parsed = parseInput(decideCompOffSchema, raw);
    const result = await decideCompOffProposal(ctx, parsed);
    revalidateAttendancePaths();
    return { ok: true, data: result };
  } catch (err) {
    return toActionError(err);
  }
}

export async function uploadEmployeeReferenceSelfieAction(
  employeeId: string,
  formData: FormData
): Promise<ActionResult<{ storagePath: string }>> {
  try {
    const ctx = await requireActionAuthContext();
    const validId = parseInput(z.string().uuid(), employeeId);
    const candidate = formData.get("file");
    if (!(candidate instanceof Blob) || candidate.size === 0) {
      throw new ValidationError("Select a JPEG or WebP reference image file.");
    }
    const result = await uploadEmployeeReferenceSelfie(ctx, {
      employeeId: validId,
      blob: candidate,
      mimeType: candidate.type,
    });
    revalidateAttendancePaths();
    return { ok: true, data: result };
  } catch (err) {
    return toActionError(err);
  }
}

export async function verifyCheckpointSelfieAction(
  raw: unknown
): Promise<
  ActionResult<{
    checkpointId: string;
    status: string;
    score: number | null;
    reason: string;
  }>
> {
  try {
    const ctx = await requireActionAuthContext();
    const { checkpointId } = parseInput(
      z.object({ checkpointId: z.string().uuid() }),
      raw
    );
    const result = await verifyCheckpointSelfieOnDemand(ctx, checkpointId);
    revalidateAttendancePaths();
    return { ok: true, data: result };
  } catch (err) {
    return toActionError(err);
  }
}

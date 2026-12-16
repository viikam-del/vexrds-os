import { z } from "zod";
import type { AmcContractStatus } from "@/core/db/types";

export const AMC_TYPES = [
  { value: "comprehensive", label: "Comprehensive (Parts + Labor)" },
  { value: "non_comprehensive", label: "Non-Comprehensive (Labor Only)" },
  { value: "pm_only", label: "Preventive Maintenance Only" },
] as const;

export const createAmcContractSchema = z
  .object({
    customerId: z.string().uuid("Select a customer"),
    machineId: z.string().uuid("Select a machine"),
    contractType: z
      .enum(["comprehensive", "non_comprehensive", "pm_only"])
      .default("comprehensive"),
    startDate: z.string().min(10, "Start date required"),
    endDate: z.string().min(10, "End date required"),
    pmFrequencyDays: z.number().int().min(15).max(365).default(90),
    visitsIncluded: z.number().int().min(0).max(50).default(4),
    slaResponseHours: z.number().int().min(1).max(168).default(24),
    annualValue: z.number().min(0).default(0),
    notes: z.string().trim().max(2000).optional().default(""),
  })
  .refine((d) => Date.parse(d.endDate) > Date.parse(d.startDate), {
    message: "End date must be after start date.",
    path: ["endDate"],
  });

export function computeNextPmDate(
  baseDateIso: string,
  pmFrequencyDays: number
): string {
  const base = new Date(baseDateIso);
  if (Number.isNaN(base.getTime())) {
    return new Date(Date.now() + pmFrequencyDays * 86400_000)
      .toISOString()
      .slice(0, 10);
  }
  base.setUTCDate(base.getUTCDate() + pmFrequencyDays);
  return base.toISOString().slice(0, 10);
}

export function deriveAmcDisplayStatus(
  endDate: string,
  storedStatus: AmcContractStatus,
  todayDateIso: string
): AmcContractStatus {
  if (storedStatus === "cancelled") return "cancelled";
  const endMs = Date.parse(endDate);
  const todayMs = Date.parse(todayDateIso);
  if (Number.isNaN(endMs) || Number.isNaN(todayMs)) return storedStatus;
  const diffDays = Math.ceil((endMs - todayMs) / 86400_000);
  if (diffDays < 0) return "expired";
  if (diffDays <= 30) return "expiring_soon";
  return "active";
}

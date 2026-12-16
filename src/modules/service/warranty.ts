export type WarrantyState = "under_warranty" | "expiring_soon" | "expired" | "none";

export interface WarrantyAssessment {
  state: WarrantyState;
  label: string;
  tone: "emerald" | "amber" | "rose" | "slate";
}

export function assessMachineWarranty(
  warrantyEndDate: string | null | undefined,
  todayDateIso: string
): WarrantyAssessment {
  if (!warrantyEndDate) {
    return { state: "none", label: "No Warranty Info", tone: "slate" };
  }

  const endMs = Date.parse(warrantyEndDate);
  const todayMs = Date.parse(todayDateIso);
  if (Number.isNaN(endMs) || Number.isNaN(todayMs)) {
    return { state: "none", label: "No Warranty Info", tone: "slate" };
  }

  const diffDays = Math.ceil((endMs - todayMs) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) {
    return {
      state: "expired",
      label: `Warranty Expired (${warrantyEndDate.slice(0, 10)})`,
      tone: "rose",
    };
  }
  if (diffDays <= 30) {
    return {
      state: "expiring_soon",
      label: `Warranty Expiring (${diffDays}d)`,
      tone: "amber",
    };
  }
  return {
    state: "under_warranty",
    label: `Under Warranty (${warrantyEndDate.slice(0, 10)})`,
    tone: "emerald",
  };
}

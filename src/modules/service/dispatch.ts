import type { ScheduleConflict } from "@/modules/calendar/conflict-check";

export interface EngineerCandidateInput {
  id: string;
  fullName: string;
  designation: string;
  isFieldEligible: boolean;
  capabilityCodes: string[];
  openTicketsCount: number;
}

export interface RankedEngineerSuggestion {
  employeeId: string;
  fullName: string;
  designation: string;
  score: number;
  matchedCapabilities: string[];
  openTicketsCount: number;
  conflicts: ScheduleConflict[];
  available: boolean;
}

const CATEGORY_CAPABILITY_HINTS: Record<string, string[]> = {
  installation: ["installation_commissioning", "dtf_specialist", "uv_specialist"],
  commissioning: ["installation_commissioning", "uv_specialist", "dtf_specialist"],
  breakdown: ["dtf_specialist", "uv_specialist", "sublimation_specialist"],
  repair: ["dtf_specialist", "uv_specialist", "sublimation_specialist"],
  maintenance: ["dtf_specialist", "sublimation_specialist", "uv_specialist"],
  technical_consultation: ["technical_demo", "dispatch_lead"],
};

export function rankEngineerCandidates(params: {
  candidates: EngineerCandidateInput[];
  serviceCategoryCode: string;
  machineText?: string;
  conflictsByEmployee: Map<string, ScheduleConflict[]>;
}): RankedEngineerSuggestion[] {
  const hints = new Set(
    CATEGORY_CAPABILITY_HINTS[params.serviceCategoryCode] ?? []
  );
  const machineLower = (params.machineText ?? "").toLowerCase();
  if (machineLower.includes("dtf")) hints.add("dtf_specialist");
  if (machineLower.includes("uv")) hints.add("uv_specialist");
  if (machineLower.includes("sublim")) hints.add("sublimation_specialist");

  return params.candidates
    .map((cand) => {
      const conflicts = params.conflictsByEmployee.get(cand.id) ?? [];
      const available = conflicts.length === 0;
      const matched = cand.capabilityCodes.filter((c) => hints.has(c));

      let score = 50;
      if (cand.isFieldEligible) score += 20;
      score += matched.length * 15;
      score -= cand.openTicketsCount * 6;
      if (!available) score -= 45;

      return {
        employeeId: cand.id,
        fullName: cand.fullName,
        designation: cand.designation,
        score,
        matchedCapabilities: matched,
        openTicketsCount: cand.openTicketsCount,
        conflicts,
        available,
      };
    })
    .sort((a, b) => b.score - a.score);
}

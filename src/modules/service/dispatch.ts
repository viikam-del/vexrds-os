import { haversineMeters, type GeoPoint } from "@/modules/attendance/geofence";
import type { DispatchAttendanceState } from "@/modules/attendance/service";
import type { ScheduleConflict } from "@/modules/calendar/conflict-check";

export interface EngineerCandidateInput {
  id: string;
  fullName: string;
  designation: string;
  isFieldEligible: boolean;
  capabilityCodes: string[];
  openTicketsCount: number;
  attendanceStatus?: DispatchAttendanceState | null;
  isFieldDuty?: boolean;
  latestCheckpoint?: {
    checkpointType: string;
    capturedAt: string;
    lat: number;
    lng: number;
    locationLabel: string | null;
  } | null;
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
  attendanceStatus: DispatchAttendanceState | null;
  isFieldDuty: boolean;
  latestCheckpointLabel: string | null;
  latestCheckpointAt: string | null;
  distanceToSiteKm: number | null;
}

const CATEGORY_CAPABILITY_HINTS: Record<string, string[]> = {
  installation: ["installation_commissioning", "dtf_specialist", "uv_specialist"],
  commissioning: ["installation_commissioning", "uv_specialist", "dtf_specialist"],
  breakdown: ["dtf_specialist", "uv_specialist", "sublimation_specialist"],
  repair: ["dtf_specialist", "uv_specialist", "sublimation_specialist"],
  maintenance: ["dtf_specialist", "sublimation_specialist", "uv_specialist"],
  technical_consultation: ["technical_demo", "dispatch_lead"],
};

/** Computes rounded straight-line distance in km (1 decimal) between two points. */
export function computeStraightLineKm(
  from: GeoPoint,
  to: GeoPoint
): number {
  const meters = haversineMeters(from, to);
  return Math.round(meters / 100) / 10;
}

export function rankEngineerCandidates(params: {
  candidates: EngineerCandidateInput[];
  serviceCategoryCode: string;
  machineText?: string;
  conflictsByEmployee: Map<string, ScheduleConflict[]>;
  targetSite?: GeoPoint | null;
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
      const attendanceStatus = cand.attendanceStatus ?? null;
      const isFieldDuty = Boolean(cand.isFieldDuty);
      const latestCp = cand.latestCheckpoint ?? null;

      const distanceToSiteKm =
        params.targetSite && latestCp
          ? computeStraightLineKm(
              { lat: latestCp.lat, lng: latestCp.lng },
              params.targetSite
            )
          : null;

      let score = 50;
      if (cand.isFieldEligible) score += 20;
      score += matched.length * 15;
      score -= cand.openTicketsCount * 6;
      if (!available) score -= 45;

      if (attendanceStatus === "on_leave") {
        score -= 25;
      } else if (attendanceStatus === "checked_in") {
        score += 6;
        if (isFieldDuty) score += 4;
        if (distanceToSiteKm !== null) {
          if (distanceToSiteKm <= 5) score += 12;
          else if (distanceToSiteKm <= 15) score += 6;
          else if (distanceToSiteKm <= 30) score += 2;
        }
      }

      return {
        employeeId: cand.id,
        fullName: cand.fullName,
        designation: cand.designation,
        score,
        matchedCapabilities: matched,
        openTicketsCount: cand.openTicketsCount,
        conflicts,
        available,
        attendanceStatus,
        isFieldDuty,
        latestCheckpointLabel: latestCp?.locationLabel ?? null,
        latestCheckpointAt: latestCp?.capturedAt ?? null,
        distanceToSiteKm,
      };
    })
    .sort((a, b) => b.score - a.score);
}

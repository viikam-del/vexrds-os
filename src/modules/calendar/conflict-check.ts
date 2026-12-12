export interface ExistingEventSlot {
  id: string;
  title: string;
  category_code: string;
  start_at: string;
  end_at: string;
  status: string;
  primary_employee_id: string;
  participants: Array<{
    employee_id: string;
    invite_status: string;
  }>;
}

export interface ExistingUnavailabilitySlot {
  id: string;
  employee_id: string;
  type: string;
  start_at: string;
  end_at: string;
  reason: string | null;
}

export interface ScheduleConflict {
  employeeId: string;
  employeeName: string;
  kind: "event" | "unavailability";
  conflictId: string;
  title: string;
  categoryOrType: string;
  startAt: string;
  endAt: string;
}

export function intervalsOverlap(
  aStartMs: number,
  aEndMs: number,
  bStartMs: number,
  bEndMs: number
): boolean {
  return aStartMs < bEndMs && bStartMs < aEndMs;
}

export function detectScheduleOverlaps(params: {
  startAt: string;
  endAt: string;
  employeeIds: string[];
  employeeNames: Map<string, string>;
  existingEvents: ExistingEventSlot[];
  unavailabilities: ExistingUnavailabilitySlot[];
  excludeEventId?: string;
}): ScheduleConflict[] {
  const targetStart = new Date(params.startAt).getTime();
  const targetEnd = new Date(params.endAt).getTime();
  if (
    Number.isNaN(targetStart) ||
    Number.isNaN(targetEnd) ||
    targetEnd <= targetStart
  ) {
    return [];
  }

  const targetSet = new Set(params.employeeIds);
  const conflicts: ScheduleConflict[] = [];
  const seen = new Set<string>();

  for (const ev of params.existingEvents) {
    if (params.excludeEventId && ev.id === params.excludeEventId) continue;
    if (ev.status === "cancelled") continue;

    const evStart = new Date(ev.start_at).getTime();
    const evEnd = new Date(ev.end_at).getTime();
    if (!intervalsOverlap(targetStart, targetEnd, evStart, evEnd)) continue;

    const activeEmpIds = new Set<string>();
    if (targetSet.has(ev.primary_employee_id)) {
      activeEmpIds.add(ev.primary_employee_id);
    }
    for (const p of ev.participants) {
      if (targetSet.has(p.employee_id) && p.invite_status !== "declined") {
        activeEmpIds.add(p.employee_id);
      }
    }

    for (const empId of activeEmpIds) {
      const dedupeKey = `event:${ev.id}:${empId}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      conflicts.push({
        employeeId: empId,
        employeeName: params.employeeNames.get(empId) ?? "Employee",
        kind: "event",
        conflictId: ev.id,
        title: ev.title,
        categoryOrType: ev.category_code,
        startAt: ev.start_at,
        endAt: ev.end_at,
      });
    }
  }

  for (const block of params.unavailabilities) {
    if (!targetSet.has(block.employee_id)) continue;
    const bStart = new Date(block.start_at).getTime();
    const bEnd = new Date(block.end_at).getTime();
    if (!intervalsOverlap(targetStart, targetEnd, bStart, bEnd)) continue;

    conflicts.push({
      employeeId: block.employee_id,
      employeeName: params.employeeNames.get(block.employee_id) ?? "Employee",
      kind: "unavailability",
      conflictId: block.id,
      title: block.reason || `Marked ${block.type}`,
      categoryOrType: block.type,
      startAt: block.start_at,
      endAt: block.end_at,
    });
  }

  return conflicts;
}

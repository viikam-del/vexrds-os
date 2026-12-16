export type RecurrenceRule = "none" | "weekly" | "monthly";

export interface ExpandedOccurrence {
  startAt: string;
  endAt: string;
  index: number;
}

export function expandRecurrenceSeries(params: {
  startAt: string;
  endAt: string;
  recurrenceRule: RecurrenceRule;
  recurrenceCount: number;
}): ExpandedOccurrence[] {
  const start = new Date(params.startAt);
  const end = new Date(params.endAt);
  const durationMs = end.getTime() - start.getTime();
  const count =
    params.recurrenceRule === "none"
      ? 1
      : Math.max(1, Math.min(12, Math.floor(params.recurrenceCount || 1)));

  const occurrences: ExpandedOccurrence[] = [];
  for (let i = 0; i < count; i++) {
    const occStart = new Date(start);
    if (params.recurrenceRule === "weekly" && i > 0) {
      occStart.setDate(occStart.getDate() + 7 * i);
    } else if (params.recurrenceRule === "monthly" && i > 0) {
      occStart.setMonth(occStart.getMonth() + i);
    }
    const occEnd = new Date(occStart.getTime() + durationMs);
    occurrences.push({
      startAt: occStart.toISOString(),
      endAt: occEnd.toISOString(),
      index: i + 1,
    });
  }
  return occurrences;
}

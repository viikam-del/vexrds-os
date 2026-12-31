import type {
  CheckpointSource,
  CheckpointType,
  GeofenceResult,
} from "@/core/db/types";
import {
  findNearestCustomerLocation,
  haversineMeters,
  type GeocodedCustomerLocation,
} from "./geofence";

export interface RouteCheckpointInput {
  id: string;
  checkpointType: CheckpointType;
  source: CheckpointSource;
  capturedAt: string;
  lat: number;
  lng: number;
  matchedCustomerId: string | null;
  matchedCustomerLocationId: string | null;
  serviceVisitId: string | null;
  calendarEventId: string | null;
  label: string | null;
  geofenceResult: GeofenceResult;
  flags: string[];
}

export interface ScheduledEventInput {
  id: string;
  title: string;
  startAt: string;
  endAt: string;
  customerId: string | null;
  customerName: string | null;
}

export interface ScheduledVisitInput {
  id: string;
  ticketNumber: string;
  scheduledStartAt: string | null;
  customerId: string | null;
  customerName: string | null;
  status: string;
}

export interface RouteStopItem {
  id: string;
  kind: "check_in" | "check_out" | "customer" | "office" | "unknown" | "travel";
  startedAt: string;
  endedAt: string | null;
  durationMinutes: number | null;
  lat: number;
  lng: number;
  customerId: string | null;
  customerName: string | null;
  locationName: string | null;
  label: string | null;
  serviceVisitId: string | null;
  calendarEventId: string | null;
  isFlaggedUnknown: boolean;
  isUnscheduled: boolean;
  mapsUrl: string;
}

export interface ScheduledMismatchItem {
  source: "calendar_event" | "service_visit";
  id: string;
  title: string;
  scheduledAt: string | null;
  customerId: string | null;
  customerName: string | null;
}

export interface DailyRouteSummary {
  stops: RouteStopItem[];
  unvisitedScheduled: ScheduledMismatchItem[];
  totalStraightLineKm: number;
  unknownFlaggedStopCount: number;
  customerStopCount: number;
}

interface StopClassification {
  matchType: "customer" | "office" | "unknown";
  customerId: string | null;
  customerName: string | null;
  locationName: string | null;
}

function buildMapsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps?q=${lat},${lng}`;
}

function classifyCheckpointLocation(
  cp: RouteCheckpointInput,
  customerLocations: GeocodedCustomerLocation[],
  customerLocationById: Map<string, GeocodedCustomerLocation>,
  officeLocation: { name: string; lat: number; lng: number; radiusM: number } | null
): StopClassification {
  // 1. Customer match (explicit location ID, then nearest geofence, then pre-matched customer ID)
  if (cp.matchedCustomerLocationId) {
    const explicitLoc = customerLocationById.get(cp.matchedCustomerLocationId);
    if (explicitLoc) {
      return {
        matchType: "customer",
        customerId: explicitLoc.customerId,
        customerName: explicitLoc.customerName,
        locationName: explicitLoc.locationName,
      };
    }
  }

  const nearest = findNearestCustomerLocation(
    { lat: cp.lat, lng: cp.lng },
    customerLocations
  );
  if (nearest) {
    return {
      matchType: "customer",
      customerId: nearest.customerId,
      customerName: nearest.customerName,
      locationName: nearest.locationName,
    };
  }

  if (cp.matchedCustomerId) {
    const fallbackLoc = customerLocations.find(
      (loc) => loc.customerId === cp.matchedCustomerId
    );
    return {
      matchType: "customer",
      customerId: cp.matchedCustomerId,
      customerName: fallbackLoc?.customerName ?? null,
      locationName: null,
    };
  }

  // 2. Office match
  if (
    officeLocation &&
    haversineMeters(
      { lat: cp.lat, lng: cp.lng },
      { lat: officeLocation.lat, lng: officeLocation.lng }
    ) <= officeLocation.radiusM
  ) {
    return {
      matchType: "office",
      customerId: null,
      customerName: null,
      locationName: officeLocation.name,
    };
  }

  // 3. Unknown
  return {
    matchType: "unknown",
    customerId: null,
    customerName: null,
    locationName: null,
  };
}

function findStopEndCheckpoint(
  sorted: RouteCheckpointInput[],
  arriveIndex: number,
  consumedLeaveIndices: Set<number>
): RouteCheckpointInput | null {
  for (let j = arriveIndex + 1; j < sorted.length; j += 1) {
    if (consumedLeaveIndices.has(j)) {
      continue;
    }
    const candidate = sorted[j];
    if (candidate.checkpointType === "stop_leave") {
      consumedLeaveIndices.add(j);
      return candidate;
    }
    if (
      candidate.checkpointType === "stop_arrive" ||
      candidate.checkpointType === "travel_start" ||
      candidate.checkpointType === "check_out" ||
      candidate.checkpointType === "check_in"
    ) {
      return candidate;
    }
  }

  // Review Focus #5: if stop_leave is missing, pair against the next subsequent checkpoint
  if (arriveIndex + 1 < sorted.length) {
    return sorted[arriveIndex + 1];
  }

  return null;
}

function computeDurationMinutes(
  startedAt: string,
  endedAt: string | null
): number | null {
  if (!endedAt) {
    return null;
  }
  const startMs = Date.parse(startedAt);
  const endMs = Date.parse(endedAt);
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
    return null;
  }
  return Math.max(0, Math.round((endMs - startMs) / 60_000));
}

function computeTotalStraightLineKm(sorted: RouteCheckpointInput[]): number {
  let totalMeters = 0;
  for (let i = 1; i < sorted.length; i += 1) {
    totalMeters += haversineMeters(
      { lat: sorted[i - 1].lat, lng: sorted[i - 1].lng },
      { lat: sorted[i].lat, lng: sorted[i].lng }
    );
  }
  return Math.round((totalMeters / 1000) * 10) / 10;
}

/**
 * Builds a chronological daily route summary from raw location checkpoints,
 * classifying stops (customer > office > unknown), pairing stop arrivals with
 * departures (or fallback next checkpoint), and overlaying scheduled visits/events.
 */
export function buildDailyRouteSummary(params: {
  checkpoints: RouteCheckpointInput[];
  customerLocations: GeocodedCustomerLocation[];
  officeLocation: { name: string; lat: number; lng: number; radiusM: number } | null;
  scheduledEvents: ScheduledEventInput[];
  scheduledVisits: ScheduledVisitInput[];
  unknownStopThresholdMinutes: number;
}): DailyRouteSummary {
  const {
    checkpoints,
    customerLocations,
    officeLocation,
    scheduledEvents,
    scheduledVisits,
    unknownStopThresholdMinutes,
  } = params;

  const sorted = [...checkpoints].sort(
    (a, b) => Date.parse(a.capturedAt) - Date.parse(b.capturedAt)
  );

  const customerLocationById = new Map<string, GeocodedCustomerLocation>();
  for (const loc of customerLocations) {
    customerLocationById.set(loc.id, loc);
  }

  const activeVisits = scheduledVisits.filter((v) => v.status !== "cancelled");
  const scheduledEventIds = new Set(scheduledEvents.map((e) => e.id));
  const scheduledVisitIds = new Set(activeVisits.map((v) => v.id));
  const scheduledCustomerIds = new Set<string>();
  for (const evt of scheduledEvents) {
    if (evt.customerId) {
      scheduledCustomerIds.add(evt.customerId);
    }
  }
  for (const visit of activeVisits) {
    if (visit.customerId) {
      scheduledCustomerIds.add(visit.customerId);
    }
  }

  const consumedLeaveIndices = new Set<number>();
  const stops: RouteStopItem[] = [];

  for (let i = 0; i < sorted.length; i += 1) {
    const cp = sorted[i];
    if (cp.checkpointType === "stop_leave") {
      continue;
    }

    const classification = classifyCheckpointLocation(
      cp,
      customerLocations,
      customerLocationById,
      officeLocation
    );

    if (
      cp.checkpointType === "check_in" ||
      cp.checkpointType === "check_out" ||
      cp.checkpointType === "travel_start"
    ) {
      const kind: RouteStopItem["kind"] =
        cp.checkpointType === "travel_start" ? "travel" : cp.checkpointType;

      stops.push({
        id: cp.id,
        kind,
        startedAt: cp.capturedAt,
        endedAt: null,
        durationMinutes: null,
        lat: cp.lat,
        lng: cp.lng,
        customerId: classification.customerId,
        customerName: classification.customerName,
        locationName: classification.locationName,
        label: cp.label,
        serviceVisitId: cp.serviceVisitId,
        calendarEventId: cp.calendarEventId,
        isFlaggedUnknown: false,
        isUnscheduled: false,
        mapsUrl: buildMapsUrl(cp.lat, cp.lng),
      });
      continue;
    }

    const isStopArrive = cp.checkpointType === "stop_arrive";
    const endCheckpoint = isStopArrive
      ? findStopEndCheckpoint(sorted, i, consumedLeaveIndices)
      : null;
    const endedAt = endCheckpoint ? endCheckpoint.capturedAt : null;
    const durationMinutes = computeDurationMinutes(cp.capturedAt, endedAt);

    const kind = classification.matchType;
    const isFlaggedUnknown =
      kind === "unknown" &&
      durationMinutes !== null &&
      durationMinutes >= unknownStopThresholdMinutes;

    const serviceVisitId =
      cp.serviceVisitId ??
      (endCheckpoint?.checkpointType === "stop_leave"
        ? endCheckpoint.serviceVisitId
        : null);
    const calendarEventId =
      cp.calendarEventId ??
      (endCheckpoint?.checkpointType === "stop_leave"
        ? endCheckpoint.calendarEventId
        : null);

    const isMatchedToSchedule =
      (serviceVisitId !== null && scheduledVisitIds.has(serviceVisitId)) ||
      (calendarEventId !== null && scheduledEventIds.has(calendarEventId)) ||
      (classification.customerId !== null &&
        scheduledCustomerIds.has(classification.customerId));

    const isUnscheduled = kind === "customer" && !isMatchedToSchedule;

    stops.push({
      id: cp.id,
      kind,
      startedAt: cp.capturedAt,
      endedAt,
      durationMinutes,
      lat: cp.lat,
      lng: cp.lng,
      customerId: classification.customerId,
      customerName: classification.customerName,
      locationName: classification.locationName,
      label: cp.label,
      serviceVisitId,
      calendarEventId,
      isFlaggedUnknown,
      isUnscheduled,
      mapsUrl: buildMapsUrl(cp.lat, cp.lng),
    });
  }

  const visitedVisitIds = new Set<string>();
  const visitedEventIds = new Set<string>();
  const visitedCustomerIds = new Set<string>();
  let unknownFlaggedStopCount = 0;
  let customerStopCount = 0;

  for (const stop of stops) {
    if (stop.isFlaggedUnknown) {
      unknownFlaggedStopCount += 1;
    }
    if (stop.kind === "customer") {
      customerStopCount += 1;
      if (stop.serviceVisitId) {
        visitedVisitIds.add(stop.serviceVisitId);
      }
      if (stop.calendarEventId) {
        visitedEventIds.add(stop.calendarEventId);
      }
      if (stop.customerId) {
        visitedCustomerIds.add(stop.customerId);
      }
    }
  }

  const unvisitedScheduled: ScheduledMismatchItem[] = [];

  for (const evt of scheduledEvents) {
    if (!evt.customerId) {
      continue;
    }
    const visited =
      visitedEventIds.has(evt.id) || visitedCustomerIds.has(evt.customerId);
    if (!visited) {
      unvisitedScheduled.push({
        source: "calendar_event",
        id: evt.id,
        title: evt.title,
        scheduledAt: evt.startAt,
        customerId: evt.customerId,
        customerName: evt.customerName,
      });
    }
  }

  for (const visit of activeVisits) {
    if (!visit.customerId) {
      continue;
    }
    const visited =
      visitedVisitIds.has(visit.id) || visitedCustomerIds.has(visit.customerId);
    if (!visited) {
      unvisitedScheduled.push({
        source: "service_visit",
        id: visit.id,
        title: visit.ticketNumber,
        scheduledAt: visit.scheduledStartAt,
        customerId: visit.customerId,
        customerName: visit.customerName,
      });
    }
  }

  return {
    stops,
    unvisitedScheduled,
    totalStraightLineKm: computeTotalStraightLineKm(sorted),
    unknownFlaggedStopCount,
    customerStopCount,
  };
}

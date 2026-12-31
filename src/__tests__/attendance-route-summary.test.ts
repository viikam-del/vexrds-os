import { describe, expect, it } from "vitest";
import {
  buildDailyRouteSummary,
  type RouteCheckpointInput,
  type ScheduledEventInput,
  type ScheduledVisitInput,
} from "@/modules/attendance/route-summary";
import type { GeocodedCustomerLocation } from "@/modules/attendance/geofence";

const OFFICE = {
  name: "HQ Noida",
  lat: 28.5355,
  lng: 77.391,
  radiusM: 150,
};

const CUSTOMER_LOCATIONS: GeocodedCustomerLocation[] = [
  {
    id: "loc-1",
    customerId: "cust-1",
    customerName: "Apex Apparel Pvt Ltd",
    locationName: "Okhla Plant",
    lat: 28.5355,
    lng: 77.27,
    geofenceRadiusM: 150,
  },
  {
    id: "loc-2",
    customerId: "cust-2",
    customerName: "Bright Print House",
    locationName: "Noida Unit 2",
    lat: 28.58,
    lng: 77.32,
    geofenceRadiusM: 200,
  },
];

// ~111,194.93 m per degree of latitude on a 6,371,000 m sphere
const METERS_PER_DEG_LAT = (6_371_000 * Math.PI) / 180;
const pointNorthOf = (
  origin: { lat: number; lng: number },
  meters: number
): { lat: number; lng: number } => ({
  lat: origin.lat + meters / METERS_PER_DEG_LAT,
  lng: origin.lng,
});

function makeCp(
  overrides: Partial<RouteCheckpointInput> & {
    id: string;
    checkpointType: RouteCheckpointInput["checkpointType"];
    capturedAt: string;
  }
): RouteCheckpointInput {
  return {
    source: "pwa_manual",
    lat: 28.61,
    lng: 77.21,
    matchedCustomerId: null,
    matchedCustomerLocationId: null,
    serviceVisitId: null,
    calendarEventId: null,
    label: null,
    geofenceResult: "allowed",
    flags: [],
    ...overrides,
  };
}

describe("buildDailyRouteSummary", () => {
  it("returns empty summary when checkpoints are empty while listing qualifying unvisited scheduled items", () => {
    const scheduledEvents: ScheduledEventInput[] = [
      {
        id: "evt-1",
        title: "Demo at Apex",
        startAt: "2026-12-31T10:00:00.000Z",
        endAt: "2026-12-31T11:00:00.000Z",
        customerId: "cust-1",
        customerName: "Apex Apparel Pvt Ltd",
      },
      {
        id: "evt-internal",
        title: "Internal Standup",
        startAt: "2026-12-31T09:00:00.000Z",
        endAt: "2026-12-31T09:30:00.000Z",
        customerId: null,
        customerName: null,
      },
    ];
    const scheduledVisits: ScheduledVisitInput[] = [
      {
        id: "vis-1",
        ticketNumber: "SRV-101",
        scheduledStartAt: "2026-12-31T14:00:00.000Z",
        customerId: "cust-2",
        customerName: "Bright Print House",
        status: "scheduled",
      },
      {
        id: "vis-cancelled",
        ticketNumber: "SRV-102",
        scheduledStartAt: "2026-12-31T16:00:00.000Z",
        customerId: "cust-3",
        customerName: "Cancelled Co",
        status: "cancelled",
      },
    ];

    const summary = buildDailyRouteSummary({
      checkpoints: [],
      customerLocations: CUSTOMER_LOCATIONS,
      officeLocation: OFFICE,
      scheduledEvents,
      scheduledVisits,
      unknownStopThresholdMinutes: 15,
    });

    expect(summary.stops).toEqual([]);
    expect(summary.totalStraightLineKm).toBe(0);
    expect(summary.unknownFlaggedStopCount).toBe(0);
    expect(summary.customerStopCount).toBe(0);
    expect(summary.unvisitedScheduled).toEqual([
      {
        source: "calendar_event",
        id: "evt-1",
        title: "Demo at Apex",
        scheduledAt: "2026-12-31T10:00:00.000Z",
        customerId: "cust-1",
        customerName: "Apex Apparel Pvt Ltd",
      },
      {
        source: "service_visit",
        id: "vis-1",
        title: "SRV-101",
        scheduledAt: "2026-12-31T14:00:00.000Z",
        customerId: "cust-2",
        customerName: "Bright Print House",
      },
    ]);
  });

  it("sorts checkpoints chronologically without mutating the caller array", () => {
    const c1 = makeCp({
      id: "cp-1",
      checkpointType: "check_in",
      capturedAt: "2026-12-31T09:00:00.000Z",
      lat: OFFICE.lat,
      lng: OFFICE.lng,
    });
    const c2 = makeCp({
      id: "cp-2",
      checkpointType: "travel_start",
      capturedAt: "2026-12-31T09:15:00.000Z",
      lat: OFFICE.lat,
      lng: OFFICE.lng,
    });
    const c3 = makeCp({
      id: "cp-3",
      checkpointType: "check_out",
      capturedAt: "2026-12-31T18:00:00.000Z",
      lat: OFFICE.lat,
      lng: OFFICE.lng,
    });

    const input = [c3, c1, c2];
    const snapshot = [...input];

    const summary = buildDailyRouteSummary({
      checkpoints: input,
      customerLocations: CUSTOMER_LOCATIONS,
      officeLocation: OFFICE,
      scheduledEvents: [],
      scheduledVisits: [],
      unknownStopThresholdMinutes: 15,
    });

    expect(input).toEqual(snapshot);
    expect(summary.stops.map((s) => s.id)).toEqual(["cp-1", "cp-2", "cp-3"]);
    expect(summary.stops.map((s) => s.kind)).toEqual([
      "check_in",
      "travel",
      "check_out",
    ]);
  });

  it("pairs stop_arrive with stop_leave, formats mapsUrl, and consumes stop_leave", () => {
    const checkpoints: RouteCheckpointInput[] = [
      makeCp({
        id: "cp-in",
        checkpointType: "check_in",
        capturedAt: "2026-12-31T09:00:00.000Z",
        lat: OFFICE.lat,
        lng: OFFICE.lng,
      }),
      makeCp({
        id: "cp-arrive",
        checkpointType: "stop_arrive",
        capturedAt: "2026-12-31T10:00:00.000Z",
        lat: CUSTOMER_LOCATIONS[0].lat,
        lng: CUSTOMER_LOCATIONS[0].lng,
        serviceVisitId: "vis-1",
      }),
      makeCp({
        id: "cp-leave",
        checkpointType: "stop_leave",
        capturedAt: "2026-12-31T10:45:00.000Z",
        lat: CUSTOMER_LOCATIONS[0].lat,
        lng: CUSTOMER_LOCATIONS[0].lng,
      }),
      makeCp({
        id: "cp-out",
        checkpointType: "check_out",
        capturedAt: "2026-12-31T11:30:00.000Z",
        lat: OFFICE.lat,
        lng: OFFICE.lng,
      }),
    ];

    const summary = buildDailyRouteSummary({
      checkpoints,
      customerLocations: CUSTOMER_LOCATIONS,
      officeLocation: OFFICE,
      scheduledEvents: [],
      scheduledVisits: [
        {
          id: "vis-1",
          ticketNumber: "SRV-101",
          scheduledStartAt: "2026-12-31T10:00:00.000Z",
          customerId: "cust-1",
          customerName: "Apex Apparel Pvt Ltd",
          status: "scheduled",
        },
      ],
      unknownStopThresholdMinutes: 15,
    });

    expect(summary.stops).toHaveLength(3);
    const customerStop = summary.stops[1];
    expect(customerStop).toEqual({
      id: "cp-arrive",
      kind: "customer",
      startedAt: "2026-12-31T10:00:00.000Z",
      endedAt: "2026-12-31T10:45:00.000Z",
      durationMinutes: 45,
      lat: CUSTOMER_LOCATIONS[0].lat,
      lng: CUSTOMER_LOCATIONS[0].lng,
      customerId: "cust-1",
      customerName: "Apex Apparel Pvt Ltd",
      locationName: "Okhla Plant",
      label: null,
      serviceVisitId: "vis-1",
      calendarEventId: null,
      isFlaggedUnknown: false,
      isUnscheduled: false,
      mapsUrl: `https://www.google.com/maps?q=${CUSTOMER_LOCATIONS[0].lat},${CUSTOMER_LOCATIONS[0].lng}`,
    });
    expect(summary.customerStopCount).toBe(1);
    expect(summary.unvisitedScheduled).toEqual([]);
  });

  describe("Review Focus #5: missing stop_leave fallback pairing", () => {
    it("pairs stop_arrive against next check_out when stop_leave is missing", () => {
      const checkpoints: RouteCheckpointInput[] = [
        makeCp({
          id: "cp-arrive",
          checkpointType: "stop_arrive",
          capturedAt: "2026-12-31T10:00:00.000Z",
          lat: 28.7,
          lng: 77.1,
        }),
        makeCp({
          id: "cp-out",
          checkpointType: "check_out",
          capturedAt: "2026-12-31T10:25:00.000Z",
          lat: OFFICE.lat,
          lng: OFFICE.lng,
        }),
      ];

      const summary = buildDailyRouteSummary({
        checkpoints,
        customerLocations: CUSTOMER_LOCATIONS,
        officeLocation: OFFICE,
        scheduledEvents: [],
        scheduledVisits: [],
        unknownStopThresholdMinutes: 15,
      });

      expect(summary.stops).toHaveLength(2);
      expect(summary.stops[0].kind).toBe("unknown");
      expect(summary.stops[0].endedAt).toBe("2026-12-31T10:25:00.000Z");
      expect(summary.stops[0].durationMinutes).toBe(25);
      expect(summary.stops[0].isFlaggedUnknown).toBe(true);
      expect(summary.unknownFlaggedStopCount).toBe(1);
    });

    it("pairs stop_arrive against next travel_start or another stop_arrive without stealing a later stop_leave", () => {
      const checkpoints: RouteCheckpointInput[] = [
        makeCp({
          id: "stop-1",
          checkpointType: "stop_arrive",
          capturedAt: "2026-12-31T10:00:00.000Z",
          lat: 28.7,
          lng: 77.1,
        }),
        makeCp({
          id: "travel-1",
          checkpointType: "travel_start",
          capturedAt: "2026-12-31T10:20:00.000Z",
          lat: 28.7,
          lng: 77.1,
        }),
        makeCp({
          id: "stop-2",
          checkpointType: "stop_arrive",
          capturedAt: "2026-12-31T10:50:00.000Z",
          lat: 28.72,
          lng: 77.12,
        }),
        makeCp({
          id: "stop-3",
          checkpointType: "stop_arrive",
          capturedAt: "2026-12-31T11:20:00.000Z",
          lat: CUSTOMER_LOCATIONS[0].lat,
          lng: CUSTOMER_LOCATIONS[0].lng,
        }),
        makeCp({
          id: "leave-3",
          checkpointType: "stop_leave",
          capturedAt: "2026-12-31T11:55:00.000Z",
          lat: CUSTOMER_LOCATIONS[0].lat,
          lng: CUSTOMER_LOCATIONS[0].lng,
        }),
      ];

      const summary = buildDailyRouteSummary({
        checkpoints,
        customerLocations: CUSTOMER_LOCATIONS,
        officeLocation: OFFICE,
        scheduledEvents: [],
        scheduledVisits: [],
        unknownStopThresholdMinutes: 25,
      });

      expect(summary.stops.map((s) => s.id)).toEqual([
        "stop-1",
        "travel-1",
        "stop-2",
        "stop-3",
      ]);

      // stop-1 paired with travel-1 -> 20 min (< 25 threshold, not flagged)
      expect(summary.stops[0].endedAt).toBe("2026-12-31T10:20:00.000Z");
      expect(summary.stops[0].durationMinutes).toBe(20);
      expect(summary.stops[0].isFlaggedUnknown).toBe(false);

      // stop-2 paired with stop-3 -> 30 min (>= 25 threshold, flagged)
      expect(summary.stops[2].endedAt).toBe("2026-12-31T11:20:00.000Z");
      expect(summary.stops[2].durationMinutes).toBe(30);
      expect(summary.stops[2].isFlaggedUnknown).toBe(true);

      // stop-3 paired with leave-3 -> 35 min
      expect(summary.stops[3].endedAt).toBe("2026-12-31T11:55:00.000Z");
      expect(summary.stops[3].durationMinutes).toBe(35);
      expect(summary.unknownFlaggedStopCount).toBe(1);
    });

    it("leaves durationMinutes null when stop_arrive is the final checkpoint", () => {
      const checkpoints: RouteCheckpointInput[] = [
        makeCp({
          id: "stop-last",
          checkpointType: "stop_arrive",
          capturedAt: "2026-12-31T16:00:00.000Z",
          lat: 28.7,
          lng: 77.1,
        }),
      ];

      const summary = buildDailyRouteSummary({
        checkpoints,
        customerLocations: CUSTOMER_LOCATIONS,
        officeLocation: OFFICE,
        scheduledEvents: [],
        scheduledVisits: [],
        unknownStopThresholdMinutes: 15,
      });

      expect(summary.stops[0].endedAt).toBeNull();
      expect(summary.stops[0].durationMinutes).toBeNull();
      expect(summary.stops[0].isFlaggedUnknown).toBe(false);
      expect(summary.unknownFlaggedStopCount).toBe(0);
    });
  });

  it("enforces classification precedence: customer > office > unknown, and respects threshold boundary", () => {
    // Customer location overlaps office geofence: customer must win over office
    const overlappingCustomer: GeocodedCustomerLocation = {
      id: "loc-overlap",
      customerId: "cust-overlap",
      customerName: "Overlap Co",
      locationName: "Right Next Door",
      lat: OFFICE.lat,
      lng: OFFICE.lng,
      geofenceRadiusM: 100,
    };

    const nearOffice = pointNorthOf(OFFICE, 120); // inside 150m office, outside 100m overlappingCustomer
    const checkpoints: RouteCheckpointInput[] = [
      // Matched explicitly by matchedCustomerLocationId even if GPS drifted outside geofence
      makeCp({
        id: "stop-explicit-id",
        checkpointType: "stop_arrive",
        capturedAt: "2026-12-31T09:00:00.000Z",
        lat: 28.9,
        lng: 77.9,
        matchedCustomerLocationId: "loc-1",
      }),
      makeCp({
        id: "leave-1",
        checkpointType: "stop_leave",
        capturedAt: "2026-12-31T09:20:00.000Z",
        lat: 28.9,
        lng: 77.9,
      }),
      // Inside both customer and office -> customer wins
      makeCp({
        id: "stop-overlap",
        checkpointType: "stop_arrive",
        capturedAt: "2026-12-31T10:00:00.000Z",
        lat: OFFICE.lat,
        lng: OFFICE.lng,
      }),
      makeCp({
        id: "leave-2",
        checkpointType: "stop_leave",
        capturedAt: "2026-12-31T10:15:00.000Z",
        lat: OFFICE.lat,
        lng: OFFICE.lng,
      }),
      // Inside office only -> office
      makeCp({
        id: "stop-office",
        checkpointType: "stop_arrive",
        capturedAt: "2026-12-31T11:00:00.000Z",
        lat: nearOffice.lat,
        lng: nearOffice.lng,
      }),
      makeCp({
        id: "leave-3",
        checkpointType: "stop_leave",
        capturedAt: "2026-12-31T11:30:00.000Z",
        lat: nearOffice.lat,
        lng: nearOffice.lng,
      }),
      // Unknown at exact threshold (15m == 15) -> flagged
      makeCp({
        id: "stop-unk-exact",
        checkpointType: "stop_arrive",
        capturedAt: "2026-12-31T12:00:00.000Z",
        lat: 28.8,
        lng: 77.5,
      }),
      makeCp({
        id: "leave-4",
        checkpointType: "stop_leave",
        capturedAt: "2026-12-31T12:15:00.000Z",
        lat: 28.8,
        lng: 77.5,
      }),
      // Unknown below threshold (14m < 15) -> NOT flagged
      makeCp({
        id: "stop-unk-short",
        checkpointType: "stop_arrive",
        capturedAt: "2026-12-31T13:00:00.000Z",
        lat: 28.81,
        lng: 77.51,
      }),
      makeCp({
        id: "leave-5",
        checkpointType: "stop_leave",
        capturedAt: "2026-12-31T13:14:00.000Z",
        lat: 28.81,
        lng: 77.51,
      }),
    ];

    const summary = buildDailyRouteSummary({
      checkpoints,
      customerLocations: [...CUSTOMER_LOCATIONS, overlappingCustomer],
      officeLocation: OFFICE,
      scheduledEvents: [],
      scheduledVisits: [],
      unknownStopThresholdMinutes: 15,
    });

    expect(summary.stops[0].kind).toBe("customer");
    expect(summary.stops[0].customerId).toBe("cust-1");
    expect(summary.stops[0].locationName).toBe("Okhla Plant");

    expect(summary.stops[1].kind).toBe("customer");
    expect(summary.stops[1].customerId).toBe("cust-overlap");

    expect(summary.stops[2].kind).toBe("office");
    expect(summary.stops[2].locationName).toBe("HQ Noida");
    expect(summary.stops[2].isFlaggedUnknown).toBe(false);

    expect(summary.stops[3].kind).toBe("unknown");
    expect(summary.stops[3].isFlaggedUnknown).toBe(true);

    expect(summary.stops[4].kind).toBe("unknown");
    expect(summary.stops[4].isFlaggedUnknown).toBe(false);

    expect(summary.customerStopCount).toBe(2);
    expect(summary.unknownFlaggedStopCount).toBe(1);
  });

  it("computes planned-vs-actual overlay for scheduled visits, calendar events, and unscheduled customer stops", () => {
    const checkpoints: RouteCheckpointInput[] = [
      // Matches evt-1 via calendarEventId
      makeCp({
        id: "stop-evt",
        checkpointType: "stop_arrive",
        capturedAt: "2026-12-31T10:00:00.000Z",
        lat: CUSTOMER_LOCATIONS[0].lat,
        lng: CUSTOMER_LOCATIONS[0].lng,
        calendarEventId: "evt-1",
      }),
      // Matches vis-1 by customerId ("cust-2") even without serviceVisitId
      makeCp({
        id: "stop-cust2",
        checkpointType: "stop_arrive",
        capturedAt: "2026-12-31T12:00:00.000Z",
        lat: CUSTOMER_LOCATIONS[1].lat,
        lng: CUSTOMER_LOCATIONS[1].lng,
      }),
      // Unscheduled customer stop (cust-3)
      makeCp({
        id: "stop-unsched",
        checkpointType: "stop_arrive",
        capturedAt: "2026-12-31T14:00:00.000Z",
        lat: 28.65,
        lng: 77.25,
        matchedCustomerLocationId: "loc-3",
      }),
    ];

    const extraLoc: GeocodedCustomerLocation = {
      id: "loc-3",
      customerId: "cust-3",
      customerName: "Walk-in Client",
      locationName: "Main Office",
      lat: 28.65,
      lng: 77.25,
      geofenceRadiusM: 100,
    };

    const scheduledEvents: ScheduledEventInput[] = [
      {
        id: "evt-1",
        title: "Apex Demo",
        startAt: "2026-12-31T10:00:00.000Z",
        endAt: "2026-12-31T11:00:00.000Z",
        customerId: "cust-1",
        customerName: "Apex Apparel Pvt Ltd",
      },
      {
        id: "evt-missed",
        title: "Delta Follow-up",
        startAt: "2026-12-31T15:00:00.000Z",
        endAt: "2026-12-31T16:00:00.000Z",
        customerId: "cust-4",
        customerName: "Delta Mills",
      },
      {
        id: "evt-internal",
        title: "Internal Sync",
        startAt: "2026-12-31T09:00:00.000Z",
        endAt: "2026-12-31T09:30:00.000Z",
        customerId: null,
        customerName: null,
      },
    ];

    const scheduledVisits: ScheduledVisitInput[] = [
      {
        id: "vis-1",
        ticketNumber: "SRV-201",
        scheduledStartAt: "2026-12-31T12:00:00.000Z",
        customerId: "cust-2",
        customerName: "Bright Print House",
        status: "scheduled",
      },
      {
        id: "vis-missed",
        ticketNumber: "SRV-202",
        scheduledStartAt: "2026-12-31T16:30:00.000Z",
        customerId: "cust-5",
        customerName: "Epsilon Packaging",
        status: "scheduled",
      },
    ];

    const summary = buildDailyRouteSummary({
      checkpoints,
      customerLocations: [...CUSTOMER_LOCATIONS, extraLoc],
      officeLocation: OFFICE,
      scheduledEvents,
      scheduledVisits,
      unknownStopThresholdMinutes: 15,
    });

    expect(summary.stops[0].isUnscheduled).toBe(false);
    expect(summary.stops[1].isUnscheduled).toBe(false);
    expect(summary.stops[2].isUnscheduled).toBe(true);
    expect(summary.customerStopCount).toBe(3);

    expect(summary.unvisitedScheduled).toEqual([
      {
        source: "calendar_event",
        id: "evt-missed",
        title: "Delta Follow-up",
        scheduledAt: "2026-12-31T15:00:00.000Z",
        customerId: "cust-4",
        customerName: "Delta Mills",
      },
      {
        source: "service_visit",
        id: "vis-missed",
        title: "SRV-202",
        scheduledAt: "2026-12-31T16:30:00.000Z",
        customerId: "cust-5",
        customerName: "Epsilon Packaging",
      },
    ]);
  });

  it("computes totalStraightLineKm rounded to 1 decimal place across sorted checkpoints", () => {
    // 2500 m north + 1260 m north = 3760 m -> 3.76 km -> rounded to 3.8 km
    const p0 = { lat: 28.5, lng: 77.2 };
    const p1 = pointNorthOf(p0, 2500);
    const p2 = pointNorthOf(p1, 1260);

    const checkpoints: RouteCheckpointInput[] = [
      makeCp({
        id: "cp-2",
        checkpointType: "check_out",
        capturedAt: "2026-12-31T12:00:00.000Z",
        lat: p2.lat,
        lng: p2.lng,
      }),
      makeCp({
        id: "cp-0",
        checkpointType: "check_in",
        capturedAt: "2026-12-31T09:00:00.000Z",
        lat: p0.lat,
        lng: p0.lng,
      }),
      makeCp({
        id: "cp-1",
        checkpointType: "manual_ping",
        capturedAt: "2026-12-31T10:30:00.000Z",
        lat: p1.lat,
        lng: p1.lng,
      }),
    ];

    const summary = buildDailyRouteSummary({
      checkpoints,
      customerLocations: [],
      officeLocation: null,
      scheduledEvents: [],
      scheduledVisits: [],
      unknownStopThresholdMinutes: 15,
    });

    expect(summary.totalStraightLineKm).toBe(3.8);
  });

  it("classifies manual_ping without flagging unknown and pairs stop_arrive across an intermediate manual_ping to stop_leave", () => {
    const checkpoints: RouteCheckpointInput[] = [
      makeCp({
        id: "stop-1",
        checkpointType: "stop_arrive",
        capturedAt: "2026-12-31T10:00:00.000Z",
        lat: 28.7,
        lng: 77.1,
      }),
      makeCp({
        id: "ping-1",
        checkpointType: "manual_ping",
        capturedAt: "2026-12-31T10:10:00.000Z",
        lat: CUSTOMER_LOCATIONS[0].lat,
        lng: CUSTOMER_LOCATIONS[0].lng,
      }),
      makeCp({
        id: "leave-1",
        checkpointType: "stop_leave",
        capturedAt: "2026-12-31T10:30:00.000Z",
        lat: 28.7,
        lng: 77.1,
      }),
      makeCp({
        id: "ping-unknown",
        checkpointType: "manual_ping",
        capturedAt: "2026-12-31T11:00:00.000Z",
        lat: 28.9,
        lng: 77.9,
      }),
    ];

    const summary = buildDailyRouteSummary({
      checkpoints,
      customerLocations: CUSTOMER_LOCATIONS,
      officeLocation: OFFICE,
      scheduledEvents: [],
      scheduledVisits: [],
      unknownStopThresholdMinutes: 15,
    });

    expect(summary.stops.map((s) => s.id)).toEqual([
      "stop-1",
      "ping-1",
      "ping-unknown",
    ]);
    expect(summary.stops[0].endedAt).toBe("2026-12-31T10:30:00.000Z");
    expect(summary.stops[0].durationMinutes).toBe(30);
    expect(summary.stops[0].isFlaggedUnknown).toBe(true);

    expect(summary.stops[1].kind).toBe("customer");
    expect(summary.stops[1].durationMinutes).toBeNull();
    expect(summary.stops[1].isUnscheduled).toBe(true);

    expect(summary.stops[2].kind).toBe("unknown");
    expect(summary.stops[2].durationMinutes).toBeNull();
    expect(summary.stops[2].isFlaggedUnknown).toBe(false);
    expect(summary.unknownFlaggedStopCount).toBe(1);
    expect(summary.customerStopCount).toBe(1);
  });

  it("pairs stop_arrive across an intermediate manual_ping to the next boundary checkpoint when stop_leave is missing", () => {
    const checkpoints: RouteCheckpointInput[] = [
      makeCp({
        id: "stop-1",
        checkpointType: "stop_arrive",
        capturedAt: "2026-12-31T10:00:00.000Z",
        lat: 28.7,
        lng: 77.1,
      }),
      makeCp({
        id: "ping-1",
        checkpointType: "manual_ping",
        capturedAt: "2026-12-31T10:10:00.000Z",
        lat: 28.7,
        lng: 77.1,
      }),
      makeCp({
        id: "out-1",
        checkpointType: "check_out",
        capturedAt: "2026-12-31T10:30:00.000Z",
        lat: OFFICE.lat,
        lng: OFFICE.lng,
      }),
    ];

    const summary = buildDailyRouteSummary({
      checkpoints,
      customerLocations: CUSTOMER_LOCATIONS,
      officeLocation: OFFICE,
      scheduledEvents: [],
      scheduledVisits: [],
      unknownStopThresholdMinutes: 15,
    });

    expect(summary.stops[0].id).toBe("stop-1");
    expect(summary.stops[0].endedAt).toBe("2026-12-31T10:30:00.000Z");
    expect(summary.stops[0].durationMinutes).toBe(30);
    expect(summary.stops[0].isFlaggedUnknown).toBe(true);
    expect(summary.unknownFlaggedStopCount).toBe(1);
  });
});

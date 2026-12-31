import { describe, expect, it } from "vitest";
import {
  evaluatePunchGeofence,
  findNearestCustomerLocation,
  haversineMeters,
  parseGoogleMapsCoords,
  type GeocodedCustomerLocation,
} from "@/modules/attendance/geofence";

const HOME = { lat: 28.6139, lng: 77.209, exclusionRadiusM: 100 };
const OFFICE = { lat: 28.5355, lng: 77.391, radiusM: 150 };

// ~111,194.93 m per degree of latitude on a 6,371,000 m sphere
const METERS_PER_DEG_LAT = (6_371_000 * Math.PI) / 180;
const pointNorthOf = (
  origin: { lat: number; lng: number },
  meters: number
): { lat: number; lng: number } => ({
  lat: origin.lat + meters / METERS_PER_DEG_LAT,
  lng: origin.lng,
});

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
    lat: 28.5363,
    lng: 77.27,
    geofenceRadiusM: 200,
  },
];

describe("haversineMeters", () => {
  it("returns 0 for identical coordinates", () => {
    expect(haversineMeters(HOME, HOME)).toBe(0);
  });

  it("computes accurate great-circle distance using Earth radius 6,371,000 m", () => {
    // 1 degree along the equator = (pi / 180) * 6,371,000 = 111,194.9266... m
    const d = haversineMeters({ lat: 0, lng: 0 }, { lat: 0, lng: 1 });
    expect(d).toBeCloseTo(111_194.9266, 2);

    // 80m north of HOME
    const p80 = pointNorthOf(HOME, 80);
    expect(haversineMeters(HOME, p80)).toBeCloseTo(80, 1);
  });
});

describe("parseGoogleMapsCoords", () => {
  it("parses @lat,lng URLs", () => {
    expect(
      parseGoogleMapsCoords(
        "https://www.google.com/maps/@28.6139,77.2090,17z"
      )
    ).toEqual({ lat: 28.6139, lng: 77.209 });
  });

  it("parses ?q=lat,lng and &q=lat,lng URLs", () => {
    expect(
      parseGoogleMapsCoords("https://maps.google.com/?q=28.6139,77.2090")
    ).toEqual({ lat: 28.6139, lng: 77.209 });

    expect(
      parseGoogleMapsCoords(
        "https://www.google.com/maps?hl=en&q=-33.8688,151.2093&z=15"
      )
    ).toEqual({ lat: -33.8688, lng: 151.2093 });
  });

  it("parses ll=lat,lng URLs", () => {
    expect(
      parseGoogleMapsCoords(
        "https://maps.google.com/maps?ll=19.0760,72.8777&z=14"
      )
    ).toEqual({ lat: 19.076, lng: 72.8777 });
  });

  it("parses !3dlat!4dlng embed/data URLs", () => {
    expect(
      parseGoogleMapsCoords(
        "https://www.google.com/maps/place/Test/@28.6100,77.2000,15z/data=!3m1!4b1!4m5!3m4!1s0x0:0x0!8m2!3d28.6139!4d77.2090"
      )
    ).toEqual({ lat: 28.6139, lng: 77.209 });
  });

  it("parses bare 'lat, lng' strings", () => {
    expect(parseGoogleMapsCoords("28.6139, 77.2090")).toEqual({
      lat: 28.6139,
      lng: 77.209,
    });
    expect(parseGoogleMapsCoords("  -12.0464,-77.0428  ")).toEqual({
      lat: -12.0464,
      lng: -77.0428,
    });
  });

  it("validates lat in [-90, 90] and lng in [-180, 180] and rejects invalid inputs", () => {
    expect(parseGoogleMapsCoords("90, 180")).toEqual({ lat: 90, lng: 180 });
    expect(parseGoogleMapsCoords("-90, -180")).toEqual({ lat: -90, lng: -180 });
    expect(parseGoogleMapsCoords("0, 0")).toEqual({ lat: 0, lng: 0 });
    expect(Object.is(parseGoogleMapsCoords("-0, -0")?.lat, -0)).toBe(false);

    expect(parseGoogleMapsCoords("90.001, 77.209")).toBeNull();
    expect(parseGoogleMapsCoords("-91, 77.209")).toBeNull();
    expect(parseGoogleMapsCoords("28.6139, 180.001")).toBeNull();
    expect(parseGoogleMapsCoords("28.6139, -181")).toBeNull();
    expect(parseGoogleMapsCoords("")).toBeNull();
    expect(parseGoogleMapsCoords("   ")).toBeNull();
    expect(parseGoogleMapsCoords("not a coordinate")).toBeNull();
    expect(parseGoogleMapsCoords("https://maps.app.goo.gl/abc123")).toBeNull();
    expect(parseGoogleMapsCoords("28.6139")).toBeNull();
  });
});

describe("findNearestCustomerLocation", () => {
  it("returns the nearest customer location within its geofenceRadiusM", () => {
    // 50m north of loc-1 (and ~39m south of loc-2, since loc-2 is ~89m north of loc-1)
    const point = pointNorthOf({ lat: 28.5355, lng: 77.27 }, 55);
    const match = findNearestCustomerLocation(point, CUSTOMER_LOCATIONS);

    expect(match).not.toBeNull();
    expect(match?.customerLocationId).toBe("loc-2");
    expect(match?.customerId).toBe("cust-2");
    expect(match?.customerName).toBe("Bright Print House");
    expect(match?.locationName).toBe("Noida Unit 2");
    expect(match?.distanceM).toBeLessThan(40);
  });

  it("returns null when all customer locations are outside their geofenceRadiusM", () => {
    const farPoint = pointNorthOf({ lat: 28.5355, lng: 77.27 }, 500);
    expect(findNearestCustomerLocation(farPoint, CUSTOMER_LOCATIONS)).toBeNull();
  });

  it("returns null when locations list is empty", () => {
    expect(findNearestCustomerLocation(HOME, [])).toBeNull();
  });
});

describe("evaluatePunchGeofence", () => {
  describe("check_in", () => {
    it("blocks check_in in home_exclusion_only when inside home exclusion radius", () => {
      const point = pointNorthOf(HOME, 80);
      const res = evaluatePunchGeofence({
        checkpointType: "check_in",
        attendanceMode: "home_exclusion_only",
        point,
        accuracyM: 15,
        home: HOME,
        office: OFFICE,
        customerLocations: CUSTOMER_LOCATIONS,
        maxGpsAccuracyM: 150,
      });

      expect(res.allowed).toBe(false);
      expect(res.geofenceResult).toBe("blocked_override");
      expect(res.blockReason).toBeTruthy();
      expect(res.blockReason).toMatch(/80\s*m|100\s*m/);
      expect(res.blockReason?.toLowerCase()).toMatch(/move|regularization/);
      expect(res.distanceFromHomeM).toBeCloseTo(80, 1);
      expect(res.distanceFromOfficeM).not.toBeNull();
      expect(res.flags).toEqual([]);
    });

    it("Review Focus #2: keeps check_in blocked at 80m from home even with noisy GPS (accuracyM: 600) AND includes low_gps_accuracy flag", () => {
      const point = pointNorthOf(HOME, 80);
      const res = evaluatePunchGeofence({
        checkpointType: "check_in",
        attendanceMode: "home_exclusion_only",
        point,
        accuracyM: 600,
        home: HOME,
        office: null,
        customerLocations: [],
        maxGpsAccuracyM: 150,
      });

      expect(res.allowed).toBe(false);
      expect(res.geofenceResult).toBe("blocked_override");
      expect(res.flags).toContain("low_gps_accuracy");
      expect(res.blockReason).toBeTruthy();
    });

    it("allows check_in in home_exclusion_only when outside home exclusion radius", () => {
      const point = pointNorthOf(HOME, 150);
      const res = evaluatePunchGeofence({
        checkpointType: "check_in",
        attendanceMode: "home_exclusion_only",
        point,
        accuracyM: 20,
        home: HOME,
        office: null,
        customerLocations: [],
        maxGpsAccuracyM: 150,
      });

      expect(res.allowed).toBe(true);
      expect(res.geofenceResult).toBe("allowed");
      expect(res.blockReason).toBeNull();
      expect(res.flags).toEqual([]);
    });

    it("allows check_in at exact home exclusion boundary and does not flag exact maxGpsAccuracyM", () => {
      const exactBoundary = pointNorthOf(HOME, 100.01);
      const res = evaluatePunchGeofence({
        checkpointType: "check_in",
        attendanceMode: "home_exclusion_only",
        point: exactBoundary,
        accuracyM: 150,
        home: HOME,
        office: null,
        customerLocations: [],
        maxGpsAccuracyM: 150,
      });

      expect(res.allowed).toBe(true);
      expect(res.geofenceResult).toBe("allowed");
      expect(res.flags).toEqual([]);
    });

    it("allows check_in with missing_home_coords when home is null in home_exclusion_only", () => {
      const res = evaluatePunchGeofence({
        checkpointType: "check_in",
        attendanceMode: "home_exclusion_only",
        point: HOME,
        accuracyM: 20,
        home: null,
        office: null,
        customerLocations: [],
        maxGpsAccuracyM: 150,
      });

      expect(res.allowed).toBe(true);
      expect(res.geofenceResult).toBe("allowed");
      expect(res.blockReason).toBeNull();
      expect(res.distanceFromHomeM).toBeNull();
      expect(res.flags).toContain("missing_home_coords");
    });

    it("enforces both home exclusion and office radius in office_and_home", () => {
      // At office (far from home) -> allowed
      const atOffice = pointNorthOf(OFFICE, 50);
      const ok = evaluatePunchGeofence({
        checkpointType: "check_in",
        attendanceMode: "office_and_home",
        point: atOffice,
        accuracyM: 10,
        home: HOME,
        office: OFFICE,
        customerLocations: [],
        maxGpsAccuracyM: 150,
      });
      expect(ok.allowed).toBe(true);
      expect(ok.geofenceResult).toBe("allowed");

      // Outside office (and outside home) -> blocked
      const outsideOffice = pointNorthOf(OFFICE, 300);
      const blockedOutsideOffice = evaluatePunchGeofence({
        checkpointType: "check_in",
        attendanceMode: "office_and_home",
        point: outsideOffice,
        accuracyM: 10,
        home: HOME,
        office: OFFICE,
        customerLocations: [],
        maxGpsAccuracyM: 150,
      });
      expect(blockedOutsideOffice.allowed).toBe(false);
      expect(blockedOutsideOffice.geofenceResult).toBe("blocked_override");
      expect(blockedOutsideOffice.blockReason).toBeTruthy();

      // Inside home exclusion even if office overlaps -> blocked
      const homeNearOffice = { ...OFFICE, exclusionRadiusM: 100 };
      const insideHomeAndOffice = pointNorthOf(OFFICE, 50);
      const blockedInsideHome = evaluatePunchGeofence({
        checkpointType: "check_in",
        attendanceMode: "office_and_home",
        point: insideHomeAndOffice,
        accuracyM: 10,
        home: homeNearOffice,
        office: OFFICE,
        customerLocations: [],
        maxGpsAccuracyM: 150,
      });
      expect(blockedInsideHome.allowed).toBe(false);
      expect(blockedInsideHome.geofenceResult).toBe("blocked_override");

      // Missing office coords in office_and_home -> allowed (passes home check) + missing_office_coords
      const missingOffice = evaluatePunchGeofence({
        checkpointType: "check_in",
        attendanceMode: "office_and_home",
        point: pointNorthOf(HOME, 500),
        accuracyM: 10,
        home: HOME,
        office: null,
        customerLocations: [],
        maxGpsAccuracyM: 150,
      });
      expect(missingOffice.allowed).toBe(true);
      expect(missingOffice.geofenceResult).toBe("allowed");
      expect(missingOffice.flags).toContain("missing_office_coords");
    });

    it("enforces office radius in office_only and allows with flag when office is null", () => {
      const insideOffice = pointNorthOf(OFFICE, 100);
      const ok = evaluatePunchGeofence({
        checkpointType: "check_in",
        attendanceMode: "office_only",
        point: insideOffice,
        accuracyM: 15,
        home: HOME,
        office: OFFICE,
        customerLocations: [],
        maxGpsAccuracyM: 150,
      });
      expect(ok.allowed).toBe(true);
      expect(ok.geofenceResult).toBe("allowed");

      const outsideOffice = pointNorthOf(OFFICE, 250);
      const blocked = evaluatePunchGeofence({
        checkpointType: "check_in",
        attendanceMode: "office_only",
        point: outsideOffice,
        accuracyM: 15,
        home: HOME,
        office: OFFICE,
        customerLocations: [],
        maxGpsAccuracyM: 150,
      });
      expect(blocked.allowed).toBe(false);
      expect(blocked.geofenceResult).toBe("blocked_override");
      expect(blocked.blockReason).toBeTruthy();

      const noOffice = evaluatePunchGeofence({
        checkpointType: "check_in",
        attendanceMode: "office_only",
        point: HOME,
        accuracyM: 15,
        home: HOME,
        office: null,
        customerLocations: [],
        maxGpsAccuracyM: 150,
      });
      expect(noOffice.allowed).toBe(true);
      expect(noOffice.geofenceResult).toBe("allowed");
      expect(noOffice.flags).toContain("missing_office_coords");
    });

    it("always allows check_in in unrestricted mode", () => {
      const res = evaluatePunchGeofence({
        checkpointType: "check_in",
        attendanceMode: "unrestricted",
        point: HOME,
        accuracyM: 500,
        home: HOME,
        office: OFFICE,
        customerLocations: [],
        maxGpsAccuracyM: 150,
      });
      expect(res.allowed).toBe(true);
      expect(res.geofenceResult).toBe("allowed");
      expect(res.blockReason).toBeNull();
      expect(res.flags).toContain("low_gps_accuracy");
    });
  });

  describe("check_out", () => {
    it("allows and flags checkout_inside_home_radius on home_exclusion_only", () => {
      const res = evaluatePunchGeofence({
        checkpointType: "check_out",
        attendanceMode: "home_exclusion_only",
        point: pointNorthOf(HOME, 50),
        accuracyM: 10,
        home: HOME,
        office: null,
        customerLocations: [],
        maxGpsAccuracyM: 150,
      });

      expect(res.allowed).toBe(true);
      expect(res.geofenceResult).toBe("flagged");
      expect(res.blockReason).toBeNull();
      expect(res.flags).toContain("checkout_inside_home_radius");
    });

    it("allows and flags checkout_outside_office_radius on office_only", () => {
      const res = evaluatePunchGeofence({
        checkpointType: "check_out",
        attendanceMode: "office_only",
        point: pointNorthOf(OFFICE, 400),
        accuracyM: 10,
        home: null,
        office: OFFICE,
        customerLocations: [],
        maxGpsAccuracyM: 150,
      });

      expect(res.allowed).toBe(true);
      expect(res.geofenceResult).toBe("flagged");
      expect(res.blockReason).toBeNull();
      expect(res.flags).toContain("checkout_outside_office_radius");
    });

    it("records both flags on office_and_home when inside home and outside office", () => {
      const res = evaluatePunchGeofence({
        checkpointType: "check_out",
        attendanceMode: "office_and_home",
        point: pointNorthOf(HOME, 20),
        accuracyM: 10,
        home: HOME,
        office: OFFICE,
        customerLocations: [],
        maxGpsAccuracyM: 150,
      });

      expect(res.allowed).toBe(true);
      expect(res.geofenceResult).toBe("flagged");
      expect(res.flags).toContain("checkout_inside_home_radius");
      expect(res.flags).toContain("checkout_outside_office_radius");
    });

    it("adds missing_home_coords on check_out when home is null on home modes", () => {
      const res = evaluatePunchGeofence({
        checkpointType: "check_out",
        attendanceMode: "home_exclusion_only",
        point: HOME,
        accuracyM: 10,
        home: null,
        office: null,
        customerLocations: [],
        maxGpsAccuracyM: 150,
      });

      expect(res.allowed).toBe(true);
      expect(res.geofenceResult).toBe("allowed");
      expect(res.flags).toContain("missing_home_coords");
    });
  });

  describe("intermediate checkpoints", () => {
    it.each([
      "travel_start",
      "stop_arrive",
      "stop_leave",
      "manual_ping",
    ] as const)(
      "never blocks %s even inside home exclusion or outside office, while recording distances, customerMatch, and low_gps_accuracy",
      (checkpointType) => {
        const atCustomer = { lat: 28.5355, lng: 77.27 };
        const res = evaluatePunchGeofence({
          checkpointType,
          attendanceMode: "office_and_home",
          point: atCustomer,
          accuracyM: 300,
          home: { ...atCustomer, exclusionRadiusM: 100 },
          office: OFFICE,
          customerLocations: CUSTOMER_LOCATIONS,
          maxGpsAccuracyM: 150,
        });

        expect(res.allowed).toBe(true);
        expect(res.geofenceResult).toBe("allowed");
        expect(res.blockReason).toBeNull();
        expect(res.distanceFromHomeM).toBe(0);
        expect(res.distanceFromOfficeM).not.toBeNull();
        expect(res.customerMatch).toEqual({
          customerId: "cust-1",
          customerName: "Apex Apparel Pvt Ltd",
          customerLocationId: "loc-1",
          locationName: "Okhla Plant",
          distanceM: 0,
        });
        expect(res.flags).toEqual(["low_gps_accuracy"]);
      }
    );
  });
});

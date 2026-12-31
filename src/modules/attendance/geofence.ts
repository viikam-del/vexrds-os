import type {
  AttendanceMode,
  CheckpointType,
  GeofenceResult,
} from "@/core/db/types";

const EARTH_RADIUS_M = 6_371_000;

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface GeocodedCustomerLocation {
  id: string;
  customerId: string;
  customerName: string;
  locationName: string;
  lat: number;
  lng: number;
  geofenceRadiusM: number;
}

export interface CustomerLocationMatch {
  customerId: string;
  customerName: string;
  customerLocationId: string;
  locationName: string;
  distanceM: number;
}

export interface EvaluateGeofenceInput {
  checkpointType: CheckpointType;
  attendanceMode: AttendanceMode;
  point: GeoPoint;
  accuracyM: number | null;
  home: { lat: number; lng: number; exclusionRadiusM: number } | null;
  office: { lat: number; lng: number; radiusM: number } | null;
  customerLocations: GeocodedCustomerLocation[];
  maxGpsAccuracyM: number;
}

export interface GeofenceEvaluation {
  allowed: boolean;
  geofenceResult: GeofenceResult;
  blockReason: string | null;
  flags: string[];
  distanceFromHomeM: number | null;
  distanceFromOfficeM: number | null;
  customerMatch: CustomerLocationMatch | null;
}

const MAPS_URL_PATTERNS: readonly RegExp[] = [
  /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)(?=$|[!?&#/,\s])/,
  /@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)(?=$|[,/?&#\s])/,
  /[?&]q=(?:loc:)?(-?\d+(?:\.\d+)?),[+\s]*(-?\d+(?:\.\d+)?)(?=$|[&#\s])/,
  /[?&]ll=(-?\d+(?:\.\d+)?),[+\s]*(-?\d+(?:\.\d+)?)(?=$|[&#\s])/,
  /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/,
];

function validateCoords(rawLat: string, rawLng: string): GeoPoint | null {
  const lat = Number(rawLat);
  const lng = Number(rawLng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return null;
  }
  return {
    lat: lat === 0 ? 0 : lat,
    lng: lng === 0 ? 0 : lng,
  };
}

function requiresHomeCheck(mode: AttendanceMode): boolean {
  return mode === "home_exclusion_only" || mode === "office_and_home";
}

function requiresOfficeCheck(mode: AttendanceMode): boolean {
  return mode === "office_only" || mode === "office_and_home";
}

/**
 * Great-circle distance in meters between two WGS84 points using the Haversine formula
 * with Earth radius 6,371,000 m.
 */
export function haversineMeters(a: GeoPoint, b: GeoPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;

  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
}

/**
 * Extracts latitude/longitude coordinates from Google Maps URLs (`!3d!4d`, `@lat,lng`,
 * `?q=lat,lng`, `&q=lat,lng`, `ll=lat,lng`) or bare `"lat, lng"` strings.
 */
export function parseGoogleMapsCoords(input: string): GeoPoint | null {
  const trimmed = input.trim();
  if (!trimmed) {
    return null;
  }

  let normalized: string;
  try {
    normalized = decodeURIComponent(trimmed);
  } catch {
    normalized = trimmed.replace(/%2C/gi, ",").replace(/%20/gi, " ");
  }

  for (const pattern of MAPS_URL_PATTERNS) {
    const match = normalized.match(pattern);
    if (match) {
      return validateCoords(match[1], match[2]);
    }
  }

  return null;
}

/**
 * Returns the nearest customer location whose geofence radius contains `point`, or `null`.
 */
export function findNearestCustomerLocation(
  point: GeoPoint,
  locations: GeocodedCustomerLocation[]
): CustomerLocationMatch | null {
  let nearest: CustomerLocationMatch | null = null;

  for (const location of locations) {
    const distanceM = haversineMeters(point, {
      lat: location.lat,
      lng: location.lng,
    });

    if (distanceM <= location.geofenceRadiusM) {
      if (!nearest || distanceM < nearest.distanceM) {
        nearest = {
          customerId: location.customerId,
          customerName: location.customerName,
          customerLocationId: location.id,
          locationName: location.locationName,
          distanceM,
        };
      }
    }
  }

  return nearest;
}

/**
 * Evaluates a checkpoint coordinate against home exclusion, office geofence,
 * GPS accuracy threshold, and customer site geofences.
 */
export function evaluatePunchGeofence(
  params: EvaluateGeofenceInput
): GeofenceEvaluation {
  const {
    checkpointType,
    attendanceMode,
    point,
    accuracyM,
    home,
    office,
    customerLocations,
    maxGpsAccuracyM,
  } = params;

  const distanceFromHomeM = home ? haversineMeters(point, home) : null;
  const distanceFromOfficeM = office ? haversineMeters(point, office) : null;
  const customerMatch = findNearestCustomerLocation(point, customerLocations);

  const flags: string[] = [];
  if (accuracyM != null && accuracyM > maxGpsAccuracyM) {
    flags.push("low_gps_accuracy");
  }

  if (checkpointType !== "check_in" && checkpointType !== "check_out") {
    return {
      allowed: true,
      geofenceResult: "allowed",
      blockReason: null,
      flags,
      distanceFromHomeM,
      distanceFromOfficeM,
      customerMatch,
    };
  }

  const checkHome = requiresHomeCheck(attendanceMode);
  const checkOffice = requiresOfficeCheck(attendanceMode);

  if (checkpointType === "check_in") {
    let blockReason: string | null = null;

    if (checkHome) {
      if (!home) {
        flags.push("missing_home_coords");
      } else if (
        distanceFromHomeM !== null &&
        distanceFromHomeM < home.exclusionRadiusM
      ) {
        blockReason = `Check-in blocked: you are ${Math.round(distanceFromHomeM)}m from home (must be at least ${home.exclusionRadiusM}m away). Move outside your home exclusion radius or submit an attendance regularization request.`;
      }
    }

    if (checkOffice) {
      if (!office) {
        flags.push("missing_office_coords");
      } else if (
        !blockReason &&
        distanceFromOfficeM !== null &&
        distanceFromOfficeM > office.radiusM
      ) {
        blockReason = `Check-in blocked: you are ${Math.round(distanceFromOfficeM)}m from office (must be within ${office.radiusM}m). Move inside the office geofence or submit an attendance regularization request.`;
      }
    }

    if (blockReason) {
      return {
        allowed: false,
        geofenceResult: "blocked_override",
        blockReason,
        flags,
        distanceFromHomeM,
        distanceFromOfficeM,
        customerMatch,
      };
    }

    return {
      allowed: true,
      geofenceResult: "allowed",
      blockReason: null,
      flags,
      distanceFromHomeM,
      distanceFromOfficeM,
      customerMatch,
    };
  }

  // check_out: never blocked, only flagged on geofence anomalies
  let flagged = false;

  if (checkHome) {
    if (!home) {
      flags.push("missing_home_coords");
    } else if (
      distanceFromHomeM !== null &&
      distanceFromHomeM < home.exclusionRadiusM
    ) {
      flags.push("checkout_inside_home_radius");
      flagged = true;
    }
  }

  if (checkOffice) {
    if (!office) {
      flags.push("missing_office_coords");
    } else if (
      distanceFromOfficeM !== null &&
      distanceFromOfficeM > office.radiusM
    ) {
      flags.push("checkout_outside_office_radius");
      flagged = true;
    }
  }

  return {
    allowed: true,
    geofenceResult: flagged ? "flagged" : "allowed",
    blockReason: null,
    flags,
    distanceFromHomeM,
    distanceFromOfficeM,
    customerMatch,
  };
}

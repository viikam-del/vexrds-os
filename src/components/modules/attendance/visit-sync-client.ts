"use client";

import {
  pinCustomerLocationCoordsAction,
  recordPunchCheckpointAction,
} from "@/modules/attendance/actions";
import { enqueueOfflineAttendancePunch } from "@/modules/attendance/offline-queue";

export function roundGpsCoord(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

export function getBrowserGeoErrorMessage(err: GeolocationPositionError): string {
  if (err.code === err.PERMISSION_DENIED) {
    return "Allow location permission in your browser settings to record GPS.";
  }
  if (err.code === err.TIMEOUT) {
    return "GPS timed out. Move near a window or open sky and retry.";
  }
  return err.message || "Could not capture current GPS location.";
}

export async function captureAndSyncFieldCheckpoint(params: {
  checkpointType: "travel_start" | "stop_arrive" | "stop_leave";
  label?: string | null;
  serviceVisitId?: string;
  calendarEventId?: string;
}): Promise<
  | {
      ok: true;
      queued?: boolean;
      lat: number;
      lng: number;
      matchedLocationLabel: string | null;
    }
  | { ok: false; error: string }
> {
  if (typeof window === "undefined" || !window.isSecureContext) {
    return {
      ok: false,
      error: "GPS capture requires an HTTPS connection.",
    };
  }
  if (!navigator.geolocation) {
    return {
      ok: false,
      error: "This browser does not support GPS geolocation.",
    };
  }

  return new Promise((resolve) => {
    try {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
            resolve({ ok: false, error: "Invalid GPS coordinates received." });
            return;
          }
          const accuracyM = Number.isFinite(pos.coords.accuracy)
            ? pos.coords.accuracy
            : null;
          const capturedAt = new Date(pos.timestamp || Date.now()).toISOString();
          const clientSyncId = crypto.randomUUID();

          if (!navigator.onLine) {
            await enqueueOfflineAttendancePunch({
              clientSyncId,
              checkpointType: params.checkpointType,
              source: "visit_sync",
              capturedAt,
              lat,
              lng,
              accuracyM,
              label: params.label ?? null,
              serviceVisitId: params.serviceVisitId,
              calendarEventId: params.calendarEventId,
            });
            resolve({
              ok: true,
              queued: true,
              lat: roundGpsCoord(lat),
              lng: roundGpsCoord(lng),
              matchedLocationLabel: params.label ?? null,
            });
            return;
          }

          try {
            const res = await recordPunchCheckpointAction({
              checkpointType: params.checkpointType,
              source: "visit_sync",
              capturedAt,
              lat,
              lng,
              accuracyM,
              serviceVisitId: params.serviceVisitId,
              calendarEventId: params.calendarEventId,
              label: params.label ?? null,
              clientSyncId,
            });
            if (!res.ok) {
              resolve({ ok: false, error: res.error });
              return;
            }
            resolve({
              ok: true,
              lat: roundGpsCoord(lat),
              lng: roundGpsCoord(lng),
              matchedLocationLabel: res.data.checkpoint.label ?? null,
            });
          } catch {
            await enqueueOfflineAttendancePunch({
              clientSyncId,
              checkpointType: params.checkpointType,
              source: "visit_sync",
              capturedAt,
              lat,
              lng,
              accuracyM,
              label: params.label ?? null,
              serviceVisitId: params.serviceVisitId,
              calendarEventId: params.calendarEventId,
            });
            resolve({
              ok: true,
              queued: true,
              lat: roundGpsCoord(lat),
              lng: roundGpsCoord(lng),
              matchedLocationLabel: params.label ?? null,
            });
          }
        },
        (err) => {
          resolve({ ok: false, error: getBrowserGeoErrorMessage(err) });
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
      );
    } catch {
      resolve({ ok: false, error: "Failed to start GPS capture." });
    }
  });
}

export async function captureAndPinCustomerSite(params: {
  locationId: string;
}): Promise<
  | { ok: true; lat: number; lng: number; alreadyPinned?: boolean }
  | { ok: false; error: string }
> {
  if (typeof window === "undefined" || !window.isSecureContext) {
    return {
      ok: false,
      error: "GPS capture requires an HTTPS connection.",
    };
  }
  if (!navigator.geolocation) {
    return {
      ok: false,
      error: "This browser does not support GPS geolocation.",
    };
  }

  return new Promise((resolve) => {
    try {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const lat = roundGpsCoord(pos.coords.latitude);
          const lng = roundGpsCoord(pos.coords.longitude);
          try {
            const res = await pinCustomerLocationCoordsAction({
              locationId: params.locationId,
              lat,
              lng,
              geoSource: "gps_capture",
            });
            if (!res.ok) {
              if (res.code === "SCHEDULE_CONFLICT") {
                resolve({
                  ok: true,
                  lat,
                  lng,
                  alreadyPinned: true,
                });
                return;
              }
              resolve({ ok: false, error: res.error });
              return;
            }
            resolve({ ok: true, lat, lng });
          } catch {
            resolve({
              ok: false,
              error: "Check your connection and try again.",
            });
          }
        },
        (err) => {
          resolve({ ok: false, error: getBrowserGeoErrorMessage(err) });
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 }
      );
    } catch {
      resolve({ ok: false, error: "Failed to start GPS capture." });
    }
  });
}

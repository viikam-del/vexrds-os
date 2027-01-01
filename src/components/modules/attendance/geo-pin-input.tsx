"use client";

import * as React from "react";
import { Crosshair, Link2, MapPin, Trash2 } from "lucide-react";
import type { GeoSource } from "@/core/db/types";
import { parseGoogleMapsCoords } from "@/modules/attendance/geofence";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export interface GeoPinInputProps {
  value: {
    lat: number | null;
    lng: number | null;
    geoSource?: GeoSource | null;
  };
  onChange: (next: {
    lat: number | null;
    lng: number | null;
    geoSource: GeoSource | null;
  }) => void;
  radiusM?: number;
  onRadiusChange?: (radiusM: number) => void;
  showRadius?: boolean;
  label?: string;
}

const SOURCE_LABELS: Record<GeoSource, string> = {
  manual: "Manual",
  gps_capture: "GPS",
  map_link: "Map Link",
  geocoded: "Geocoded",
};

function roundCoord(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function describeGeolocationError(err: GeolocationPositionError): string {
  switch (err.code) {
    case err.PERMISSION_DENIED:
      return "Location permission was denied. Allow location access in browser settings or paste a Google Maps URL.";
    case err.POSITION_UNAVAILABLE:
      return "Location signal is unavailable right now. Move near a window or paste a Google Maps URL.";
    case err.TIMEOUT:
      return "Timed out waiting for GPS fix. Try again or enter coordinates manually.";
    default:
      return "Could not capture current location. Enter coordinates manually or paste a Google Maps URL.";
  }
}

export function GeoPinInput({
  value,
  onChange,
  radiusM = 150,
  onRadiusChange,
  showRadius = false,
  label = "Site Coordinates",
}: GeoPinInputProps) {
  const idPrefix = React.useId();
  const latId = `${idPrefix}-lat`;
  const lngId = `${idPrefix}-lng`;
  const mapsId = `${idPrefix}-maps-url`;
  const radiusId = `${idPrefix}-radius`;

  const [latState, setLatState] = React.useState<{
    base: number | null;
    draft: string;
  }>({
    base: value.lat,
    draft: value.lat != null ? String(value.lat) : "",
  });
  const [lngState, setLngState] = React.useState<{
    base: number | null;
    draft: string;
  }>({
    base: value.lng,
    draft: value.lng != null ? String(value.lng) : "",
  });
  const [radiusState, setRadiusState] = React.useState<{
    base: number;
    draft: string;
  }>({
    base: radiusM,
    draft: String(radiusM),
  });

  const [mapsUrl, setMapsUrl] = React.useState("");
  const [locating, setLocating] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{
    tone: "error" | "success";
    text: string;
  } | null>(null);

  const latDisplay =
    latState.base === value.lat
      ? latState.draft
      : value.lat != null
        ? String(value.lat)
        : "";
  const lngDisplay =
    lngState.base === value.lng
      ? lngState.draft
      : value.lng != null
        ? String(value.lng)
        : "";
  const radiusDisplay =
    radiusState.base === radiusM ? radiusState.draft : String(radiusM);

  const hasBothCoords = value.lat != null && value.lng != null;
  const hasPartialCoords = (value.lat != null) !== (value.lng != null);
  const canClear =
    value.lat != null || value.lng != null || mapsUrl.trim().length > 0;

  function handleLatChange(raw: string) {
    setFeedback(null);
    const trimmed = raw.trim();
    if (trimmed === "") {
      setLatState({ base: null, draft: raw });
      onChange({
        lat: null,
        lng: value.lng,
        geoSource: value.lng != null ? "manual" : null,
      });
      return;
    }

    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < -90 || parsed > 90) {
      setLatState({ base: value.lat, draft: raw });
      setFeedback({
        tone: "error",
        text: "Latitude must be a number between -90 and 90.",
      });
      return;
    }

    setLatState({ base: parsed, draft: raw });
    onChange({
      lat: parsed,
      lng: value.lng,
      geoSource: "manual",
    });
  }

  function handleLngChange(raw: string) {
    setFeedback(null);
    const trimmed = raw.trim();
    if (trimmed === "") {
      setLngState({ base: null, draft: raw });
      onChange({
        lat: value.lat,
        lng: null,
        geoSource: value.lat != null ? "manual" : null,
      });
      return;
    }

    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < -180 || parsed > 180) {
      setLngState({ base: value.lng, draft: raw });
      setFeedback({
        tone: "error",
        text: "Longitude must be a number between -180 and 180.",
      });
      return;
    }

    setLngState({ base: parsed, draft: raw });
    onChange({
      lat: value.lat,
      lng: parsed,
      geoSource: "manual",
    });
  }

  function handleUseCurrentLocation() {
    setFeedback(null);
    if (typeof window === "undefined") return;

    if (!window.isSecureContext) {
      setFeedback({
        tone: "error",
        text: "GPS capture requires HTTPS (or localhost). Paste a Google Maps link or enter coordinates manually.",
      });
      return;
    }

    if (!navigator.geolocation) {
      setFeedback({
        tone: "error",
        text: "Geolocation is not supported by this browser. Paste a Google Maps link or enter coordinates manually.",
      });
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const lat = roundCoord(pos.coords.latitude);
        const lng = roundCoord(pos.coords.longitude);
        const accuracy = Number.isFinite(pos.coords.accuracy)
          ? Math.round(pos.coords.accuracy)
          : null;
        setLatState({ base: lat, draft: String(lat) });
        setLngState({ base: lng, draft: String(lng) });
        onChange({ lat, lng, geoSource: "gps_capture" });
        setFeedback({
          tone: "success",
          text:
            accuracy !== null
              ? `Captured current GPS location (±${accuracy}m accuracy).`
              : "Captured current GPS location.",
        });
      },
      (err) => {
        setLocating(false);
        setFeedback({
          tone: "error",
          text: describeGeolocationError(err),
        });
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  }

  function applyMapsUrl(raw: string) {
    const coords = parseGoogleMapsCoords(raw);
    if (!coords) {
      setFeedback({
        tone: "error",
        text: 'Could not extract coordinates. Paste a full Google Maps URL or "lat, lng" (open shortened maps.app.goo.gl links in a browser first).',
      });
      return;
    }

    const lat = roundCoord(coords.lat);
    const lng = roundCoord(coords.lng);
    setLatState({ base: lat, draft: String(lat) });
    setLngState({ base: lng, draft: String(lng) });
    onChange({ lat, lng, geoSource: "map_link" });
    setFeedback({
      tone: "success",
      text: `Extracted ${lat.toFixed(6)}, ${lng.toFixed(6)} from map link.`,
    });
  }

  function handleRadiusChange(raw: string) {
    const trimmed = raw.trim();
    if (trimmed === "") {
      setRadiusState({ base: radiusM, draft: raw });
      return;
    }
    const parsed = Number(trimmed);
    if (
      !Number.isInteger(parsed) ||
      parsed < 20 ||
      parsed > 5000
    ) {
      setRadiusState({ base: radiusM, draft: raw });
      return;
    }
    setRadiusState({ base: parsed, draft: raw });
    onRadiusChange?.(parsed);
  }

  function handleClear() {
    setLatState({ base: null, draft: "" });
    setLngState({ base: null, draft: "" });
    setMapsUrl("");
    setFeedback(null);
    onChange({ lat: null, lng: null, geoSource: null });
  }

  return (
    <div className="space-y-3 rounded-lg border border-border-default bg-canvas p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MapPin className="h-3.5 w-3.5 text-text-muted" />
          <span className="text-xs font-semibold text-text-primary">
            {label}
          </span>
        </div>
        {hasBothCoords ? (
          <Badge tone="sky">
            Pinned
            {value.geoSource ? ` · ${SOURCE_LABELS[value.geoSource]}` : ""}
          </Badge>
        ) : (
          <Badge tone="amber">No pin</Badge>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={locating}
          onClick={handleUseCurrentLocation}
        >
          <Crosshair className="h-3.5 w-3.5" />
          {locating ? "Locating..." : "Use Current Location"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={!canClear}
          onClick={handleClear}
        >
          <Trash2 className="h-3.5 w-3.5" />
          Clear
        </Button>
      </div>

      <div>
        <label
          htmlFor={mapsId}
          className="mb-1 block text-xs font-medium text-text-secondary"
        >
          Paste Google Maps URL
        </label>
        <div className="flex gap-2">
          <Input
            id={mapsId}
            value={mapsUrl}
            onChange={(e) => setMapsUrl(e.target.value)}
            onPaste={(e) => {
              const pasted = e.clipboardData.getData("text");
              if (pasted && parseGoogleMapsCoords(pasted)) {
                e.preventDefault();
                setMapsUrl(pasted);
                applyMapsUrl(pasted);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (mapsUrl.trim()) {
                  applyMapsUrl(mapsUrl);
                }
              }
            }}
            placeholder="https://maps.google.com/?q=19.076,72.877 or 19.076, 72.877"
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={!mapsUrl.trim()}
            onClick={() => applyMapsUrl(mapsUrl)}
          >
            <Link2 className="h-3.5 w-3.5" />
            Parse
          </Button>
        </div>
      </div>

      <div
        className={
          showRadius ? "grid gap-3 sm:grid-cols-3" : "grid gap-3 sm:grid-cols-2"
        }
      >
        <div>
          <label
            htmlFor={latId}
            className="mb-1 block text-xs font-medium text-text-secondary"
          >
            Latitude
          </label>
          <Input
            id={latId}
            type="number"
            step="any"
            min={-90}
            max={90}
            value={latDisplay}
            onChange={(e) => handleLatChange(e.target.value)}
            placeholder="e.g., 19.076090"
            className="font-mono text-xs"
          />
        </div>
        <div>
          <label
            htmlFor={lngId}
            className="mb-1 block text-xs font-medium text-text-secondary"
          >
            Longitude
          </label>
          <Input
            id={lngId}
            type="number"
            step="any"
            min={-180}
            max={180}
            value={lngDisplay}
            onChange={(e) => handleLngChange(e.target.value)}
            placeholder="e.g., 72.877426"
            className="font-mono text-xs"
          />
        </div>
        {showRadius ? (
          <div>
            <label
              htmlFor={radiusId}
              className="mb-1 block text-xs font-medium text-text-secondary"
            >
              Geofence Radius (m)
            </label>
            <Input
              id={radiusId}
              type="number"
              min={20}
              max={5000}
              step={10}
              value={radiusDisplay}
              onChange={(e) => handleRadiusChange(e.target.value)}
              className="font-mono text-xs"
            />
            <p className="mt-0.5 text-[11px] text-text-muted">20–5000 m</p>
          </div>
        ) : null}
      </div>

      {hasPartialCoords ? (
        <p className="text-xs text-amber-700 dark:text-amber-300">
          Enter both latitude and longitude, or clear both to remove the pin.
        </p>
      ) : null}

      {feedback ? (
        <p
          role={feedback.tone === "error" ? "alert" : "status"}
          className={
            feedback.tone === "error"
              ? "text-xs text-rose-700 dark:text-rose-300"
              : "text-xs text-emerald-700 dark:text-emerald-300"
          }
        >
          {feedback.text}
        </p>
      ) : null}
    </div>
  );
}

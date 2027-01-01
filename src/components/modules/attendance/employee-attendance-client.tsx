"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock,
  ExternalLink,
  Flag,
  Fingerprint,
  Loader2,
  LogIn,
  LogOut,
  MapPin,
  Navigation,
  RefreshCw,
  Route as RouteIcon,
  ShieldAlert,
  Trash2,
  WifiOff,
  XCircle,
} from "lucide-react";
import {
  enqueueOfflineAttendancePunch,
  listOfflineAttendancePunches,
  removeOfflineAttendancePunch,
  replayOfflineAttendanceQueue,
  type OfflineAttendanceCheckpoint,
} from "@/modules/attendance/offline-queue";
import type {
  AttendanceMode,
  CheckpointType,
  HolidayType,
  LeaveRequestStatus,
  LeaveType,
  LocationCheckpointRow,
} from "@/core/db/types";
import {
  decideLeaveRequestAction,
  recordPunchCheckpointAction,
  submitLeaveRequestAction,
  submitRegularizationRequestAction,
} from "@/modules/attendance/actions";
import {
  computeMonthlyAttendanceTotals,
  countWorkingLeaveDays,
  type SynthesizedDayStatus,
  type SynthesizedEmployeeDay,
  type WorkingHoursMap,
} from "@/modules/attendance/calculations";
import type {
  DailyRouteSummary,
  RouteStopItem,
} from "@/modules/attendance/route-summary";
import type {
  EmployeeRouteSummaryResult,
  MyAttendanceOverview,
  PunchCheckpointResult,
} from "@/modules/attendance/service";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import {
  FormAlert,
  FormField,
  FormFooter,
} from "@/components/ui/form-layout";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Tabs } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { SelfieCapture } from "@/components/modules/attendance/selfie-capture";

interface EmployeeAttendanceClientProps {
  overview: MyAttendanceOverview;
  todayRouteSummary: EmployeeRouteSummaryResult;
  selectedRouteSummary: EmployeeRouteSummaryResult | null;
  selectedRouteDate: string | null;
  initialTab: "today" | "history" | "leaves";
  companyTimezone: string;
  workingHours: WorkingHoursMap;
  canPunch: boolean;
  canViewCustomers: boolean;
}

interface CapturedCoords {
  lat: number;
  lng: number;
  accuracyM: number | null;
  capturedAt: string;
}

interface LeaveBalanceCardItem {
  leaveType: string;
  label: string;
  allocated: number;
  carriedForward: number;
  used: number;
  remaining: number;
  hasLedgerRow: boolean;
}

const ATTENDANCE_MODE_LABELS: Record<AttendanceMode, string> = {
  home_exclusion_only: "Field Mode (outside home radius)",
  office_and_home: "Hybrid (office geofence + outside home)",
  office_only: "Office Only",
  unrestricted: "Unrestricted",
};

const ATTENDANCE_STATUS_META: Record<
  SynthesizedDayStatus,
  { label: string; tone: BadgeTone }
> = {
  present: { label: "Present", tone: "emerald" },
  half_day: { label: "Half Day", tone: "amber" },
  absent: { label: "Absent", tone: "rose" },
  paid_leave: { label: "Paid Leave", tone: "sky" },
  unpaid_leave: { label: "Unpaid Leave", tone: "orange" },
  holiday: { label: "Holiday", tone: "indigo" },
  week_off: { label: "Week Off", tone: "slate" },
  not_punched: { label: "Not Punched", tone: "slate" },
  not_applicable: { label: "—", tone: "slate" },
};

const LEAVE_TYPE_LABELS: Record<string, string> = {
  casual: "Casual Leave",
  sick: "Sick Leave",
  earned: "Earned Leave",
  comp_off: "Comp Off",
  unpaid: "Unpaid Leave",
};

const LEAVE_STATUS_META: Record<
  LeaveRequestStatus | "pending" | "approved" | "rejected" | "cancelled",
  { label: string; tone: BadgeTone }
> = {
  pending: { label: "Pending", tone: "amber" },
  approved: { label: "Approved", tone: "emerald" },
  rejected: { label: "Rejected", tone: "rose" },
  cancelled: { label: "Cancelled", tone: "slate" },
};

const HOLIDAY_TYPE_META: Record<
  HolidayType,
  { label: string; tone: BadgeTone }
> = {
  public: { label: "Public", tone: "indigo" },
  company: { label: "Company", tone: "emerald" },
  optional: { label: "Optional", tone: "slate" },
};

const FLAG_LABELS: Record<string, string> = {
  low_gps_accuracy: "Low GPS accuracy",
  missing_home_coords: "Home coordinates not configured",
  missing_office_coords: "Office coordinates not configured",
  checkout_inside_home_radius: "Checked out inside home radius",
  checkout_outside_office_radius: "Checked out outside office radius",
  punched_on_non_working_day: "Punched on holiday / week off",
  punched_on_leave: "Punched while on approved leave",
  short_hours: "Short working hours",
  manual_override: "Manual override applied",
};

function createClientSyncId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function captureCurrentPosition(): Promise<CapturedCoords> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !window.isSecureContext) {
      reject(
        new Error(
          "Location access requires a secure HTTPS connection (or localhost)."
        )
      );
      return;
    }
    if (!navigator.geolocation) {
      reject(new Error("Geolocation is not supported on this browser."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyM: Number.isFinite(pos.coords.accuracy)
            ? Math.round(pos.coords.accuracy)
            : null,
          capturedAt: new Date(pos.timestamp || Date.now()).toISOString(),
        });
      },
      (err) => {
        switch (err.code) {
          case err.PERMISSION_DENIED:
            reject(
              new Error(
                "Location permission was denied. Allow location access in browser settings and try again."
              )
            );
            break;
          case err.POSITION_UNAVAILABLE:
            reject(
              new Error(
                "Unable to determine your GPS position. Move to an area with clearer signal and retry."
              )
            );
            break;
          case err.TIMEOUT:
            reject(
              new Error("GPS fix timed out. Please retry in a few seconds.")
            );
            break;
          default:
            reject(new Error("Failed to capture GPS coordinates."));
        }
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  });
}

function formatTime(iso: string | null, timeZone: string): string {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return "—";
  }
}

function formatDateLabel(
  isoDate: string,
  options?: Intl.DateTimeFormatOptions
): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  );
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    day: "2-digit",
    month: "short",
    weekday: "short",
    ...options,
  }).format(date);
}

function formatMonthHeading(year: number, month: number): string {
  const date = new Date(Date.UTC(year, month - 1, 1));
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(date);
}

function formatWorkedDuration(minutes: number): string {
  if (!minutes || minutes <= 0) return "—";
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

function formatDistance(meters: number | null | undefined): string {
  if (meters == null || !Number.isFinite(meters)) return "—";
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(2)} km`;
  }
  return `${Math.round(meters)} m`;
}

function formatDayNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function humanizeFlag(flag: string): string {
  return FLAG_LABELS[flag] ?? flag.replace(/_/g, " ");
}

function isSafeGoogleMapsUrl(url: string): boolean {
  return url.startsWith("https://www.google.com/maps");
}

function getStopMeta(kind: RouteStopItem["kind"]): {
  label: string;
  tone: BadgeTone;
  icon: typeof MapPin;
} {
  switch (kind) {
    case "check_in":
      return { label: "Check In", tone: "emerald", icon: LogIn };
    case "check_out":
      return { label: "Check Out", tone: "slate", icon: LogOut };
    case "travel":
      return { label: "Travel Started", tone: "sky", icon: Navigation };
    case "customer":
      return { label: "Customer Stop", tone: "blue", icon: Building2 };
    case "office":
      return { label: "Office", tone: "indigo", icon: Building2 };
    case "unknown":
    default:
      return { label: "Unmatched Stop", tone: "amber", icon: MapPin };
  }
}

function DayMarkers({
  entry,
}: {
  entry: SynthesizedEmployeeDay;
}) {
  const day = entry.day;
  if (!day && !entry.isMissingCheckout) return null;

  return (
    <div className="flex flex-wrap items-center gap-1">
      {day?.isLate ? (
        <span
          title={`Late by ${day.lateMinutes} min`}
          className="inline-flex h-5 min-w-5 items-center justify-center rounded bg-amber-100 px-1 font-mono text-[10px] font-semibold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300"
        >
          L
        </span>
      ) : null}
      {day?.isFieldDuty ? (
        <span
          title="Field Duty"
          className="inline-flex h-5 min-w-5 items-center justify-center rounded bg-sky-100 px-1 font-mono text-[10px] font-semibold text-sky-800 dark:bg-sky-950/70 dark:text-sky-300"
        >
          F
        </span>
      ) : null}
      {day?.isFlagged ? (
        <span
          title={`Flagged: ${day.flags.map(humanizeFlag).join(", ") || "Review required"}`}
          className="inline-flex h-5 min-w-5 items-center justify-center rounded bg-rose-100 px-1 font-mono text-[10px] font-semibold text-rose-800 dark:bg-rose-950/70 dark:text-rose-300"
        >
          !
        </span>
      ) : null}
      {day?.isManualOverride ? (
        <span
          title="Manual Override"
          className="inline-flex h-5 min-w-5 items-center justify-center rounded bg-indigo-100 px-1 font-mono text-[10px] font-semibold text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300"
        >
          M
        </span>
      ) : null}
      {entry.isMissingCheckout ? (
        <span
          title="Missing check-out"
          className="inline-flex h-5 items-center justify-center rounded bg-orange-100 px-1.5 text-[10px] font-semibold text-orange-800 dark:bg-orange-950/70 dark:text-orange-300"
        >
          No Out
        </span>
      ) : null}
    </div>
  );
}

function RouteTimelinePanel({
  summary,
  companyTimezone,
  canViewCustomers,
  emptyTitle = "No route checkpoints recorded",
  emptyDescription = "Check in or log travel and site stops to build your chronological route timeline.",
}: {
  summary: DailyRouteSummary;
  companyTimezone: string;
  canViewCustomers: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
}) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <div className="rounded-lg border border-border-default bg-canvas px-3 py-2.5">
          <p className="text-[11px] font-medium text-text-muted">Distance</p>
          <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-text-primary sm:text-base">
            {summary.totalStraightLineKm.toFixed(1)} km
          </p>
        </div>
        <div className="rounded-lg border border-border-default bg-canvas px-3 py-2.5">
          <p className="text-[11px] font-medium text-text-muted">
            Customer Stops
          </p>
          <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-text-primary sm:text-base">
            {summary.customerStopCount}
          </p>
        </div>
        <div className="rounded-lg border border-border-default bg-canvas px-3 py-2.5">
          <p className="text-[11px] font-medium text-text-muted">
            Flagged Stops
          </p>
          <p
            className={`mt-0.5 font-mono text-sm font-semibold tabular-nums sm:text-base ${
              summary.unknownFlaggedStopCount > 0
                ? "text-amber-700 dark:text-amber-400"
                : "text-text-primary"
            }`}
          >
            {summary.unknownFlaggedStopCount}
          </p>
        </div>
      </div>

      {summary.stops.length === 0 ? (
        <EmptyState
          icon={RouteIcon}
          title={emptyTitle}
          description={emptyDescription}
        />
      ) : (
        <ol className="relative space-y-3 border-l border-border-default pl-4 sm:pl-5">
          {summary.stops.map((stop) => {
            const meta = getStopMeta(stop.kind);
            const StopIcon = meta.icon;
            const titleText =
              stop.customerName ||
              stop.locationName ||
              stop.label ||
              meta.label;
            const secondaryText =
              stop.customerName && stop.locationName
                ? stop.locationName
                : stop.label && stop.label !== titleText
                  ? stop.label
                  : null;

            return (
              <li key={stop.id} className="relative">
                <span className="absolute -left-[25px] top-2.5 flex h-4 w-4 items-center justify-center rounded-full border border-border-default bg-surface text-text-muted sm:-left-[29px]">
                  <StopIcon className="h-2.5 w-2.5" />
                </span>
                <div className="rounded-lg border border-border-default bg-surface p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                        {stop.isFlaggedUnknown ? (
                          <Badge tone="amber">Unknown Stop</Badge>
                        ) : null}
                        {stop.isUnscheduled ? (
                          <Badge tone="slate">Unscheduled</Badge>
                        ) : null}
                      </div>
                      <p className="text-sm font-medium text-text-primary">
                        {stop.customerId &&
                        stop.customerName &&
                        canViewCustomers ? (
                          <Link
                            href={`/customers/${stop.customerId}`}
                            className="text-brand-accent hover:underline"
                          >
                            {stop.customerName}
                          </Link>
                        ) : (
                          titleText
                        )}
                      </p>
                      {secondaryText ? (
                        <p className="text-xs text-text-secondary">
                          {secondaryText}
                        </p>
                      ) : null}
                    </div>
                    <div className="shrink-0 text-right font-mono text-xs text-text-secondary">
                      <div>
                        {formatTime(stop.startedAt, companyTimezone)}
                        {stop.endedAt
                          ? ` – ${formatTime(stop.endedAt, companyTimezone)}`
                          : ""}
                      </div>
                      {stop.durationMinutes !== null ? (
                        <div className="mt-0.5 text-[11px] text-text-muted">
                          {formatWorkedDuration(stop.durationMinutes)}
                        </div>
                      ) : null}
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-text-muted">
                    <span className="font-mono">
                      {stop.lat.toFixed(5)}, {stop.lng.toFixed(5)}
                    </span>
                    {isSafeGoogleMapsUrl(stop.mapsUrl) ? (
                      <a
                        href={stop.mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-brand-accent hover:underline"
                      >
                        Open in Maps
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {summary.unvisitedScheduled.length > 0 ? (
        <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/70 p-3 dark:border-amber-900/60 dark:bg-amber-950/30">
          <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
            Scheduled items not yet matched to a stop
          </p>
          <ul className="space-y-1.5 text-xs text-amber-900/90 dark:text-amber-200/90">
            {summary.unvisitedScheduled.map((item) => (
              <li
                key={`${item.source}-${item.id}`}
                className="flex flex-wrap items-center justify-between gap-2"
              >
                <span className="font-medium">
                  {item.customerName ? `${item.customerName} — ` : ""}
                  {item.title}
                </span>
                <span className="font-mono text-[11px]">
                  {formatTime(item.scheduledAt, companyTimezone)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export function EmployeeAttendanceClient({
  overview,
  todayRouteSummary,
  selectedRouteSummary,
  selectedRouteDate,
  initialTab,
  companyTimezone,
  workingHours,
  canPunch,
  canViewCustomers,
}: EmployeeAttendanceClientProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [isRoutePending, startRouteTransition] = React.useTransition();

  const [activeTab, setActiveTab] = React.useState<
    "today" | "history" | "leaves"
  >(initialTab);

  // Today punch state
  const [selfieBlob, setSelfieBlob] = React.useState<Blob | null>(null);
  const [selfieResetKey, setSelfieResetKey] = React.useState(0);
  const [stopLabel, setStopLabel] = React.useState("");
  const [punchingType, setPunchingType] = React.useState<CheckpointType | null>(
    null
  );
  const [punchError, setPunchError] = React.useState<string | null>(null);
  const [lastPunchResult, setLastPunchResult] =
    React.useState<PunchCheckpointResult | null>(null);
  const [lastCapturedCoords, setLastCapturedCoords] =
    React.useState<CapturedCoords | null>(null);
  const [queuedPunches, setQueuedPunches] = React.useState<
    OfflineAttendanceCheckpoint[]
  >([]);
  const [syncingOfflineQueue, setSyncingOfflineQueue] = React.useState(false);
  const pendingSyncIdRef = React.useRef<Map<string, string>>(new Map());

  const refreshOfflineQueue = React.useCallback(() => {
    setQueuedPunches(listOfflineAttendancePunches());
  }, []);

  const syncOfflineQueue = React.useCallback(async () => {
    if (typeof window === "undefined" || !navigator.onLine) return;
    if (listOfflineAttendancePunches().length === 0) return;

    setSyncingOfflineQueue(true);
    try {
      const summary = await replayOfflineAttendanceQueue();
      refreshOfflineQueue();
      if (summary.syncedCount > 0) {
        toast({
          tone: "success",
          title: `Synced ${summary.syncedCount} queued checkpoint${summary.syncedCount === 1 ? "" : "s"}`,
        });
        router.refresh();
      } else if (summary.blockedCount > 0 && summary.lastBlockReason) {
        toast({
          tone: "error",
          title: "Queued check-in blocked by geofence",
          description: summary.lastBlockReason,
        });
        router.refresh();
      } else if (summary.failedCount > 0) {
        toast({
          tone: "error",
          title: "Some offline punches need review",
          description:
            "Check the queued punch banner below to regularize or discard.",
        });
      }
    } finally {
      setSyncingOfflineQueue(false);
    }
  }, [refreshOfflineQueue, router, toast]);

  React.useEffect(() => {
    const initTimer = window.setTimeout(() => {
      const pending = listOfflineAttendancePunches();
      setQueuedPunches(pending);
      if (pending.length > 0 && navigator.onLine) {
        void syncOfflineQueue();
      }
    }, 0);
    const onOnline = () => {
      void syncOfflineQueue();
    };
    window.addEventListener("online", onOnline);
    return () => {
      window.clearTimeout(initTimer);
      window.removeEventListener("online", onOnline);
    };
  }, [syncOfflineQueue]);

  // Regularization / WFH dialog state
  const [regModalOpen, setRegModalOpen] = React.useState(false);
  const [regDate, setRegDate] = React.useState(overview.todayDate);
  const [regStatus, setRegStatus] = React.useState<
    "present" | "half_day" | "paid_leave" | "unpaid_leave"
  >("present");
  const [regReason, setRegReason] = React.useState("");
  const [regNotes, setRegNotes] = React.useState("");
  const [regError, setRegError] = React.useState<string | null>(null);
  const [regSaving, setRegSaving] = React.useState(false);

  // History state
  const [showAllMonthDays, setShowAllMonthDays] = React.useState(false);
  const [drawerDate, setDrawerDate] = React.useState<string | null>(
    selectedRouteDate
  );

  // Leave request form state
  const [leaveType, setLeaveType] = React.useState<LeaveType>("casual");
  const [leaveStartDate, setLeaveStartDate] = React.useState(overview.todayDate);
  const [leaveEndDate, setLeaveEndDate] = React.useState(overview.todayDate);
  const [leaveIsHalfDay, setLeaveIsHalfDay] = React.useState(false);
  const [leaveHalfDayPeriod, setLeaveHalfDayPeriod] = React.useState<
    "first_half" | "second_half"
  >("first_half");
  const [leaveReason, setLeaveReason] = React.useState("");
  const [leaveError, setLeaveError] = React.useState<string | null>(null);
  const [leaveSubmitting, setLeaveSubmitting] = React.useState(false);
  const [cancelTargetId, setCancelTargetId] = React.useState<string | null>(
    null
  );
  const [cancellingLeave, setCancellingLeave] = React.useState(false);

  const {
    todayDate,
    year,
    month,
    policy,
    hasHomeCoords,
    effectiveMode,
    todayDay,
    todayCheckpoints,
    monthRegister,
    leaveBalances,
    leaveRequests,
    regularizations,
    holidays,
  } = overview;

  const isCheckedIn = Boolean(todayDay?.check_in_at);
  const isCheckedOut = Boolean(todayDay?.check_out_at);
  const isDayOverridden = Boolean(todayDay?.is_manual_override);
  const needsSelfie =
    policy.require_selfie_on_punch &&
    !isDayOverridden &&
    (!isCheckedIn || !isCheckedOut);

  const latestBlockedCheckIn = React.useMemo<LocationCheckpointRow | null>(() => {
    if (isCheckedIn || isDayOverridden) return null;
    if (
      lastPunchResult?.blocked &&
      lastPunchResult.checkpoint.checkpoint_type === "check_in"
    ) {
      return lastPunchResult.checkpoint;
    }
    const blocked = todayCheckpoints.filter(
      (cp) =>
        cp.checkpoint_type === "check_in" &&
        cp.geofence_result === "blocked_override"
    );
    return blocked.length > 0 ? blocked[blocked.length - 1] : null;
  }, [isCheckedIn, isDayOverridden, lastPunchResult, todayCheckpoints]);

  const blockedReasonText = React.useMemo(() => {
    if (!latestBlockedCheckIn) return null;
    if (
      lastPunchResult?.blocked &&
      lastPunchResult.checkpoint.checkpoint_type === "check_in" &&
      lastPunchResult.blockReason
    ) {
      return lastPunchResult.blockReason;
    }
    if (latestBlockedCheckIn.distance_from_home_m != null) {
      return `Your last check-in attempt was blocked because you were ${formatDistance(latestBlockedCheckIn.distance_from_home_m)} from home. Move outside your home exclusion radius or request regularization / WFH approval.`;
    }
    return "Your last check-in attempt was blocked by the attendance geofence policy. Submit a regularization or WFH request for manager approval.";
  }, [lastPunchResult, latestBlockedCheckIn]);

  const latestCheckOutFlagged = React.useMemo<{
    flagged: boolean;
    insideHome: boolean;
    outsideOffice: boolean;
    extraFlags: string[];
  }>(() => {
    const checkOutCp =
      lastPunchResult?.checkpoint.checkpoint_type === "check_out"
        ? lastPunchResult.checkpoint
        : [...todayCheckpoints]
            .reverse()
            .find((cp) => cp.checkpoint_type === "check_out") ?? null;

    const cpFlags = checkOutCp?.flags ?? [];
    const dayFlags = todayDay?.flags ?? [];
    const allFlags = Array.from(new Set([...cpFlags, ...dayFlags]));
    const insideHome = allFlags.includes("checkout_inside_home_radius");
    const outsideOffice = allFlags.includes("checkout_outside_office_radius");
    const flagged =
      insideHome ||
      outsideOffice ||
      checkOutCp?.geofence_result === "flagged";

    return {
      flagged,
      insideHome,
      outsideOffice,
      extraFlags: allFlags.filter(
        (f) =>
          f !== "checkout_inside_home_radius" &&
          f !== "checkout_outside_office_radius"
      ),
    };
  }, [lastPunchResult, todayCheckpoints, todayDay]);

  const latestDistanceCheckpoint = React.useMemo<LocationCheckpointRow | null>(() => {
    if (lastPunchResult?.checkpoint) {
      return lastPunchResult.checkpoint;
    }
    if (todayCheckpoints.length === 0) return null;
    return todayCheckpoints[todayCheckpoints.length - 1];
  }, [lastPunchResult, todayCheckpoints]);

  const activeMovementState = React.useMemo<
    "idle" | "travelling" | "at_stop"
  >(() => {
    const movement = todayCheckpoints.filter(
      (cp) =>
        cp.checkpoint_type === "travel_start" ||
        cp.checkpoint_type === "stop_arrive" ||
        cp.checkpoint_type === "stop_leave"
    );
    const latest = movement[movement.length - 1];
    if (!latest) return "idle";
    if (latest.checkpoint_type === "travel_start") return "travelling";
    if (latest.checkpoint_type === "stop_arrive") return "at_stop";
    return "idle";
  }, [todayCheckpoints]);

  const blockedAttemptsToday = React.useMemo(
    () =>
      todayCheckpoints.filter(
        (cp) => cp.geofence_result === "blocked_override"
      ),
    [todayCheckpoints]
  );

  // History computed rows & summary
  const visibleHistoryRows = React.useMemo(() => {
    const filtered = showAllMonthDays
      ? monthRegister
      : monthRegister.filter((entry) => entry.status !== "not_applicable");
    return [...filtered].reverse();
  }, [monthRegister, showAllMonthDays]);

  const historySummary = React.useMemo(() => {
    const totals = computeMonthlyAttendanceTotals(monthRegister);
    return {
      present: totals.fullDaysWorked,
      halfDay: totals.halfDaysWorked,
      leave: totals.paidLeaveDays + totals.unpaidLeaveDays,
      absent: totals.absent,
      late: totals.lateDays,
      flagged: totals.flaggedPunches,
    };
  }, [monthRegister]);

  const selectedHistoryEntry = React.useMemo(
    () =>
      drawerDate
        ? monthRegister.find((entry) => entry.attendanceDate === drawerDate) ??
          null
        : null,
    [drawerDate, monthRegister]
  );

  const activeDrawerRoute = React.useMemo<EmployeeRouteSummaryResult | null>(() => {
    if (!drawerDate) return null;
    if (drawerDate === todayDate) return todayRouteSummary;
    if (selectedRouteSummary?.date === drawerDate) return selectedRouteSummary;
    return null;
  }, [drawerDate, todayDate, todayRouteSummary, selectedRouteSummary]);

  // Leave balance cards (Jan–Dec)
  const balanceCards = React.useMemo<LeaveBalanceCardItem[]>(() => {
    const byType = new Map(leaveBalances.map((b) => [b.leave_type, b]));
    const quota = policy.default_annual_leave_quota ?? {};
    const orderedKeys = Array.from(
      new Set([
        "casual",
        "sick",
        "earned",
        ...Object.keys(quota).filter((k) => k !== "unpaid"),
        ...leaveBalances
          .map((b) => b.leave_type)
          .filter((k) => k !== "unpaid"),
      ])
    );

    return orderedKeys.map((type) => {
      const row = byType.get(type as LeaveType);
      const allocated = row
        ? Number(row.allocated_days)
        : Number(quota[type] ?? 0);
      const carriedForward = row ? Number(row.carried_forward_days) : 0;
      const used = row ? Number(row.used_days) : 0;
      const remaining = Number((allocated + carriedForward - used).toFixed(1));
      return {
        leaveType: type,
        label:
          LEAVE_TYPE_LABELS[type] ??
          type.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
        allocated,
        carriedForward,
        used,
        remaining,
        hasLedgerRow: Boolean(row),
      };
    });
  }, [leaveBalances, policy.default_annual_leave_quota]);

  const activeHolidays = React.useMemo(
    () =>
      holidays
        .filter((h) => h.is_active)
        .sort((a, b) => a.holiday_date.localeCompare(b.holiday_date)),
    [holidays]
  );

  const previewLeaveDays = React.useMemo(() => {
    const effectiveEnd = leaveIsHalfDay ? leaveStartDate : leaveEndDate;
    if (!leaveStartDate || !effectiveEnd || effectiveEnd < leaveStartDate) {
      return 0;
    }
    try {
      return countWorkingLeaveDays({
        startDate: leaveStartDate,
        endDate: effectiveEnd,
        isHalfDay: leaveIsHalfDay,
        workingHours,
        holidays: holidays.map((h) => ({
          holidayDate: h.holiday_date,
          name: h.name,
          holidayType: h.holiday_type,
          isActive: h.is_active,
        })),
      });
    } catch {
      return 0;
    }
  }, [leaveStartDate, leaveEndDate, leaveIsHalfDay, workingHours, holidays]);

  const selectedBalanceCard = React.useMemo(
    () => balanceCards.find((card) => card.leaveType === leaveType) ?? null,
    [balanceCards, leaveType]
  );
  const projectedBalance =
    leaveType !== "unpaid" && selectedBalanceCard
      ? Number((selectedBalanceCard.remaining - previewLeaveDays).toFixed(1))
      : null;

  function handleTabChange(nextTab: string) {
    const normalized: "today" | "history" | "leaves" =
      nextTab === "history" || nextTab === "leaves" ? nextTab : "today";
    setActiveTab(normalized);
  }

  function openRegularizationModal(prefillReason?: string) {
    setRegDate(todayDate);
    setRegStatus("present");
    setRegReason(
      prefillReason ??
        "Working from home / unable to check in outside home exclusion radius."
    );
    setRegNotes("");
    setRegError(null);
    setRegModalOpen(true);
  }

  async function handlePunch(checkpointType: CheckpointType) {
    if (!canPunch || punchingType !== null) return;
    setPunchError(null);

    const isDayTransition =
      checkpointType === "check_in" || checkpointType === "check_out";
    if (isDayTransition && policy.require_selfie_on_punch && !selfieBlob) {
      setPunchError("Capture a live selfie above before checking in or out.");
      return;
    }

    setPunchingType(checkpointType);
    let capturedCoords: CapturedCoords | null = null;
    let queuedSyncId: string | null = null;
    let trimmedLabel: string | undefined;

    try {
      const coords = await captureCurrentPosition();
      capturedCoords = coords;
      setLastCapturedCoords(coords);

      let selfieFormData: FormData | undefined;
      if (isDayTransition && selfieBlob) {
        selfieFormData = new FormData();
        selfieFormData.append("file", selfieBlob, "attendance-selfie.jpg");
      }

      trimmedLabel =
        checkpointType === "stop_arrive" && stopLabel.trim()
          ? stopLabel.trim()
          : undefined;

      const syncKey = checkpointType;
      let clientSyncId = pendingSyncIdRef.current.get(syncKey);
      if (!clientSyncId) {
        clientSyncId = createClientSyncId();
        pendingSyncIdRef.current.set(syncKey, clientSyncId);
      }
      queuedSyncId = clientSyncId;

      if (!navigator.onLine) {
        await enqueueOfflineAttendancePunch(
          {
            clientSyncId,
            checkpointType,
            source: "pwa_manual",
            capturedAt: coords.capturedAt,
            lat: coords.lat,
            lng: coords.lng,
            accuracyM: coords.accuracyM,
            label: trimmedLabel ?? null,
          },
          isDayTransition ? selfieBlob : null
        );
        pendingSyncIdRef.current.delete(syncKey);
        refreshOfflineQueue();
        if (isDayTransition) {
          setSelfieBlob(null);
          setSelfieResetKey((prev) => prev + 1);
        }
        if (checkpointType === "stop_arrive") {
          setStopLabel("");
        }
        toast({
          title: "Saved offline in dead-zone queue",
          description:
            "GPS and selfie stored locally. Will auto-sync when signal returns.",
          tone: "info",
        });
        return;
      }

      const res = await recordPunchCheckpointAction(
        {
          checkpointType,
          source: "pwa_manual",
          capturedAt: coords.capturedAt,
          lat: coords.lat,
          lng: coords.lng,
          accuracyM: coords.accuracyM,
          label: trimmedLabel,
          clientSyncId,
        },
        selfieFormData
      );
      // Clear once any server response (success, blocked, or validation error) arrives.
      pendingSyncIdRef.current.delete(syncKey);

      if (!res.ok) {
        setPunchError(res.error);
        toast({
          title: "Punch failed",
          description: res.error,
          tone: "error",
        });
        return;
      }

      setLastPunchResult(res.data);

      if (res.data.blocked) {
        toast({
          title: "Check-in blocked",
          description:
            res.data.blockReason ??
            "You are outside the allowed punch geofence.",
          tone: "error",
        });
        router.refresh();
        return;
      }

      if (isDayTransition) {
        setSelfieBlob(null);
        setSelfieResetKey((prev) => prev + 1);
      }
      if (checkpointType === "stop_arrive") {
        setStopLabel("");
      }

      const isFlaggedCheckout =
        checkpointType === "check_out" &&
        (res.data.checkpoint.geofence_result === "flagged" ||
          res.data.checkpoint.flags.includes("checkout_inside_home_radius"));

      if (isFlaggedCheckout) {
        toast({
          title: "Checked out (flagged for review)",
          description: res.data.checkpoint.flags.includes(
            "checkout_inside_home_radius"
          )
            ? "Your GPS was inside your home exclusion radius."
            : "Your check-out location was flagged for manager review.",
          tone: "info",
        });
      } else {
        const actionLabels: Record<CheckpointType, string> = {
          check_in: "Checked in",
          check_out: "Checked out",
          travel_start: "Travel started",
          stop_arrive: "Checked in at stop",
          stop_leave: "Left stop",
          manual_ping: "Location recorded",
        };
        toast({
          title: actionLabels[checkpointType],
          description: `GPS ±${coords.accuracyM ?? "?"}m captured.`,
          tone: "success",
        });
      }

      router.refresh();
    } catch (err) {
      if (capturedCoords && queuedSyncId) {
        await enqueueOfflineAttendancePunch(
          {
            clientSyncId: queuedSyncId,
            checkpointType,
            source: "pwa_manual",
            capturedAt: capturedCoords.capturedAt,
            lat: capturedCoords.lat,
            lng: capturedCoords.lng,
            accuracyM: capturedCoords.accuracyM,
            label: trimmedLabel ?? null,
          },
          isDayTransition ? selfieBlob : null
        );
        pendingSyncIdRef.current.delete(checkpointType);
        refreshOfflineQueue();
        if (isDayTransition) {
          setSelfieBlob(null);
          setSelfieResetKey((prev) => prev + 1);
        }
        if (checkpointType === "stop_arrive") {
          setStopLabel("");
        }
        toast({
          title: "Connection lost — saved offline",
          description:
            "Queued with your captured GPS & selfie. Tap Sync Now once online.",
          tone: "info",
        });
        return;
      }
      const msg =
        err instanceof Error
          ? err.message
          : "Unable to record attendance checkpoint.";
      setPunchError(msg);
      toast({ title: "Location error", description: msg, tone: "error" });
    } finally {
      setPunchingType(null);
    }
  }

  async function handleSubmitRegularization(e: React.FormEvent) {
    e.preventDefault();
    setRegError(null);
    if (regReason.trim().length < 5) {
      setRegError("Please enter a brief reason (at least 5 characters).");
      return;
    }

    setRegSaving(true);
    try {
      const res = await submitRegularizationRequestAction({
        attendanceDate: regDate,
        requestedStatus: regStatus,
        reason: regReason.trim(),
        notes: regNotes.trim() || null,
      });

      if (!res.ok) {
        setRegError(res.error);
        return;
      }

      toast({
        title: "Regularization requested",
        description: `Submitted for ${regDate}. Your manager will review it in Approvals.`,
        tone: "success",
      });
      setRegModalOpen(false);
      router.refresh();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Network error submitting regularization request. Please try again.";
      setRegError(msg);
      toast({
        title: "Could not submit regularization",
        description: msg,
        tone: "error",
      });
    } finally {
      setRegSaving(false);
    }
  }

  function handleOpenHistoryDay(date: string) {
    setDrawerDate(date);
    if (date !== todayDate && selectedRouteSummary?.date !== date) {
      startRouteTransition(() => {
        router.push(`/attendance?tab=history&routeDate=${date}`, {
          scroll: false,
        });
      });
    }
  }

  function handleCloseHistoryDrawer() {
    setDrawerDate(null);
    if (selectedRouteDate) {
      startRouteTransition(() => {
        router.replace("/attendance?tab=history", { scroll: false });
      });
    }
  }

  async function handleSubmitLeave(e: React.FormEvent) {
    e.preventDefault();
    setLeaveError(null);
    const effectiveEndDate = leaveIsHalfDay ? leaveStartDate : leaveEndDate;
    if (effectiveEndDate < leaveStartDate) {
      setLeaveError("End date cannot be earlier than start date.");
      return;
    }
    if (previewLeaveDays <= 0) {
      setLeaveError(
        "Selected date range contains no working days after excluding week-offs and mandatory holidays."
      );
      return;
    }
    if (leaveReason.trim().length < 5) {
      setLeaveError("Please provide a reason (at least 5 characters).");
      return;
    }

    setLeaveSubmitting(true);
    try {
      const res = await submitLeaveRequestAction({
        leaveType,
        startDate: leaveStartDate,
        endDate: effectiveEndDate,
        isHalfDay: leaveIsHalfDay,
        halfDayPeriod: leaveIsHalfDay ? leaveHalfDayPeriod : null,
        reason: leaveReason.trim(),
      });

      if (!res.ok) {
        setLeaveError(res.error);
        return;
      }

      toast({
        title: "Leave request submitted",
        description: `${LEAVE_TYPE_LABELS[leaveType] ?? leaveType} (${formatDayNumber(previewLeaveDays)} day${previewLeaveDays === 1 ? "" : "s"}) sent for approval.`,
        tone: "success",
      });
      setLeaveReason("");
      setLeaveIsHalfDay(false);
      setLeaveStartDate(todayDate);
      setLeaveEndDate(todayDate);
      router.refresh();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Network error submitting leave request. Please try again.";
      setLeaveError(msg);
      toast({
        title: "Could not submit leave request",
        description: msg,
        tone: "error",
      });
    } finally {
      setLeaveSubmitting(false);
    }
  }

  async function handleConfirmCancelLeave() {
    if (!cancelTargetId) return;
    setCancellingLeave(true);
    try {
      const res = await decideLeaveRequestAction({
        leaveRequestId: cancelTargetId,
        decision: "cancelled",
        decisionNote: "",
      });
      if (!res.ok) {
        toast({
          title: "Could not cancel leave",
          description: res.error,
          tone: "error",
        });
        return;
      }
      toast({
        title: "Leave request cancelled",
        tone: "info",
      });
      setCancelTargetId(null);
      router.refresh();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Network error cancelling leave request. Please try again.";
      toast({
        title: "Could not cancel leave",
        description: msg,
        tone: "error",
      });
    } finally {
      setCancellingLeave(false);
    }
  }

  const pendingLeaveCount = leaveRequests.filter(
    (r) => r.status === "pending"
  ).length;

  return (
    <div className="space-y-5">
      <Tabs
        activeTab={activeTab}
        onChange={handleTabChange}
        items={[
          { id: "today", label: "Today" },
          { id: "history", label: "History" },
          {
            id: "leaves",
            label: "Leaves & Holidays",
            count: pendingLeaveCount > 0 ? pendingLeaveCount : undefined,
          },
        ]}
      />

      {/* ===================== TODAY TAB ===================== */}
      {activeTab === "today" ? (
        <div className="space-y-5">
          {/* Offline dead-zone queue banner */}
          {queuedPunches.length > 0 ? (
            <div
              role="status"
              className="space-y-2.5 rounded-lg border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-200"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2 font-semibold">
                  <WifiOff className="h-4 w-4 text-amber-700 dark:text-amber-400" />
                  {queuedPunches.length} offline checkpoint
                  {queuedPunches.length === 1 ? "" : "s"} waiting to sync
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={syncingOfflineQueue}
                  onClick={() => void syncOfflineQueue()}
                >
                  {syncingOfflineQueue ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  {syncingOfflineQueue ? "Syncing..." : "Sync Now"}
                </Button>
              </div>
              <div className="space-y-1.5">
                {queuedPunches.map((qp) => (
                  <div
                    key={qp.clientSyncId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded border border-amber-200/80 bg-surface/80 px-2.5 py-1.5 dark:border-amber-900/50"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5 font-medium text-text-primary">
                        <span className="capitalize">
                          {qp.checkpointType.replace(/_/g, " ")}
                        </span>
                        <span className="font-mono text-[11px] text-text-muted">
                          {formatTime(qp.capturedAt, companyTimezone)}
                        </span>
                        {qp.hasSelfie ? (
                          <Badge tone="indigo">Selfie queued</Badge>
                        ) : null}
                        {qp.label ? (
                          <span className="text-text-secondary">
                            · {qp.label}
                          </span>
                        ) : null}
                      </div>
                      {qp.lastError ? (
                        <p className="text-[11px] text-rose-700 dark:text-rose-300">
                          {qp.lastError}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {qp.lastError ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-[11px]"
                          onClick={() =>
                            openRegularizationModal(
                              `Offline punch sync issue (${qp.lastError})`
                            )
                          }
                        >
                          Regularize
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-[11px] text-text-muted hover:text-rose-700"
                        onClick={async () => {
                          await removeOfflineAttendancePunch(qp.clientSyncId);
                          refreshOfflineQueue();
                        }}
                        aria-label={`Discard offline ${qp.checkpointType}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {/* Blocked check-in hard block banner */}
          {blockedReasonText ? (
            <div
              role="alert"
              className="flex flex-col gap-3 rounded-lg border border-rose-200 bg-rose-50 p-4 dark:border-rose-900/70 dark:bg-rose-950/40 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-2.5 text-xs text-rose-900 dark:text-rose-200">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
                <div className="space-y-1">
                  <p className="text-sm font-semibold">
                    Check-in blocked by attendance geofence
                  </p>
                  <p className="leading-relaxed">{blockedReasonText}</p>
                </div>
              </div>
              <Button
                variant="danger"
                onClick={() => openRegularizationModal()}
                className="w-full shrink-0 sm:w-auto"
              >
                Request Regularization / WFH
              </Button>
            </div>
          ) : null}

          {/* Flagged checkout warning banner */}
          {isCheckedOut && latestCheckOutFlagged.flagged ? (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-200"
            >
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
              <div className="space-y-1">
                <p className="text-sm font-semibold">
                  Check-out recorded — flagged for review
                </p>
                <p className="leading-relaxed">
                  {latestCheckOutFlagged.insideHome
                    ? "Your check-out succeeded, but your GPS location was inside your home exclusion radius. Your manager may review this punch."
                    : latestCheckOutFlagged.outsideOffice
                      ? "Your check-out succeeded, but your GPS location was outside the office geofence."
                      : "Your check-out succeeded with a geofence warning."}
                </p>
                {latestCheckOutFlagged.extraFlags.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {latestCheckOutFlagged.extraFlags.map((flag) => (
                      <Badge key={flag} tone="amber">
                        {humanizeFlag(flag)}
                      </Badge>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* Primary Check In / Check Out Card */}
          <Card>
            <CardHeader>
              <div className="min-w-0">
                <CardTitle className="flex flex-wrap items-center gap-2">
                  <Fingerprint className="h-4 w-4 text-brand-accent" />
                  <span>{formatDateLabel(todayDate)}</span>
                </CardTitle>
                <p className="mt-0.5 text-xs text-text-secondary">
                  Mode: {ATTENDANCE_MODE_LABELS[effectiveMode]}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {isCheckedOut ? (
                  <Badge tone="slate">Checked Out</Badge>
                ) : isCheckedIn ? (
                  <Badge tone="emerald">Checked In</Badge>
                ) : (
                  <Badge tone="amber">Not Checked In</Badge>
                )}
                {todayDay?.is_late ? (
                  <Badge tone="amber">
                    Late ({todayDay.late_minutes}m)
                  </Badge>
                ) : null}
                {todayDay?.is_field_duty ? (
                  <Badge tone="sky">Field Duty</Badge>
                ) : null}
                {todayDay?.is_manual_override ? (
                  <Badge tone="indigo">Manual Override</Badge>
                ) : null}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Key metrics strip */}
              <div className="grid grid-cols-3 gap-2 sm:gap-3">
                <div className="rounded-lg border border-border-default bg-canvas px-3 py-2.5">
                  <p className="text-[11px] font-medium text-text-muted">
                    Check In
                  </p>
                  <p className="mt-0.5 font-mono text-sm font-semibold text-text-primary">
                    {formatTime(todayDay?.check_in_at ?? null, companyTimezone)}
                  </p>
                </div>
                <div className="rounded-lg border border-border-default bg-canvas px-3 py-2.5">
                  <p className="text-[11px] font-medium text-text-muted">
                    Check Out
                  </p>
                  <p className="mt-0.5 font-mono text-sm font-semibold text-text-primary">
                    {formatTime(
                      todayDay?.check_out_at ?? null,
                      companyTimezone
                    )}
                  </p>
                </div>
                <div className="rounded-lg border border-border-default bg-canvas px-3 py-2.5">
                  <p className="text-[11px] font-medium text-text-muted">
                    Worked
                  </p>
                  <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-text-primary">
                    {formatWorkedDuration(todayDay?.worked_minutes ?? 0)}
                  </p>
                </div>
              </div>

              {/* Distance & GPS status strip */}
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border-default bg-canvas/60 px-3 py-2.5 text-xs">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-text-muted" />
                {latestDistanceCheckpoint ? (
                  <>
                    {latestDistanceCheckpoint.distance_from_home_m != null ? (
                      <Badge
                        tone={
                          latestDistanceCheckpoint.geofence_result ===
                            "blocked_override" ||
                          latestDistanceCheckpoint.flags.includes(
                            "checkout_inside_home_radius"
                          )
                            ? "rose"
                            : "emerald"
                        }
                      >
                        Home:{" "}
                        {formatDistance(
                          latestDistanceCheckpoint.distance_from_home_m
                        )}
                      </Badge>
                    ) : null}
                    {latestDistanceCheckpoint.distance_from_office_m != null ? (
                      <Badge tone="slate">
                        Office:{" "}
                        {formatDistance(
                          latestDistanceCheckpoint.distance_from_office_m
                        )}
                      </Badge>
                    ) : null}
                    {latestDistanceCheckpoint.matched_distance_m != null ? (
                      <Badge tone="blue">
                        Customer site:{" "}
                        {formatDistance(
                          latestDistanceCheckpoint.matched_distance_m
                        )}
                      </Badge>
                    ) : null}
                    <span className="font-mono text-[11px] text-text-muted">
                      GPS ±
                      {latestDistanceCheckpoint.accuracy_m != null
                        ? Math.round(latestDistanceCheckpoint.accuracy_m)
                        : lastCapturedCoords?.accuracyM ?? "?"}
                      m
                    </span>
                  </>
                ) : (
                  <span className="text-text-secondary">
                    Live GPS distance will be verified when you punch.
                  </span>
                )}
                {!hasHomeCoords &&
                (effectiveMode === "home_exclusion_only" ||
                  effectiveMode === "office_and_home") ? (
                  <span className="text-[11px] text-amber-700 dark:text-amber-400">
                    Home coordinates not configured yet.
                  </span>
                ) : null}
              </div>

              {/* Selfie capture when required */}
              {canPunch && needsSelfie ? (
                <SelfieCapture
                  key={selfieResetKey}
                  disabled={punchingType !== null}
                  onCapture={(blob) => {
                    setSelfieBlob(blob);
                    setPunchError(null);
                  }}
                  onClear={() => setSelfieBlob(null)}
                />
              ) : null}

              <FormAlert message={punchError} />

              {/* Primary punch action buttons */}
              {!canPunch ? (
                <p className="text-xs text-text-muted">
                  Your role has view-only attendance access and cannot record
                  punches.
                </p>
              ) : isDayOverridden ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-indigo-50/70 p-3 text-xs text-indigo-900 dark:border-indigo-900/60 dark:bg-indigo-950/30 dark:text-indigo-200">
                  <span>
                    Today&apos;s attendance was manually updated by a manager
                    {todayDay?.override_reason
                      ? `: "${todayDay.override_reason}"`
                      : "."}
                  </span>
                </div>
              ) : isCheckedOut ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
                  <span className="inline-flex items-center gap-2 font-medium">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    Attendance complete for today.
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => openRegularizationModal("Correction needed for today's attendance punch.")}
                  >
                    Request Correction
                  </Button>
                </div>
              ) : (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  {!isCheckedIn ? (
                    <Button
                      variant="accent"
                      size="lg"
                      disabled={
                        punchingType !== null ||
                        (policy.require_selfie_on_punch && !selfieBlob)
                      }
                      onClick={() => void handlePunch("check_in")}
                      className="w-full sm:w-auto sm:min-w-44"
                    >
                      {punchingType === "check_in" ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Capturing GPS & Checking In...
                        </>
                      ) : (
                        <>
                          <LogIn className="h-4 w-4" />
                          Check In
                        </>
                      )}
                    </Button>
                  ) : (
                    <Button
                      variant="primary"
                      size="lg"
                      disabled={
                        punchingType !== null ||
                        (policy.require_selfie_on_punch && !selfieBlob)
                      }
                      onClick={() => void handlePunch("check_out")}
                      className="w-full sm:w-auto sm:min-w-44"
                    >
                      {punchingType === "check_out" ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Capturing GPS & Checking Out...
                        </>
                      ) : (
                        <>
                          <LogOut className="h-4 w-4" />
                          Check Out
                        </>
                      )}
                    </Button>
                  )}

                  <Button
                    variant="secondary"
                    size="lg"
                    disabled={punchingType !== null}
                    onClick={() => openRegularizationModal()}
                    className="w-full sm:w-auto"
                  >
                    Request Regularization / WFH
                  </Button>
                </div>
              )}

              {canPunch &&
              needsSelfie &&
              !selfieBlob &&
              !isDayOverridden &&
              !isCheckedOut ? (
                <p className="text-[11px] text-text-muted">
                  A live front-camera selfie is required before{" "}
                  {isCheckedIn ? "checking out" : "checking in"}.
                </p>
              ) : null}
            </CardContent>
          </Card>

          {/* Active Travel & Stop Tracking Card */}
          {canPunch ? (
            <Card>
              <CardHeader>
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Navigation className="h-4 w-4 text-brand-accent" />
                    Field Travel &amp; Stops
                  </CardTitle>
                  <p className="mt-0.5 text-xs text-text-secondary">
                    Log travel legs and site visits to build an accurate daily
                    route summary.
                  </p>
                </div>
                <Badge
                  tone={
                    activeMovementState === "at_stop"
                      ? "blue"
                      : activeMovementState === "travelling"
                        ? "sky"
                        : "slate"
                  }
                >
                  {activeMovementState === "at_stop"
                    ? "At Stop"
                    : activeMovementState === "travelling"
                      ? "Travelling"
                      : "Idle"}
                </Badge>
              </CardHeader>
              <CardContent className="space-y-3">
                <FormField
                  label="Stop label (optional)"
                  hint="Used when you tap Check in at Stop for locations without a customer geofence."
                >
                  <Input
                    value={stopLabel}
                    onChange={(e) => setStopLabel(e.target.value)}
                    maxLength={180}
                    placeholder="e.g. ABC Printers main gate, parts supplier"
                    disabled={punchingType !== null}
                  />
                </FormField>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <Button
                    variant={
                      activeMovementState === "idle" ? "primary" : "secondary"
                    }
                    size="lg"
                    disabled={punchingType !== null}
                    onClick={() => void handlePunch("travel_start")}
                    className="w-full"
                  >
                    {punchingType === "travel_start" ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Navigation className="h-4 w-4" />
                    )}
                    Start Travel
                  </Button>
                  <Button
                    variant={
                      activeMovementState === "travelling"
                        ? "accent"
                        : "secondary"
                    }
                    size="lg"
                    disabled={punchingType !== null}
                    onClick={() => void handlePunch("stop_arrive")}
                    className="w-full"
                  >
                    {punchingType === "stop_arrive" ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <MapPin className="h-4 w-4" />
                    )}
                    Check in at Stop
                  </Button>
                  <Button
                    variant={
                      activeMovementState === "at_stop"
                        ? "primary"
                        : "secondary"
                    }
                    size="lg"
                    disabled={punchingType !== null}
                    onClick={() => void handlePunch("stop_leave")}
                    className="w-full"
                  >
                    {punchingType === "stop_leave" ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <LogOut className="h-4 w-4" />
                    )}
                    Leave Stop
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : null}

          {/* Today's Route Timeline */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <RouteIcon className="h-4 w-4 text-brand-accent" />
                Today&apos;s Route Timeline
              </CardTitle>
              <span className="font-mono text-[11px] text-text-muted">
                {todayCheckpoints.length} checkpoint
                {todayCheckpoints.length === 1 ? "" : "s"}
              </span>
            </CardHeader>
            <CardContent className="space-y-4">
              <RouteTimelinePanel
                summary={todayRouteSummary.summary}
                companyTimezone={companyTimezone}
                canViewCustomers={canViewCustomers}
              />

              {blockedAttemptsToday.length > 0 ? (
                <div className="space-y-1.5 rounded-lg border border-rose-200 bg-rose-50/50 p-3 dark:border-rose-900/50 dark:bg-rose-950/20">
                  <p className="text-xs font-semibold text-rose-800 dark:text-rose-200">
                    Blocked attempts today ({blockedAttemptsToday.length})
                  </p>
                  <div className="space-y-1 text-[11px] text-rose-800/90 dark:text-rose-200/90">
                    {blockedAttemptsToday.map((cp) => (
                      <div
                        key={cp.id}
                        className="flex flex-wrap items-center justify-between gap-2 font-mono"
                      >
                        <span>
                          {formatTime(cp.captured_at, companyTimezone)} —{" "}
                          {cp.checkpoint_type.replace(/_/g, " ")}
                        </span>
                        {cp.distance_from_home_m != null ? (
                          <span>
                            {formatDistance(cp.distance_from_home_m)} from home
                          </span>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>

          {/* Recent Regularization Requests */}
          {regularizations.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-text-muted" />
                  Recent Regularization Requests
                </CardTitle>
              </CardHeader>
              <CardContent className="divide-y divide-border-default p-0">
                {regularizations.slice(0, 5).map((req) => {
                  const payload = (req.payload ?? {}) as {
                    attendance_date?: string;
                    status?: string;
                  };
                  const statusMeta =
                    LEAVE_STATUS_META[req.status] ?? LEAVE_STATUS_META.pending;
                  return (
                    <div
                      key={req.id}
                      className="flex flex-col gap-1.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-text-primary">
                            {payload.attendance_date ?? "Date N/A"}
                          </span>
                          <Badge tone={statusMeta.tone}>
                            {statusMeta.label}
                          </Badge>
                          {payload.status ? (
                            <span className="text-[11px] capitalize text-text-muted">
                              Requested: {payload.status.replace(/_/g, " ")}
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-0.5 text-xs text-text-secondary">
                          {req.reason}
                        </p>
                      </div>
                      {req.decision_note ? (
                        <p className="text-[11px] text-text-muted sm:max-w-xs sm:text-right">
                          Note: {req.decision_note}
                        </p>
                      ) : null}
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          ) : null}
        </div>
      ) : null}

      {/* ===================== HISTORY TAB ===================== */}
      {activeTab === "history" ? (
        <div className="space-y-5">
          {/* Month KPI strip */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-lg border border-border-default bg-surface p-3">
              <p className="text-[11px] font-medium text-text-muted">Present</p>
              <p className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                {historySummary.present}
              </p>
            </div>
            <div className="rounded-lg border border-border-default bg-surface p-3">
              <p className="text-[11px] font-medium text-text-muted">
                Half Day
              </p>
              <p className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                {historySummary.halfDay}
              </p>
            </div>
            <div className="rounded-lg border border-border-default bg-surface p-3">
              <p className="text-[11px] font-medium text-text-muted">Leave</p>
              <p className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-sky-700 dark:text-sky-400">
                {historySummary.leave}
              </p>
            </div>
            <div className="rounded-lg border border-border-default bg-surface p-3">
              <p className="text-[11px] font-medium text-text-muted">Absent</p>
              <p className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-rose-700 dark:text-rose-400">
                {historySummary.absent}
              </p>
            </div>
            <div className="rounded-lg border border-border-default bg-surface p-3">
              <p className="text-[11px] font-medium text-text-muted">Late</p>
              <p className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-text-primary">
                {historySummary.late}
              </p>
            </div>
            <div className="rounded-lg border border-border-default bg-surface p-3">
              <p className="text-[11px] font-medium text-text-muted">Flagged</p>
              <p className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-text-primary">
                {historySummary.flagged}
              </p>
            </div>
          </div>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>{formatMonthHeading(year, month)}</CardTitle>
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-text-muted">
                  <span className="inline-flex items-center gap-1">
                    <span className="rounded bg-amber-100 px-1 font-mono font-semibold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                      L
                    </span>
                    Late
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="rounded bg-sky-100 px-1 font-mono font-semibold text-sky-800 dark:bg-sky-950/70 dark:text-sky-300">
                      F
                    </span>
                    Field Duty
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="rounded bg-rose-100 px-1 font-mono font-semibold text-rose-800 dark:bg-rose-950/70 dark:text-rose-300">
                      !
                    </span>
                    Flagged
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="rounded bg-indigo-100 px-1 font-mono font-semibold text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300">
                      M
                    </span>
                    Override
                  </span>
                </div>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setShowAllMonthDays((prev) => !prev)}
              >
                {showAllMonthDays ? "Hide upcoming / N/A" : "Show all days"}
              </Button>
            </CardHeader>
            <CardContent className="p-0">
              {visibleHistoryRows.length === 0 ? (
                <div className="p-5">
                  <EmptyState
                    icon={CalendarDays}
                    title="No attendance records yet this month"
                    description="Check in on the Today tab or toggle 'Show all days' to inspect the full calendar month."
                  />
                </div>
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-border-default bg-subtle/60 text-xs font-medium text-text-muted">
                        <tr>
                          <th className="px-5 py-2.5">Date</th>
                          <th className="px-4 py-2.5">Status</th>
                          <th className="px-4 py-2.5">Check In</th>
                          <th className="px-4 py-2.5">Check Out</th>
                          <th className="px-4 py-2.5">Worked</th>
                          <th className="px-4 py-2.5">Markers</th>
                          <th className="px-5 py-2.5 text-right">Route</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-default">
                        {visibleHistoryRows.map((entry) => {
                          const meta =
                            ATTENDANCE_STATUS_META[entry.status] ??
                            ATTENDANCE_STATUS_META.not_applicable;
                          return (
                            <tr
                              key={entry.attendanceDate}
                              className="h-11 transition-colors hover:bg-subtle/50"
                            >
                              <td className="px-5 py-2 font-medium text-text-primary">
                                <div>{formatDateLabel(entry.attendanceDate)}</div>
                                {entry.holidayName ? (
                                  <div className="text-[11px] font-normal text-indigo-700 dark:text-indigo-300">
                                    {entry.holidayName}
                                  </div>
                                ) : null}
                              </td>
                              <td className="px-4 py-2">
                                <Badge tone={meta.tone}>{meta.label}</Badge>
                              </td>
                              <td className="px-4 py-2 font-mono text-xs text-text-secondary">
                                {formatTime(
                                  entry.day?.checkInAt ?? null,
                                  companyTimezone
                                )}
                              </td>
                              <td className="px-4 py-2 font-mono text-xs text-text-secondary">
                                {formatTime(
                                  entry.day?.checkOutAt ?? null,
                                  companyTimezone
                                )}
                              </td>
                              <td className="px-4 py-2 font-mono text-xs tabular-nums text-text-secondary">
                                {formatWorkedDuration(
                                  entry.day?.workedMinutes ?? 0
                                )}
                              </td>
                              <td className="px-4 py-2">
                                <DayMarkers entry={entry} />
                              </td>
                              <td className="px-5 py-2 text-right">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() =>
                                    handleOpenHistoryDay(entry.attendanceDate)
                                  }
                                >
                                  View Route →
                                </Button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Card List */}
                  <div className="divide-y divide-border-default md:hidden">
                    {visibleHistoryRows.map((entry) => {
                      const meta =
                        ATTENDANCE_STATUS_META[entry.status] ??
                        ATTENDANCE_STATUS_META.not_applicable;
                      return (
                        <button
                          key={entry.attendanceDate}
                          type="button"
                          onClick={() =>
                            handleOpenHistoryDay(entry.attendanceDate)
                          }
                          className="flex min-h-14 w-full flex-col gap-2 px-4 py-3 text-left transition-colors hover:bg-subtle/60 active:bg-subtle cursor-pointer"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-text-primary">
                                {formatDateLabel(entry.attendanceDate)}
                              </p>
                              {entry.holidayName ? (
                                <p className="text-[11px] text-indigo-700 dark:text-indigo-300">
                                  {entry.holidayName}
                                </p>
                              ) : null}
                            </div>
                            <Badge tone={meta.tone}>{meta.label}</Badge>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-mono text-text-secondary">
                              {formatTime(
                                entry.day?.checkInAt ?? null,
                                companyTimezone
                              )}{" "}
                              –{" "}
                              {formatTime(
                                entry.day?.checkOutAt ?? null,
                                companyTimezone
                              )}{" "}
                              ·{" "}
                              {formatWorkedDuration(
                                entry.day?.workedMinutes ?? 0
                              )}
                            </span>
                            <DayMarkers entry={entry} />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* ===================== LEAVES & HOLIDAYS TAB ===================== */}
      {activeTab === "leaves" ? (
        <div className="space-y-5">
          {/* Calendar-Year Leave Balances */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-[15px] font-semibold text-text-primary">
                Leave Balances ({year} · Jan–Dec)
              </h2>
              <p className="text-xs text-text-muted">
                Negative balances display a warning badge and never block leave
                submission.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {balanceCards.map((card) => {
                const isNegative = card.remaining < 0;
                return (
                  <Card
                    key={card.leaveType}
                    className={
                      isNegative
                        ? "border-rose-300 bg-rose-50/30 dark:border-rose-900/70 dark:bg-rose-950/20"
                        : undefined
                    }
                  >
                    <CardContent className="space-y-2.5 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-semibold text-text-secondary">
                          {card.label}
                        </p>
                        {isNegative ? (
                          <Badge tone="rose">
                            <AlertTriangle className="h-3 w-3" />
                            Overdrawn ({formatDayNumber(card.remaining)}d)
                          </Badge>
                        ) : null}
                      </div>
                      <p
                        className={`font-mono text-2xl font-semibold tabular-nums ${
                          isNegative
                            ? "text-rose-700 dark:text-rose-400"
                            : "text-text-primary"
                        }`}
                      >
                        {formatDayNumber(card.remaining)}
                        <span className="ml-1 text-xs font-normal text-text-muted">
                          days left
                        </span>
                      </p>
                      <div className="grid grid-cols-3 gap-1 border-t border-border-default pt-2 text-[11px] text-text-muted">
                        <div>
                          <span className="block">Alloc</span>
                          <span className="font-mono font-medium text-text-secondary">
                            {formatDayNumber(card.allocated)}
                          </span>
                        </div>
                        <div>
                          <span className="block">Carry</span>
                          <span className="font-mono font-medium text-text-secondary">
                            {formatDayNumber(card.carriedForward)}
                          </span>
                        </div>
                        <div>
                          <span className="block">Used</span>
                          <span className="font-mono font-medium text-text-secondary">
                            {formatDayNumber(card.used)}
                          </span>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Leave Request Form */}
            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle>Apply for Leave</CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSubmitLeave} className="space-y-4">
                  <FormField label="Leave Type" required>
                    <Select
                      value={leaveType}
                      onChange={(e) =>
                        setLeaveType(e.target.value as LeaveType)
                      }
                    >
                      <option value="casual">Casual Leave</option>
                      <option value="sick">Sick Leave</option>
                      <option value="earned">Earned Leave</option>
                      <option value="comp_off">Comp Off</option>
                      <option value="unpaid">Unpaid Leave</option>
                    </Select>
                  </FormField>

                  <div className="flex items-center justify-between rounded-md border border-border-default bg-canvas px-3 py-2.5">
                    <div>
                      <p className="text-xs font-medium text-text-primary">
                        Half-day leave
                      </p>
                      <p className="text-[11px] text-text-muted">
                        Counts as 0.5 working day
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      aria-label="Half-day leave"
                      checked={leaveIsHalfDay}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setLeaveIsHalfDay(checked);
                        if (checked) {
                          setLeaveEndDate(leaveStartDate);
                        }
                      }}
                      className="h-5 w-5 rounded border-border-strong accent-brand-accent cursor-pointer"
                    />
                  </div>

                  {leaveIsHalfDay ? (
                    <FormField label="Half-day Period" required>
                      <Select
                        value={leaveHalfDayPeriod}
                        onChange={(e) =>
                          setLeaveHalfDayPeriod(
                            e.target.value as "first_half" | "second_half"
                          )
                        }
                      >
                        <option value="first_half">First Half</option>
                        <option value="second_half">Second Half</option>
                      </Select>
                    </FormField>
                  ) : null}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <FormField label="Start Date" required>
                      <Input
                        type="date"
                        value={leaveStartDate}
                        onChange={(e) => {
                          const next = e.target.value;
                          setLeaveStartDate(next);
                          if (leaveIsHalfDay || next > leaveEndDate) {
                            setLeaveEndDate(next);
                          }
                        }}
                      />
                    </FormField>
                    <FormField label="End Date" required>
                      <Input
                        type="date"
                        min={leaveStartDate}
                        disabled={leaveIsHalfDay}
                        value={leaveIsHalfDay ? leaveStartDate : leaveEndDate}
                        onChange={(e) => setLeaveEndDate(e.target.value)}
                      />
                    </FormField>
                  </div>

                  {/* Live working-days preview */}
                  <div className="rounded-lg border border-border-default bg-canvas px-3 py-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-text-secondary">
                        Working days counted
                      </span>
                      <span className="font-mono text-sm font-semibold tabular-nums text-text-primary">
                        {formatDayNumber(previewLeaveDays)} day
                        {previewLeaveDays === 1 ? "" : "s"}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-text-muted">
                      Week-offs and active public/company holidays are excluded.
                      Optional holidays are counted.
                    </p>
                  </div>

                  {projectedBalance !== null && projectedBalance < 0 ? (
                    <FormAlert
                      tone="warning"
                      message={`This request will put your ${selectedBalanceCard?.label ?? leaveType} balance at ${formatDayNumber(projectedBalance)} days. Submission is still allowed for manager approval.`}
                    />
                  ) : null}

                  <FormField label="Reason" required>
                    <Textarea
                      value={leaveReason}
                      onChange={(e) => setLeaveReason(e.target.value)}
                      maxLength={1000}
                      placeholder="Briefly share the reason for your leave..."
                    />
                  </FormField>

                  <FormAlert message={leaveError} />

                  <Button
                    type="submit"
                    variant="accent"
                    size="lg"
                    disabled={leaveSubmitting}
                    className="w-full"
                  >
                    {leaveSubmitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Submitting...
                      </>
                    ) : (
                      "Submit Leave Request"
                    )}
                  </Button>
                </form>
              </CardContent>
            </Card>

            {/* Right Column: Leave Requests + Active Holidays */}
            <div className="space-y-5 lg:col-span-7">
              <Card>
                <CardHeader>
                  <CardTitle>My Leave Requests</CardTitle>
                  <span className="font-mono text-[11px] text-text-muted">
                    {leaveRequests.length} total
                  </span>
                </CardHeader>
                <CardContent className="p-0">
                  {leaveRequests.length === 0 ? (
                    <div className="p-5">
                      <EmptyState
                        icon={CalendarDays}
                        title="No leave requests yet"
                        description="Submit a leave request using the form to track approvals here."
                      />
                    </div>
                  ) : (
                    <div className="divide-y divide-border-default">
                      {leaveRequests.map((req) => {
                        const statusMeta =
                          LEAVE_STATUS_META[req.status] ??
                          LEAVE_STATUS_META.pending;
                        return (
                          <div
                            key={req.id}
                            className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-start sm:justify-between sm:px-5"
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-semibold text-text-primary">
                                  {LEAVE_TYPE_LABELS[req.leave_type] ??
                                    req.leave_type}
                                </span>
                                <Badge tone={statusMeta.tone}>
                                  {statusMeta.label}
                                </Badge>
                                <span className="font-mono text-xs text-text-muted">
                                  {formatDayNumber(Number(req.days_count))}d
                                </span>
                              </div>
                              <p className="font-mono text-xs text-text-secondary">
                                {req.start_date}
                                {req.end_date !== req.start_date
                                  ? ` → ${req.end_date}`
                                  : ""}
                                {req.is_half_day
                                  ? ` · ${
                                      req.half_day_period === "second_half"
                                        ? "Second Half"
                                        : "First Half"
                                    }`
                                  : ""}
                              </p>
                              <p className="text-xs text-text-secondary">
                                {req.reason}
                              </p>
                              {req.decision_note || req.decider ? (
                                <p className="text-[11px] text-text-muted">
                                  {req.decider
                                    ? `Decided by ${req.decider.full_name}`
                                    : ""}
                                  {req.decider && req.decision_note
                                    ? " · "
                                    : ""}
                                  {req.decision_note ? req.decision_note : ""}
                                </p>
                              ) : null}
                            </div>
                            {req.status === "pending" ? (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => setCancelTargetId(req.id)}
                                className="w-full shrink-0 sm:w-auto"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                Cancel
                              </Button>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Flag className="h-4 w-4 text-brand-accent" />
                    Active Company Holidays ({year})
                  </CardTitle>
                  <span className="font-mono text-[11px] text-text-muted">
                    {activeHolidays.length} holiday
                    {activeHolidays.length === 1 ? "" : "s"}
                  </span>
                </CardHeader>
                <CardContent className="p-0">
                  {activeHolidays.length === 0 ? (
                    <div className="p-5">
                      <EmptyState
                        icon={Flag}
                        title={`No holidays configured for ${year}`}
                        description="Active public, company, and optional holidays will appear here once added by HR/Admin."
                      />
                    </div>
                  ) : (
                    <ul className="divide-y divide-border-default">
                      {activeHolidays.map((holiday) => {
                        const meta =
                          HOLIDAY_TYPE_META[holiday.holiday_type] ??
                          HOLIDAY_TYPE_META.public;
                        return (
                          <li
                            key={holiday.id}
                            className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-text-primary">
                                {holiday.name}
                              </p>
                              <p className="font-mono text-xs text-text-muted">
                                {formatDateLabel(holiday.holiday_date, {
                                  year: "numeric",
                                })}
                              </p>
                            </div>
                            <Badge tone={meta.tone}>{meta.label}</Badge>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      ) : null}

      {/* ===================== REGULARIZATION / WFH MODAL ===================== */}
      <Dialog
        open={regModalOpen}
        onClose={() => {
          if (!regSaving) setRegModalOpen(false);
        }}
        title="Request Regularization / WFH"
        description="Submit a request to your manager to record or adjust attendance for this date."
      >
        <form onSubmit={handleSubmitRegularization} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Attendance Date" required>
              <Input
                type="date"
                value={regDate}
                onChange={(e) => setRegDate(e.target.value)}
              />
            </FormField>
            <FormField label="Requested Status" required>
              <Select
                value={regStatus}
                onChange={(e) =>
                  setRegStatus(
                    e.target.value as
                      | "present"
                      | "half_day"
                      | "paid_leave"
                      | "unpaid_leave"
                  )
                }
              >
                <option value="present">Present (WFH / Field)</option>
                <option value="half_day">Half Day</option>
                <option value="paid_leave">Paid Leave</option>
                <option value="unpaid_leave">Unpaid Leave</option>
              </Select>
            </FormField>
          </div>
          <FormField label="Reason" required>
            <Textarea
              value={regReason}
              onChange={(e) => setRegReason(e.target.value)}
              maxLength={1000}
              placeholder="Explain why you need regularization or WFH approval..."
            />
          </FormField>
          <FormField label="Additional notes (optional)">
            <Textarea
              value={regNotes}
              onChange={(e) => setRegNotes(e.target.value)}
              maxLength={1000}
              placeholder="Optional context such as client visit or connectivity issue..."
            />
          </FormField>
          <FormAlert message={regError} />
          <FormFooter
            onCancel={() => setRegModalOpen(false)}
            submitLabel="Submit Request"
            savingLabel="Submitting..."
            saving={regSaving}
          />
        </form>
      </Dialog>

      {/* ===================== HISTORY DAY ROUTE DRAWER ===================== */}
      <Dialog
        open={drawerDate !== null}
        onClose={handleCloseHistoryDrawer}
        title={
          drawerDate
            ? `Route Summary — ${formatDateLabel(drawerDate, { year: "numeric" })}`
            : "Route Summary"
        }
        description="Chronological GPS checkpoints, stops, and daily attendance details."
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-4">
          {selectedHistoryEntry ? (
            <div className="space-y-3 rounded-lg border border-border-default bg-canvas p-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge
                  tone={
                    (
                      ATTENDANCE_STATUS_META[selectedHistoryEntry.status] ??
                      ATTENDANCE_STATUS_META.not_applicable
                    ).tone
                  }
                >
                  {
                    (
                      ATTENDANCE_STATUS_META[selectedHistoryEntry.status] ??
                      ATTENDANCE_STATUS_META.not_applicable
                    ).label
                  }
                </Badge>
                <DayMarkers entry={selectedHistoryEntry} />
              </div>
              <div className="grid grid-cols-3 gap-2 font-mono">
                <div>
                  <span className="block font-sans text-[11px] text-text-muted">
                    Check In
                  </span>
                  <span className="font-semibold text-text-primary">
                    {formatTime(
                      selectedHistoryEntry.day?.checkInAt ?? null,
                      companyTimezone
                    )}
                  </span>
                </div>
                <div>
                  <span className="block font-sans text-[11px] text-text-muted">
                    Check Out
                  </span>
                  <span className="font-semibold text-text-primary">
                    {formatTime(
                      selectedHistoryEntry.day?.checkOutAt ?? null,
                      companyTimezone
                    )}
                  </span>
                </div>
                <div>
                  <span className="block font-sans text-[11px] text-text-muted">
                    Worked
                  </span>
                  <span className="font-semibold text-text-primary">
                    {formatWorkedDuration(
                      selectedHistoryEntry.day?.workedMinutes ?? 0
                    )}
                  </span>
                </div>
              </div>
              {selectedHistoryEntry.day &&
              selectedHistoryEntry.day.flags.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {selectedHistoryEntry.day.flags.map((flag) => (
                    <Badge key={flag} tone="amber">
                      {humanizeFlag(flag)}
                    </Badge>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          {activeDrawerRoute ? (
            <RouteTimelinePanel
              summary={activeDrawerRoute.summary}
              companyTimezone={companyTimezone}
              canViewCustomers={canViewCustomers}
              emptyTitle="No checkpoints recorded for this day"
              emptyDescription="No GPS punches or field stops were logged on this date."
            />
          ) : isRoutePending ? (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-text-muted">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading route summary...
            </div>
          ) : (
            <EmptyState
              icon={RouteIcon}
              title="Route summary unavailable"
              description="Unable to load route details for the selected date. Try selecting the row again."
            />
          )}
        </div>
      </Dialog>

      {/* ===================== CANCEL LEAVE CONFIRMATION ===================== */}
      <ConfirmDialog
        open={cancelTargetId !== null}
        onClose={() => {
          if (!cancellingLeave) setCancelTargetId(null);
        }}
        onConfirm={() => void handleConfirmCancelLeave()}
        title="Cancel leave request?"
        description="This pending leave request will be marked cancelled and removed from the manager's approval queue."
        confirmLabel="Cancel Leave Request"
        loading={cancellingLeave}
      />
    </div>
  );
}

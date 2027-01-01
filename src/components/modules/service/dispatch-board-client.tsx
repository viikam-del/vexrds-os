"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus, MapPin, Navigation, Users, Wrench } from "lucide-react";
import type { EmployeeUnavailabilityRow } from "@/core/db/types";
import type { EmployeeDirectoryItem } from "@/modules/admin/service";
import type { DispatchAttendanceSnapshot } from "@/modules/attendance/service";
import { computeStraightLineKm } from "@/modules/service/dispatch";
import type {
  ServiceTicketView,
  ServiceVisitView,
} from "@/modules/service/service";
import { assessMachineWarranty } from "@/modules/service/warranty";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/shared/status-badge";
import { DispatchVisitDialog } from "./tickets-client";
import { formatDateTime, formatTime } from "@/lib/utils";

interface Props {
  tickets: ServiceTicketView[];
  visits: ServiceVisitView[];
  employees: EmployeeDirectoryItem[];
  unavailabilities: Array<
    EmployeeUnavailabilityRow & {
      employee: { id: string; full_name: string } | null;
    }
  >;
  attendanceByEmployee?: Record<string, DispatchAttendanceSnapshot>;
  companyTimezone?: string;
  todayIso: string;
  canOverrideConflict: boolean;
}

const ATTENDANCE_BADGE_META: Record<
  DispatchAttendanceSnapshot["state"],
  { label: string; tone: BadgeTone }
> = {
  checked_in: { label: "Checked In", tone: "emerald" },
  checked_out: { label: "Checked Out", tone: "slate" },
  on_leave: { label: "On Leave", tone: "amber" },
  half_day: { label: "Half Day", tone: "amber" },
  not_punched: { label: "Not Punched", tone: "slate" },
};

function hasPinnedCoords(
  loc: ServiceTicketView["location"]
): loc is NonNullable<ServiceTicketView["location"]> & { lat: number; lng: number } {
  return (
    loc !== null &&
    typeof loc.lat === "number" &&
    Number.isFinite(loc.lat) &&
    typeof loc.lng === "number" &&
    Number.isFinite(loc.lng)
  );
}

export function DispatchBoardClient({
  tickets,
  visits,
  employees,
  unavailabilities,
  attendanceByEmployee = {},
  companyTimezone = "Asia/Kolkata",
  todayIso,
  canOverrideConflict,
}: Props) {
  const router = useRouter();
  const [selectedProximityTicketId, setSelectedProximityTicketId] =
    React.useState<string | null>(null);
  const [dispatchTarget, setDispatchTarget] =
    React.useState<ServiceTicketView | null>(null);
  const [rescheduleTarget, setRescheduleTarget] = React.useState<{
    ticket: ServiceTicketView;
    visit: {
      id: string;
      visitNumber: number;
      leadEngineerId: string;
      scheduledStartAt: string;
      scheduledEndAt: string;
    };
  } | null>(null);

  const activeAssigneeIds = new Set<string>();
  for (const v of visits) {
    if (v.visit_status !== "completed" && v.visit_status !== "cancelled") {
      activeAssigneeIds.add(v.lead_engineer_id);
      for (const eng of v.engineers) {
        if (eng.employee?.id) activeAssigneeIds.add(eng.employee.id);
      }
    }
  }

  const engineers = employees.filter(
    (e) =>
      e.is_field_eligible ||
      activeAssigneeIds.has(e.id) ||
      e.roles.some((r) => ["field_engineer", "head_engineer"].includes(r.code))
  );

  const queueTickets = tickets.filter(
    (t) =>
      !["resolved", "closed"].includes(t.status_code) &&
      ["new", "pending_assignment", "waiting_parts", "escalated", "assigned"].includes(
        t.status_code
      )
  );

  const activeProximityTicket =
    queueTickets.find(
      (t) => t.id === selectedProximityTicketId && hasPinnedCoords(t.location)
    ) ??
    queueTickets.find((t) => hasPinnedCoords(t.location)) ??
    null;

  return (
    <div className="grid gap-6 lg:grid-cols-5">
      {/* Left 2 cols: Pending / Revisit Queue */}
      <div className="lg:col-span-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Wrench className="h-4 w-4 text-text-muted" />
              Dispatch & Revisit Queue ({queueTickets.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {queueTickets.length === 0 ? (
              <p className="py-8 text-center text-xs text-text-muted">
                All active tickets have scheduled visits.
              </p>
            ) : (
              queueTickets.map((t) => {
                const pinned = hasPinnedCoords(t.location);
                const isSelectedForProximity =
                  activeProximityTicket?.id === t.id;
                return (
                <div
                  key={t.id}
                  className={`rounded-lg border p-3 text-xs ${
                    isSelectedForProximity
                      ? "border-brand-accent bg-blue-50/40 dark:bg-blue-950/20"
                      : "border-border-default bg-canvas"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono font-semibold text-text-primary">
                        {t.ticket_number}
                      </span>
                      <p className="mt-0.5 font-medium text-text-primary">
                        {t.customer?.business_name}
                      </p>
                      {t.location ? (
                        <p className="mt-0.5 flex items-center gap-1 text-[11px] text-text-muted">
                          <MapPin className="h-3 w-3 shrink-0" />
                          <span>
                            {t.location.location_name}, {t.location.city}
                          </span>
                          {pinned ? (
                            <span className="text-emerald-700 dark:text-emerald-400">
                              · GPS pinned
                            </span>
                          ) : null}
                        </p>
                      ) : null}
                    </div>
                    <StatusBadge status={t.status_code} />
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-text-secondary">
                    {t.problem_description}
                  </p>
                  {t.machine ? (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <Badge tone="slate">
                        {t.machine.model_name}
                        {t.machine.serial_number ? ` · ${t.machine.serial_number}` : ""}
                      </Badge>
                      {(() => {
                        const w = assessMachineWarranty(
                          t.machine?.warranty_end_date,
                          todayIso
                        );
                        return w.state !== "none" ? (
                          <Badge tone={w.tone}>{w.label}</Badge>
                        ) : null;
                      })()}
                    </div>
                  ) : null}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <Badge
                      tone={
                        t.priority === "urgent"
                          ? "rose"
                          : t.priority === "high"
                            ? "amber"
                            : "slate"
                      }
                      className="capitalize"
                    >
                      {t.priority} · {t.service_category_code}
                    </Badge>
                    <div className="flex items-center gap-1.5">
                      {pinned ? (
                        <Button
                          size="sm"
                          variant={isSelectedForProximity ? "secondary" : "ghost"}
                          onClick={() => setSelectedProximityTicketId(t.id)}
                        >
                          <Navigation className="h-3.5 w-3.5" />
                          {isSelectedForProximity ? "Comparing" : "Distance"}
                        </Button>
                      ) : null}
                      <Button
                        size="sm"
                        onClick={() => setDispatchTarget(t)}
                      >
                        <CalendarPlus className="h-3.5 w-3.5" />
                        Allocate
                      </Button>
                    </div>
                  </div>
                </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>

      {/* Right 3 cols: Engineer Availability & Roster */}
      <div className="lg:col-span-3 space-y-4">
        <Card>
          <CardHeader className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2">
              <Users className="h-4 w-4 text-text-muted" />
              Engineer Roster & Active Visits ({engineers.length})
            </CardTitle>
            {activeProximityTicket ? (
              <span className="flex items-center gap-1 text-[11px] font-medium text-brand-accent">
                <Navigation className="h-3 w-3" />
                Distances to {activeProximityTicket.ticket_number} (
                {activeProximityTicket.customer?.business_name})
              </span>
            ) : null}
          </CardHeader>
          <CardContent className="space-y-3">
            {engineers.length === 0 ? (
              <p className="py-8 text-center text-xs text-text-muted">
                No field-eligible engineers found. Mark engineers as field-eligible in Employees or seed demo data.
              </p>
            ) : (
              engineers.map((eng) => {
                const engVisits = visits.filter(
                (v) =>
                  v.visit_status !== "completed" &&
                  v.visit_status !== "cancelled" &&
                  (v.lead_engineer_id === eng.id ||
                    v.engineers.some((e) => e.employee?.id === eng.id))
              );
              const engLeaves = unavailabilities.filter(
                (u) => u.employee_id === eng.id
              );
              const snapshot = attendanceByEmployee[eng.id] ?? null;
              const attendanceMeta = snapshot
                ? ATTENDANCE_BADGE_META[snapshot.state]
                : ATTENDANCE_BADGE_META.not_punched;
              const latestCp = snapshot?.latestCheckpoint ?? null;
              const distanceKm =
                activeProximityTicket &&
                hasPinnedCoords(activeProximityTicket.location) &&
                latestCp
                  ? computeStraightLineKm(
                      { lat: latestCp.lat, lng: latestCp.lng },
                      {
                        lat: activeProximityTicket.location.lat,
                        lng: activeProximityTicket.location.lng,
                      }
                    )
                  : null;

              return (
                <div
                  key={eng.id}
                  className="rounded-lg border border-border-default p-3.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-text-primary">
                        {eng.full_name}
                      </p>
                      <p className="text-text-muted">{eng.designation}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={attendanceMeta.tone}>
                        {attendanceMeta.label}
                      </Badge>
                      {snapshot?.isFieldDuty && snapshot.state === "checked_in" ? (
                        <Badge tone="sky">Field Duty</Badge>
                      ) : null}
                      {distanceKm !== null ? (
                        <Badge
                          tone={
                            distanceKm <= 5
                              ? "emerald"
                              : distanceKm <= 15
                                ? "sky"
                                : "slate"
                          }
                        >
                          ~{distanceKm} km away
                        </Badge>
                      ) : null}
                      <Badge tone="blue">{engVisits.length} active visit(s)</Badge>
                    </div>
                  </div>

                  {latestCp ? (
                    <p className="mt-1.5 flex items-center gap-1 text-[11px] text-text-secondary">
                      <MapPin className="h-3 w-3 shrink-0 text-text-muted" />
                      <span>
                        Last ping: {latestCp.locationLabel ?? "Field GPS"} ·{" "}
                        {formatTime(latestCp.capturedAt, companyTimezone)}
                      </span>
                    </p>
                  ) : null}

                  {eng.capabilities.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {eng.capabilities.map((c) => (
                        <Badge key={c.id} tone="slate">
                          {c.name}
                        </Badge>
                      ))}
                    </div>
                  ) : null}

                  {engLeaves.length > 0 ? (
                    <div className="mt-2 rounded bg-amber-50 px-2.5 py-1.5 text-amber-900 dark:bg-amber-950/50 dark:text-amber-300">
                      Unavailable:{" "}
                      {engLeaves
                        .map(
                          (l) =>
                            `${l.type} (${formatDateTime(l.start_at)} – ${formatDateTime(
                              l.end_at
                            )})`
                        )
                        .join("; ")}
                    </div>
                  ) : null}

                  {engVisits.length > 0 ? (
                    <div className="mt-2.5 space-y-1.5 border-t border-border-default pt-2">
                      {engVisits.map((v) => {
                        const matchedTicket = tickets.find(
                          (t) => t.id === v.ticket_id
                        );
                        return (
                          <div
                            key={v.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded bg-canvas px-2.5 py-1.5"
                          >
                            <span>
                              <span className="font-mono font-semibold">
                                {v.ticket?.ticket_number}
                              </span>{" "}
                              · {v.ticket?.customer?.business_name} ·{" "}
                              {formatDateTime(v.scheduled_start_at)}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <StatusBadge status={v.visit_status} />
                              {matchedTicket ? (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 px-2 text-[11px]"
                                  onClick={() =>
                                    setRescheduleTarget({
                                      ticket: matchedTicket,
                                      visit: {
                                        id: v.id,
                                        visitNumber: v.visit_number,
                                        leadEngineerId: v.lead_engineer_id,
                                        scheduledStartAt: v.scheduled_start_at,
                                        scheduledEndAt: v.scheduled_end_at,
                                      },
                                    })
                                  }
                                >
                                  Reassign / Move
                                </Button>
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              );
            })
            )}
          </CardContent>
        </Card>
      </div>

      {dispatchTarget ? (
        <DispatchVisitDialog
          ticket={dispatchTarget}
          employees={employees}
          canOverrideConflict={canOverrideConflict}
          onClose={() => setDispatchTarget(null)}
          onDispatched={() => {
            setDispatchTarget(null);
            React.startTransition(() => router.refresh());
          }}
        />
      ) : null}

      {rescheduleTarget ? (
        <DispatchVisitDialog
          ticket={rescheduleTarget.ticket}
          existingVisit={rescheduleTarget.visit}
          employees={employees}
          canOverrideConflict={canOverrideConflict}
          onClose={() => setRescheduleTarget(null)}
          onDispatched={() => {
            setRescheduleTarget(null);
            React.startTransition(() => router.refresh());
          }}
        />
      ) : null}
    </div>
  );
}

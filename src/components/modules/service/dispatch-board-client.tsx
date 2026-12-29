"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus, Users, Wrench } from "lucide-react";
import type { EmployeeUnavailabilityRow } from "@/core/db/types";
import type { EmployeeDirectoryItem } from "@/modules/admin/service";
import type {
  ServiceTicketView,
  ServiceVisitView,
} from "@/modules/service/service";
import { assessMachineWarranty } from "@/modules/service/warranty";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/shared/status-badge";
import { DispatchVisitDialog } from "./tickets-client";
import { formatDateTime } from "@/lib/utils";

interface Props {
  tickets: ServiceTicketView[];
  visits: ServiceVisitView[];
  employees: EmployeeDirectoryItem[];
  unavailabilities: Array<
    EmployeeUnavailabilityRow & {
      employee: { id: string; full_name: string } | null;
    }
  >;
  todayIso: string;
  canOverrideConflict: boolean;
}

export function DispatchBoardClient({
  tickets,
  visits,
  employees,
  unavailabilities,
  todayIso,
  canOverrideConflict,
}: Props) {
  const router = useRouter();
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
              queueTickets.map((t) => (
                <div
                  key={t.id}
                  className="rounded-lg border border-border-default bg-canvas p-3 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono font-semibold text-text-primary">
                        {t.ticket_number}
                      </span>
                      <p className="mt-0.5 font-medium text-text-primary">
                        {t.customer?.business_name}
                      </p>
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
                  <div className="mt-3 flex items-center justify-between gap-2">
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
                    <Button
                      size="sm"
                      onClick={() => setDispatchTarget(t)}
                    >
                      <CalendarPlus className="h-3.5 w-3.5" />
                      Allocate
                    </Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Right 3 cols: Engineer Availability & Roster */}
      <div className="lg:col-span-3 space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-4 w-4 text-text-muted" />
              Engineer Roster & Active Visits ({engineers.length})
            </CardTitle>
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
                    <Badge tone="blue">{engVisits.length} active visit(s)</Badge>
                  </div>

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

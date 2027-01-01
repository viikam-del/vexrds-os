"use client";

import Link from "next/link";
import { Clock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatTime } from "@/lib/utils";

export interface AttendanceStatusBannerData {
  status: "checked_in" | "checked_out" | "not_checked_in";
  checkInAt: string | null;
  checkOutAt: string | null;
  canPunch: boolean;
}

export function AttendanceStatusBanner({
  attendanceStatus,
  companyTimezone,
}: {
  attendanceStatus: AttendanceStatusBannerData;
  companyTimezone: string;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-default bg-surface px-4 py-2.5 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <Clock className="h-4 w-4 text-text-muted" />
        <span className="font-medium text-text-secondary">
          Today&apos;s Attendance:
        </span>
        {attendanceStatus.status === "checked_in" ? (
          <Badge tone="emerald">Checked In</Badge>
        ) : attendanceStatus.status === "checked_out" ? (
          <Badge tone="slate">Checked Out</Badge>
        ) : (
          <Badge tone="amber">Not Checked In</Badge>
        )}
        {attendanceStatus.status === "checked_in" &&
        attendanceStatus.checkInAt ? (
          <span className="font-mono text-[11px] text-text-muted">
            since {formatTime(attendanceStatus.checkInAt, companyTimezone)}
          </span>
        ) : null}
        {attendanceStatus.status === "checked_out" &&
        attendanceStatus.checkOutAt ? (
          <span className="font-mono text-[11px] text-text-muted">
            at {formatTime(attendanceStatus.checkOutAt, companyTimezone)}
          </span>
        ) : null}
      </div>
      <Link
        href="/attendance"
        className="inline-flex h-8 items-center rounded-md border border-border-default bg-canvas px-3 text-xs font-medium text-brand-accent hover:bg-subtle"
      >
        Attendance →
      </Link>
    </div>
  );
}

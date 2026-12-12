import { Activity } from "lucide-react";
import type { ActivityTimelineItem } from "@/core/activity/activity-service";
import { EmptyState } from "@/components/shared/empty-state";
import { formatDateTime } from "@/lib/utils";

export function EntityTimeline({ items }: { items: ActivityTimelineItem[] }) {
  if (items.length === 0) {
    return (
      <EmptyState
        icon={Activity}
        title="No activity recorded yet"
        description="Actions across sales, service, tasks, and documents will appear here chronologically."
      />
    );
  }

  return (
    <div className="relative space-y-4 pl-5 before:absolute before:bottom-2 before:left-[7px] before:top-2 before:w-px before:bg-border-default">
      {items.map((item) => (
        <div key={item.id} className="relative">
          <span className="absolute -left-5 top-1.5 h-3.5 w-3.5 rounded-full border-2 border-surface bg-brand-accent" />
          <div className="rounded-lg border border-border-default bg-surface px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium text-text-primary">
                {item.summary}
              </p>
              <span className="text-xs text-text-muted">
                {formatDateTime(item.occurred_at)}
              </span>
            </div>
            <p className="mt-1 text-xs text-text-secondary">
              {item.actor ? `${item.actor.full_name} · ${item.actor.designation}` : "System"}
              {" · "}
              <span className="font-mono text-[11px] text-text-muted">
                {item.action}
              </span>
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}

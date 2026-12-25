import type { FollowUpView } from "@/modules/crm/service";
import type { TaskView } from "@/modules/tasks/service";

export type CalendarOverlayKind = "task" | "follow_up";

export interface CalendarOverlayItem {
  kind: CalendarOverlayKind;
  id: string;
  title: string;
  dueAt: string;
  status: string;
  isCompleted: boolean;
  isCancelled: boolean;
  priority: string;
  ownerId: string;
  ownerName: string;
  supporterIds: string[];
  customerId: string | null;
  customerName: string | null;
  description: string | null;
  contextLabel: string | null;
  href: string;
}

/** Normalize tasks (with due dates) and CRM follow-ups into lightweight calendar overlay items. */
export function buildCalendarOverlayItems(
  tasks: TaskView[],
  followUps: FollowUpView[]
): CalendarOverlayItem[] {
  const taskItems: CalendarOverlayItem[] = tasks
    .filter((t): t is TaskView & { due_at: string } => Boolean(t.due_at))
    .map((t) => {
      const supporterIds = t.supporters
        .map((s) => s.employee?.id)
        .filter((id): id is string => Boolean(id));

      return {
        kind: "task",
        id: t.id,
        title: t.title,
        dueAt: t.due_at,
        status: t.status,
        isCompleted: t.status === "done",
        isCancelled: t.status === "cancelled",
        priority: t.priority,
        ownerId: t.owner_id,
        ownerName: t.owner?.full_name ?? "Assigned",
        supporterIds,
        customerId: t.customer_id,
        customerName: t.customer?.business_name ?? null,
        description: t.description ?? null,
        contextLabel:
          t.entity_type && t.entity_type !== "internal"
            ? t.entity_type.replaceAll("_", " ")
            : "Internal task",
        href: `/tasks?task=${t.id}`,
      };
    });

  const followUpItems: CalendarOverlayItem[] = followUps.map((f) => {
    const supporterIds = f.supporters
      .map((s) => s.employee?.id)
      .filter((id): id is string => Boolean(id));

    const contextLabel = f.opportunity
      ? `Deal: ${f.opportunity.title}`
      : f.lead
        ? `Lead: ${f.lead.lead_name}`
        : "CRM Follow-up";

    const href = f.opportunity
      ? `/crm/pipeline?opp=${f.opportunity.id}`
      : f.lead
        ? `/crm/leads?lead=${f.lead.id}`
        : "/crm/follow-ups";

    return {
      kind: "follow_up",
      id: f.id,
      title: f.title,
      dueAt: f.due_at,
      status: f.status,
      isCompleted: f.status === "completed",
      isCancelled: f.status === "cancelled",
      priority: f.priority,
      ownerId: f.assigned_to,
      ownerName: f.assignee?.full_name ?? "Sales",
      supporterIds,
      customerId: f.customer_id,
      customerName: f.customer?.business_name ?? null,
      description: f.description ?? null,
      contextLabel,
      href,
    };
  });

  return [...taskItems, ...followUpItems].sort(
    (a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime()
  );
}

/** Match an overlay item against calendar status and category filters. */
export function matchesOverlayFilters(
  item: CalendarOverlayItem,
  options: {
    categoryFilter: string;
    statusFilter: string;
    customerFilter: string;
    scopeMode: "personal" | "employee" | "company";
    currentEmployeeId: string;
    selectedEmployeeId: string;
    showTasks: boolean;
    showFollowUps: boolean;
  }
): boolean {
  if (item.kind === "task" && !options.showTasks) return false;
  if (item.kind === "follow_up" && !options.showFollowUps) return false;

  if (options.categoryFilter !== "all") {
    if (
      options.categoryFilter === "employee_task" &&
      item.kind !== "task"
    ) {
      return false;
    }
    if (options.categoryFilter !== "employee_task") {
      return false;
    }
  }

  if (options.statusFilter !== "all") {
    if (options.statusFilter === "scheduled") {
      if (item.isCompleted || item.isCancelled) return false;
    } else if (options.statusFilter === "completed") {
      if (!item.isCompleted) return false;
    } else if (options.statusFilter === "cancelled") {
      if (!item.isCancelled) return false;
    } else if (options.statusFilter === "rescheduled") {
      return false;
    }
  }

  if (
    options.customerFilter !== "all" &&
    item.customerId !== options.customerFilter
  ) {
    return false;
  }

  if (options.scopeMode === "personal") {
    const involved =
      item.ownerId === options.currentEmployeeId ||
      item.supporterIds.includes(options.currentEmployeeId);
    if (!involved) return false;
  } else if (options.scopeMode === "employee") {
    const involved =
      item.ownerId === options.selectedEmployeeId ||
      item.supporterIds.includes(options.selectedEmployeeId);
    if (!involved) return false;
  }

  return true;
}

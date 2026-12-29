import { Badge, type BadgeTone } from "@/components/ui/badge";

const STATUS_TONE_MAP: Record<string, BadgeTone> = {
  // General & Account
  active: "emerald",
  invited: "amber",
  prospect: "sky",
  inactive: "slate",
  archived: "slate",

  // Approvals & Quotes
  pending: "amber",
  approved: "emerald",
  accepted: "emerald",
  rejected: "rose",
  draft: "slate",
  sent: "blue",
  expired: "rose",

  // CRM Pipeline & Leads
  new_lead: "sky",
  contacted: "blue",
  interested: "indigo",
  meeting_scheduled: "indigo",
  product_demo: "amber",
  product_demonstration: "blue",
  demonstration: "blue",
  negotiation: "amber",
  won: "emerald",
  lost: "rose",

  // Service Tickets & Visits
  new: "sky",
  pending_assignment: "amber",
  assigned: "blue",
  scheduled: "indigo",
  en_route: "sky",
  arrived: "indigo",
  in_progress: "blue",
  waiting_for_customer: "amber",
  waiting_for_parts: "orange",
  waiting_parts: "orange",
  escalated: "rose",
  resolved: "emerald",
  completed: "emerald",
  closed: "slate",
  cancelled: "slate",

  // Tasks & Calendar
  todo: "slate",
  done: "emerald",
  confirmed: "emerald",
  declined: "rose",
  suggested_reschedule: "amber",

  // Equipment & AMC
  operational: "emerald",
  expiring_soon: "amber",
  pending_install: "sky",
  under_repair: "amber",
  decommissioned: "slate",
};

export function StatusBadge({
  status,
  label,
}: {
  status: string;
  label?: string;
}) {
  const tone = STATUS_TONE_MAP[status] ?? "slate";
  const display =
    label ??
    status
      .replace(/_/g, " ")
      .replace(/\b\w/g, (ch) => ch.toUpperCase());

  return (
    <Badge tone={tone}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {display}
    </Badge>
  );
}

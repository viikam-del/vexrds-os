import { Badge, type BadgeTone } from "@/components/ui/badge";

const STATUS_TONE_MAP: Record<string, BadgeTone> = {
  active: "emerald",
  invited: "amber",
  prospect: "sky",
  inactive: "slate",
  archived: "slate",
  pending: "amber",
  approved: "emerald",
  rejected: "rose",
  won: "emerald",
  lost: "rose",
  escalated: "rose",
  resolved: "emerald",
  expiring_soon: "amber",
  expired: "rose",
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

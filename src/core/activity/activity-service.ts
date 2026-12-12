import { createServerSupabaseClient } from "@/core/db/server";
import type { AuthContext } from "@/core/auth/context";

export interface ActivityLogInput {
  action: string;
  summary: string;
  entityType: string;
  entityId: string;
  customerId?: string | null;
  metadata?: Record<string, unknown>;
}

export async function logActivity(
  ctx: AuthContext,
  input: ActivityLogInput
): Promise<void> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.from("activity_logs").insert({
    company_id: ctx.company.id,
    actor_employee_id: ctx.employee.id,
    action: input.action,
    summary: input.summary,
    entity_type: input.entityType,
    entity_id: input.entityId,
    customer_id: input.customerId ?? null,
    metadata: input.metadata ?? {},
  });

  if (error) {
    console.error("[activity_logs] failed to log activity:", error.message);
  }
}

export interface ActivityTimelineItem {
  id: string;
  action: string;
  summary: string;
  entity_type: string;
  entity_id: string;
  customer_id: string | null;
  metadata: Record<string, unknown>;
  occurred_at: string;
  actor: { id: string; full_name: string; designation: string } | null;
}

export async function listCustomerActivity(
  companyId: string,
  customerId: string,
  limit = 40
): Promise<ActivityTimelineItem[]> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("activity_logs")
    .select(
      `
      id, action, summary, entity_type, entity_id, customer_id, metadata, occurred_at,
      actor:employees!activity_logs_actor_employee_id_fkey (id, full_name, designation)
    `
    )
    .eq("company_id", companyId)
    .eq("customer_id", customerId)
    .order("occurred_at", { ascending: false })
    .limit(limit);

  if (error) {
    throw new Error(`Failed to fetch activity timeline: ${error.message}`);
  }

  return (data ?? []) as unknown as ActivityTimelineItem[];
}

export async function listRecentCompanyActivity(
  companyId: string,
  limit = 12
): Promise<ActivityTimelineItem[]> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("activity_logs")
    .select(
      `
      id, action, summary, entity_type, entity_id, customer_id, metadata, occurred_at,
      actor:employees!activity_logs_actor_employee_id_fkey (id, full_name, designation)
    `
    )
    .eq("company_id", companyId)
    .order("occurred_at", { ascending: false })
    .limit(limit);

  if (error) {
    throw new Error(`Failed to fetch recent activity: ${error.message}`);
  }

  return (data ?? []) as unknown as ActivityTimelineItem[];
}

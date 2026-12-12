import { createServerSupabaseClient } from "@/core/db/server";
import type { AuthContext } from "@/core/auth/context";

export interface AuditLogInput {
  action: string;
  entityType: string;
  entityId?: string | null;
  previousValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
  metadata?: Record<string, unknown>;
}

export async function writeAuditLog(
  ctx: AuthContext,
  input: AuditLogInput
): Promise<void> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.from("audit_logs").insert({
    company_id: ctx.company.id,
    actor_user_id: ctx.authUserId,
    actor_employee_id: ctx.employee.id,
    action: input.action,
    entity_type: input.entityType,
    entity_id: input.entityId ?? null,
    previous_values: input.previousValues ?? null,
    new_values: input.newValues ?? null,
    metadata: input.metadata ?? {},
  });

  if (error) {
    // Log without breaking caller only if non-critical, or surface cleanly
    console.error("[audit_logs] failed to write audit log:", error.message);
  }
}

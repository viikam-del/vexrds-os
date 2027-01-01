import { createServerSupabaseClient } from "@/core/db/server";
import type { NotificationRow } from "@/core/db/types";
import { dispatchWebPushForNotifications } from "./push-service";

export interface CreateNotificationInput {
  companyId: string;
  recipientEmployeeId: string;
  type: string;
  title: string;
  body: string;
  entityType?: string | null;
  entityId?: string | null;
  actionUrl?: string | null;
}

export async function createNotification(
  input: CreateNotificationInput
): Promise<void> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.from("notifications").insert({
    company_id: input.companyId,
    recipient_employee_id: input.recipientEmployeeId,
    type: input.type,
    title: input.title,
    body: input.body,
    entity_type: input.entityType ?? null,
    entity_id: input.entityId ?? null,
    action_url: input.actionUrl ?? null,
  });

  if (error) {
    console.error("[notifications] insert failed:", error.message);
    return;
  }

  await dispatchWebPushForNotifications([
    {
      companyId: input.companyId,
      recipientEmployeeId: input.recipientEmployeeId,
      type: input.type,
      title: input.title,
      body: input.body,
      entityId: input.entityId ?? null,
      actionUrl: input.actionUrl ?? null,
    },
  ]).catch(() => {
    // Web push delivery must never fail notification creation
  });
}

export async function getUnreadNotificationCount(
  employeeId: string
): Promise<number> {
  const supabase = await createServerSupabaseClient();
  const { count } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("recipient_employee_id", employeeId)
    .eq("is_read", false);
  return count ?? 0;
}

export async function listMyNotifications(
  employeeId: string,
  options?: { unreadOnly?: boolean; limit?: number }
): Promise<{ items: NotificationRow[]; unreadCount: number }> {
  const supabase = await createServerSupabaseClient();

  let query = supabase
    .from("notifications")
    .select("*")
    .eq("recipient_employee_id", employeeId)
    .order("created_at", { ascending: false })
    .limit(options?.limit ?? 30);

  if (options?.unreadOnly) {
    query = query.eq("is_read", false);
  }

  const [itemsRes, countRes] = await Promise.all([
    query,
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("recipient_employee_id", employeeId)
      .eq("is_read", false),
  ]);

  if (itemsRes.error) {
    throw new Error(`Failed to fetch notifications: ${itemsRes.error.message}`);
  }

  return {
    items: (itemsRes.data ?? []) as NotificationRow[],
    unreadCount: countRes.count ?? 0,
  };
}

export async function markNotificationRead(
  employeeId: string,
  notificationId: string,
  isRead = true
): Promise<void> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("notifications")
    .update({
      is_read: isRead,
      read_at: isRead ? new Date().toISOString() : null,
    })
    .eq("id", notificationId)
    .eq("recipient_employee_id", employeeId);

  if (error) {
    throw new Error(`Failed to update notification: ${error.message}`);
  }
}

export async function markAllNotificationsRead(employeeId: string): Promise<void> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("notifications")
    .update({
      is_read: true,
      read_at: new Date().toISOString(),
    })
    .eq("recipient_employee_id", employeeId)
    .eq("is_read", false);

  if (error) {
    throw new Error(`Failed to mark notifications read: ${error.message}`);
  }
}

import * as webpush from "web-push";
import type { AuthContext } from "@/core/auth/context";
import { createAdminSupabaseClient, createServerSupabaseClient } from "@/core/db/server";
import type { PushSubscriptionRow } from "@/core/db/types";

export interface WebPushNotificationInput {
  companyId: string;
  recipientEmployeeId: string;
  type: string;
  title: string;
  body: string;
  entityId?: string | null;
  actionUrl?: string | null;
}

export interface SavePushSubscriptionInput {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  userAgent?: string | null;
}

export interface PushDispatchResult {
  attempted: number;
  sent: number;
  removed: number;
}

function getVapidConfig(): {
  configured: boolean;
  publicKey: string | null;
  privateKey: string | null;
  subject: string;
} {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || null;
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() || null;
  const subject =
    process.env.VAPID_SUBJECT?.trim() || "mailto:ops@vexrds.com";
  return {
    configured: Boolean(publicKey && privateKey),
    publicKey,
    privateKey,
    subject,
  };
}

export function isWebPushConfigured(): {
  configured: boolean;
  publicKey: string | null;
} {
  const { configured, publicKey } = getVapidConfig();
  return { configured, publicKey: configured ? publicKey : null };
}

/**
 * Ensures push notification click targets stay same-origin relative paths.
 */
export function normalizePushActionUrl(url?: string | null): string {
  const trimmed = url?.trim();
  if (!trimmed) return "/";
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return "/";
  }
  return trimmed;
}

export async function getEmployeePushStatus(
  ctx: AuthContext,
  currentEndpoint?: string | null
): Promise<{
  configured: boolean;
  publicKey: string | null;
  deviceCount: number;
  endpointRegistered: boolean;
}> {
  const { configured, publicKey } = isWebPushConfigured();
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("push_subscriptions")
    .select("id, endpoint")
    .eq("company_id", ctx.company.id)
    .eq("employee_id", ctx.employee.id);

  if (error) {
    return {
      configured,
      publicKey,
      deviceCount: 0,
      endpointRegistered: false,
    };
  }

  const rows = (data ?? []) as Array<{ id: string; endpoint: string }>;
  const endpointRegistered = Boolean(
    currentEndpoint && rows.some((row) => row.endpoint === currentEndpoint)
  );

  return {
    configured,
    publicKey,
    deviceCount: rows.length,
    endpointRegistered,
  };
}

export async function upsertPushSubscription(
  ctx: AuthContext,
  input: SavePushSubscriptionInput
): Promise<PushSubscriptionRow> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("push_subscriptions")
    .upsert(
      {
        company_id: ctx.company.id,
        employee_id: ctx.employee.id,
        endpoint: input.endpoint,
        p256dh: input.keys.p256dh,
        auth: input.keys.auth,
        user_agent: input.userAgent?.slice(0, 300) ?? null,
        last_used_at: new Date().toISOString(),
      },
      { onConflict: "employee_id,endpoint" }
    )
    .select("*")
    .single<PushSubscriptionRow>();

  if (error || !data) {
    throw new Error(
      `Failed to save push subscription: ${error?.message ?? "Unknown error"}`
    );
  }
  return data;
}

export async function deletePushSubscription(
  ctx: AuthContext,
  endpoint: string
): Promise<void> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("push_subscriptions")
    .delete()
    .eq("company_id", ctx.company.id)
    .eq("employee_id", ctx.employee.id)
    .eq("endpoint", endpoint);

  if (error) {
    throw new Error(`Failed to remove push subscription: ${error.message}`);
  }
}

/**
 * Fans out Web Push notifications for newly created alert/notification records.
 * Never throws so callers never fail primary DB writes due to browser push errors.
 */
export async function dispatchWebPushForNotifications(
  items: WebPushNotificationInput[]
): Promise<PushDispatchResult> {
  if (items.length === 0) {
    return { attempted: 0, sent: 0, removed: 0 };
  }

  const vapid = getVapidConfig();
  if (!vapid.configured || !vapid.publicKey || !vapid.privateKey) {
    return { attempted: 0, sent: 0, removed: 0 };
  }

  let admin;
  try {
    admin = createAdminSupabaseClient();
  } catch {
    return { attempted: 0, sent: 0, removed: 0 };
  }

  try {
    const employeeIds = Array.from(
      new Set(items.map((item) => item.recipientEmployeeId))
    );
    const { data, error } = await admin
      .from("push_subscriptions")
      .select("id, company_id, employee_id, endpoint, p256dh, auth")
      .in("employee_id", employeeIds);

    if (error || !data || data.length === 0) {
      return { attempted: 0, sent: 0, removed: 0 };
    }

    webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);

    const subsByRecipient = new Map<
      string,
      Array<{
        id: string;
        company_id: string;
        employee_id: string;
        endpoint: string;
        p256dh: string;
        auth: string;
      }>
    >();

    for (const sub of data as Array<{
      id: string;
      company_id: string;
      employee_id: string;
      endpoint: string;
      p256dh: string;
      auth: string;
    }>) {
      const key = `${sub.company_id}:${sub.employee_id}`;
      const list = subsByRecipient.get(key) ?? [];
      list.push(sub);
      subsByRecipient.set(key, list);
    }

    const sendJobs: Array<{
      subId: string;
      promise: Promise<{ subId: string; ok: boolean; expired: boolean }>;
    }> = [];

    for (const item of items) {
      const subs =
        subsByRecipient.get(`${item.companyId}:${item.recipientEmployeeId}`) ??
        [];
      if (subs.length === 0) continue;

      const payload = JSON.stringify({
        title: item.title,
        body: item.body,
        url: normalizePushActionUrl(item.actionUrl),
        tag: item.entityId ? `${item.type}:${item.entityId}` : item.type,
        type: item.type,
      });

      for (const sub of subs) {
        const promise = webpush
          .sendNotification(
            {
              endpoint: sub.endpoint,
              keys: {
                p256dh: sub.p256dh,
                auth: sub.auth,
              },
            },
            payload,
            { TTL: 86400, timeout: 4000 }
          )
          .then(() => ({ subId: sub.id, ok: true, expired: false }))
          .catch((err: unknown) => {
            const statusCode =
              typeof err === "object" && err !== null && "statusCode" in err
                ? Number((err as { statusCode?: unknown }).statusCode)
                : 0;
            return {
              subId: sub.id,
              ok: false,
              expired: statusCode === 404 || statusCode === 410,
            };
          });
        sendJobs.push({ subId: sub.id, promise });
      }
    }

    if (sendJobs.length === 0) {
      return { attempted: 0, sent: 0, removed: 0 };
    }

    const results = await Promise.all(sendJobs.map((j) => j.promise));
    const sentIds = Array.from(
      new Set(results.filter((r) => r.ok).map((r) => r.subId))
    );
    const expiredIds = Array.from(
      new Set(results.filter((r) => r.expired).map((r) => r.subId))
    );

    if (expiredIds.length > 0) {
      await admin.from("push_subscriptions").delete().in("id", expiredIds);
    }
    if (sentIds.length > 0) {
      await admin
        .from("push_subscriptions")
        .update({ last_used_at: new Date().toISOString() })
        .in("id", sentIds);
    }

    return {
      attempted: sendJobs.length,
      sent: results.filter((r) => r.ok).length,
      removed: expiredIds.length,
    };
  } catch (err) {
    console.error(
      "[web-push] dispatch failed:",
      err instanceof Error ? err.message : String(err)
    );
    return { attempted: 0, sent: 0, removed: 0 };
  }
}

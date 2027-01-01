"use client";

import * as React from "react";
import { Bell, BellRing, Check, CheckCheck, Loader2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { createBrowserSupabaseClient } from "@/core/db/client";
import type { NotificationRow } from "@/core/db/types";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { formatDateTime } from "@/lib/utils";

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

interface NotificationsDrawerProps {
  open: boolean;
  onClose: () => void;
  employeeId: string;
  initialItems: NotificationRow[];
  onUnreadCountChange: (count: number) => void;
}

interface PushUiState {
  supported: boolean;
  configured: boolean;
  publicKey: string | null;
  subscribed: boolean;
  permission: NotificationPermission | "unsupported";
  deviceCount: number;
  loaded: boolean;
}

export function NotificationsDrawer({
  open,
  onClose,
  employeeId,
  initialItems,
  onUnreadCountChange,
}: NotificationsDrawerProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [items, setItems] = React.useState<NotificationRow[]>(initialItems);
  const [filter, setFilter] = React.useState<"all" | "unread">("all");
  const [pushBusy, setPushBusy] = React.useState(false);
  const [pushState, setPushState] = React.useState<PushUiState>({
    supported: false,
    configured: false,
    publicKey: null,
    subscribed: false,
    permission: "unsupported",
    deviceCount: 0,
    loaded: false,
  });

  const refreshInbox = React.useCallback(async () => {
    try {
      const res = await fetch("/api/notifications");
      if (!res.ok) return;
      const data = await res.json();
      setItems(data.items ?? []);
      onUnreadCountChange(data.unreadCount ?? 0);
    } catch {
      // ignore transient poll failures
    }
  }, [onUnreadCountChange]);

  React.useEffect(() => {
    if (!open) return;
    let active = true;
    fetch("/api/notifications")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setItems(data.items ?? []);
        onUnreadCountChange(data.unreadCount ?? 0);
      })
      .catch(() => {
        // ignore transient poll failures
      });
    return () => {
      active = false;
    };
  }, [open, onUnreadCountChange]);

  const refreshPushState = React.useCallback(async () => {
    if (typeof window === "undefined") return;
    const supported =
      "Notification" in window &&
      "serviceWorker" in navigator &&
      "PushManager" in window;

    try {
      const reg = supported ? await navigator.serviceWorker.ready : null;
      const existingSub = reg
        ? await reg.pushManager.getSubscription()
        : null;
      const query = existingSub?.endpoint
        ? `?endpoint=${encodeURIComponent(existingSub.endpoint)}`
        : "";
      const res = await fetch(`/api/notifications/push${query}`);
      const data = res.ok ? await res.json() : null;
      setPushState({
        supported,
        configured: Boolean(data?.configured),
        publicKey: typeof data?.publicKey === "string" ? data.publicKey : null,
        subscribed: Boolean(existingSub && data?.endpointRegistered),
        permission: supported ? Notification.permission : "unsupported",
        deviceCount: Number(data?.deviceCount ?? 0),
        loaded: true,
      });
    } catch {
      setPushState({
        supported,
        configured: false,
        publicKey: null,
        subscribed: false,
        permission: supported ? Notification.permission : "unsupported",
        deviceCount: 0,
        loaded: true,
      });
    }
  }, []);

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const supported =
      typeof window !== "undefined" &&
      "Notification" in window &&
      "serviceWorker" in navigator &&
      "PushManager" in window;

    (supported
      ? navigator.serviceWorker.ready.then((reg) =>
          reg.pushManager.getSubscription()
        )
      : Promise.resolve(null)
    )
      .then(async (existingSub) => {
        const query = existingSub?.endpoint
          ? `?endpoint=${encodeURIComponent(existingSub.endpoint)}`
          : "";
        const res = await fetch(`/api/notifications/push${query}`);
        const data = res.ok ? await res.json() : null;
        if (cancelled) return;
        setPushState({
          supported,
          configured: Boolean(data?.configured),
          publicKey:
            typeof data?.publicKey === "string" ? data.publicKey : null,
          subscribed: Boolean(existingSub && data?.endpointRegistered),
          permission: supported ? Notification.permission : "unsupported",
          deviceCount: Number(data?.deviceCount ?? 0),
          loaded: true,
        });
      })
      .catch(() => {
        if (cancelled) return;
        setPushState((prev) => ({ ...prev, supported, loaded: true }));
      });

    return () => {
      cancelled = true;
    };
  }, [open]);

  async function enableDevicePush() {
    if (!pushState.publicKey) return;
    setPushBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        await refreshPushState();
        toast({
          tone: "info",
          title: "Notifications not enabled",
          description:
            permission === "denied"
              ? "Allow notifications for this site in your browser settings."
              : "Permission request was dismissed.",
        });
        return;
      }

      const registration = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(pushState.publicKey),
        });
      }

      const json = subscription.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        throw new Error("Browser returned an incomplete push subscription.");
      }

      const res = await fetch("/api/notifications/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: json.endpoint,
          keys: {
            p256dh: json.keys.p256dh,
            auth: json.keys.auth,
          },
          userAgent: navigator.userAgent,
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.error ?? "Failed to save push subscription.");
      }

      await refreshPushState();
      toast({
        tone: "success",
        title: "Device push alerts enabled",
        description: "You will now receive urgent updates even when closed.",
      });
    } catch (err) {
      toast({
        tone: "error",
        title: "Could not enable push alerts",
        description:
          err instanceof Error ? err.message : "Push registration failed.",
      });
    } finally {
      setPushBusy(false);
    }
  }

  async function disableDevicePush() {
    setPushBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      if (existing) {
        await fetch("/api/notifications/push", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: existing.endpoint }),
        });
        await existing.unsubscribe();
      }
      await refreshPushState();
      toast({
        tone: "info",
        title: "Device push alerts paused",
      });
    } catch {
      toast({
        tone: "error",
        title: "Could not disable push alerts",
      });
    } finally {
      setPushBusy(false);
    }
  }

  async function sendTestPush() {
    setPushBusy(true);
    try {
      const res = await fetch("/api/notifications/push", { method: "PATCH" });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error ?? "No active push endpoint delivered.");
      }
      toast({
        tone: "success",
        title: "Test notification sent",
        description: `Delivered to ${data.sent} device${data.sent === 1 ? "" : "s"}.`,
      });
    } catch (err) {
      toast({
        tone: "error",
        title: "Test push failed",
        description:
          err instanceof Error ? err.message : "Could not send test alert.",
      });
    } finally {
      setPushBusy(false);
    }
  }

  React.useEffect(() => {
    try {
      const supabase = createBrowserSupabaseClient();
      const channel = supabase
        .channel(`notifications:${employeeId}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "notifications",
            filter: `recipient_employee_id=eq.${employeeId}`,
          },
          (payload) => {
            refreshInbox();
            if (payload.eventType === "INSERT" && payload.new) {
              const row = payload.new as Partial<NotificationRow>;
              if (row.title) {
                toast({
                  tone: "info",
                  title: row.title,
                  description: row.body ?? undefined,
                  href: row.action_url ?? undefined,
                });
              }
            }
          }
        )
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    } catch {
      return undefined;
    }
  }, [employeeId, refreshInbox, toast]);

  async function markRead(notificationId: string, isRead: boolean) {
    const res = await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: isRead ? "mark_read" : "mark_unread",
        notificationId,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setItems(data.items ?? []);
      onUnreadCountChange(data.unreadCount ?? 0);
    }
  }

  async function markAllRead() {
    const res = await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "mark_all_read" }),
    });
    if (res.ok) {
      const data = await res.json();
      setItems(data.items ?? []);
      onUnreadCountChange(data.unreadCount ?? 0);
    }
  }

  if (!open) return null;

  const visibleItems =
    filter === "unread" ? items.filter((i) => !i.is_read) : items;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/30">
      <div className="fixed inset-0" onClick={onClose} />
      <aside className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-border-default bg-surface shadow-lg dark:shadow-none">
        <div className="flex items-center justify-between border-b border-border-default px-5 py-4">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-text-primary" />
            <h2 className="text-sm font-semibold text-text-primary">
              Notifications
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={markAllRead}>
              <CheckCheck className="h-3.5 w-3.5" />
              Mark all read
            </Button>
            <button
              type="button"
              onClick={onClose}
              className="rounded p-1 text-text-muted hover:bg-subtle cursor-pointer"
              aria-label="Close notifications"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex gap-2 border-b border-border-default px-5 py-2.5">
          <button
            type="button"
            onClick={() => setFilter("all")}
            className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
              filter === "all"
                ? "bg-subtle text-text-primary"
                : "text-text-secondary hover:text-text-primary"
            }`}
          >
            All ({items.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter("unread")}
            className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
              filter === "unread"
                ? "bg-subtle text-text-primary"
                : "text-text-secondary hover:text-text-primary"
            }`}
          >
            Unread ({items.filter((i) => !i.is_read).length})
          </button>
        </div>

        {pushState.loaded && pushState.configured ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-default bg-canvas px-5 py-2.5 text-xs">
            {!pushState.supported ? (
              <p className="text-text-muted">
                Install app to Home Screen on iOS or open in Chrome/Edge to enable background push alerts.
              </p>
            ) : pushState.permission === "denied" ? (
              <p className="text-amber-700 dark:text-amber-400">
                Push alerts blocked in browser site settings.
              </p>
            ) : pushState.subscribed ? (
              <>
                <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                  <BellRing className="h-3.5 w-3.5" />
                  Device Push Active
                  {pushState.deviceCount > 1
                    ? ` (${pushState.deviceCount} devices)`
                    : ""}
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={pushBusy}
                    onClick={sendTestPush}
                  >
                    {pushBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                    Test
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={pushBusy}
                    onClick={disableDevicePush}
                  >
                    Turn Off
                  </Button>
                </div>
              </>
            ) : (
              <>
                <span className="text-text-secondary">
                  Get alerts on this phone/browser even when closed.
                </span>
                <Button
                  size="sm"
                  variant="accent"
                  disabled={pushBusy}
                  onClick={enableDevicePush}
                >
                  {pushBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <BellRing className="h-3.5 w-3.5" />
                  )}
                  Enable Push
                </Button>
              </>
            )}
          </div>
        ) : null}

        <div className="flex-1 divide-y divide-border-default overflow-y-auto">
          {visibleItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
              <Bell className="h-8 w-8 text-text-muted" />
              <p className="mt-3 text-sm font-medium text-text-primary">
                You&apos;re caught up
              </p>
              <p className="mt-1 text-xs text-text-secondary">
                New assignments, meeting invitations, and alerts will appear here.
              </p>
            </div>
          ) : (
            visibleItems.map((item) => (
              <div
                key={item.id}
                className={`flex items-start justify-between gap-3 px-5 py-3.5 ${
                  item.is_read
                    ? "bg-surface"
                    : "bg-blue-50/40 dark:bg-blue-950/30"
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (!item.is_read) markRead(item.id, true);
                    if (item.action_url) {
                      onClose();
                      router.push(item.action_url);
                    }
                  }}
                  className="min-w-0 flex-1 text-left cursor-pointer"
                >
                  <p className="text-sm font-medium text-text-primary">
                    {item.title}
                  </p>
                  <p className="mt-0.5 text-xs text-text-secondary">
                    {item.body}
                  </p>
                  <p className="mt-1 text-[11px] text-text-muted">
                    {formatDateTime(item.created_at)}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => markRead(item.id, !item.is_read)}
                  className="mt-1 rounded p-1 text-text-muted hover:bg-subtle hover:text-text-primary cursor-pointer"
                  title={item.is_read ? "Mark as unread" : "Mark as read"}
                >
                  <Check className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}

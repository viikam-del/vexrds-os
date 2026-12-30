"use client";

import * as React from "react";
import { Bell, Check, CheckCheck, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { createBrowserSupabaseClient } from "@/core/db/client";
import type { NotificationRow } from "@/core/db/types";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { formatDateTime } from "@/lib/utils";

interface NotificationsDrawerProps {
  open: boolean;
  onClose: () => void;
  employeeId: string;
  initialItems: NotificationRow[];
  onUnreadCountChange: (count: number) => void;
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

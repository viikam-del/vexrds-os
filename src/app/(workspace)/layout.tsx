import { requirePageAuthContext } from "@/core/auth/context";
import { listMyNotifications } from "@/core/notifications/notification-service";
import { AppShell } from "@/components/layout/app-shell";

export default async function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const auth = await requirePageAuthContext();
  const notifications = await listMyNotifications(auth.employee.id, {
    limit: 25,
  });

  return (
    <AppShell
      auth={auth}
      initialNotifications={notifications.items}
      initialUnreadCount={notifications.unreadCount}
    >
      {children}
    </AppShell>
  );
}

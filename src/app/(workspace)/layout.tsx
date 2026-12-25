import { requirePageAuthContext } from "@/core/auth/context";
import { getUnreadNotificationCount } from "@/core/notifications/notification-service";
import { AppShell } from "@/components/layout/app-shell";

export default async function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const auth = await requirePageAuthContext();
  const unreadCount = await getUnreadNotificationCount(auth.employee.id);

  return (
    <AppShell
      auth={auth}
      initialNotifications={[]}
      initialUnreadCount={unreadCount}
    >
      {children}
    </AppShell>
  );
}

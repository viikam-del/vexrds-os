"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Menu,
  Plus,
  Search,
  X,
} from "lucide-react";
import type { AuthContext } from "@/core/auth/context";
import { hasPermission } from "@/core/auth/permissions";
import { createBrowserSupabaseClient } from "@/core/db/client";
import type { NotificationRow } from "@/core/db/types";
import { cn, getInitials } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import {
  getMobileBottomNavItems,
  getNavigationGroups,
} from "./nav-config";
import { NotificationsDrawer } from "./notifications-drawer";
import { UniversalSearchModal } from "./universal-search-modal";

interface AppShellProps {
  auth: AuthContext;
  initialNotifications: NotificationRow[];
  initialUnreadCount: number;
  children: React.ReactNode;
}

export function AppShell({
  auth,
  initialNotifications,
  initialUnreadCount,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();

  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [notificationsOpen, setNotificationsOpen] = React.useState(false);
  const [quickCreateOpen, setQuickCreateOpen] = React.useState(false);
  const [unreadCount, setUnreadCount] = React.useState(initialUnreadCount);

  const navGroups = React.useMemo(
    () => getNavigationGroups(auth.permissions),
    [auth.permissions]
  );
  const mobileBottomItems = React.useMemo(
    () => getMobileBottomNavItems(auth.permissions),
    [auth.permissions]
  );

  React.useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  async function handleSignOut() {
    const supabase = createBrowserSupabaseClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  const canCreateCustomer = hasPermission(auth.permissions, "customers", "create");
  const canCreateEmployee = hasPermission(auth.permissions, "admin", "create");
  const canCreateEvent = hasPermission(auth.permissions, "calendar", "create");
  const canCreateTask = hasPermission(auth.permissions, "tasks", "create");
  const canCreateLead = hasPermission(auth.permissions, "crm", "create");
  const canCreateTicket = hasPermission(auth.permissions, "service", "create");
  const canCreateCatalog = hasPermission(auth.permissions, "catalog", "create");
  const canCreateMachine = canCreateCatalog || canCreateTicket;
  const canCreateKb =
    canCreateCatalog || hasPermission(auth.permissions, "service", "edit");

  function isActivePath(href: string): boolean {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  const sidebarNavContent = (isCompact: boolean) => (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center justify-between border-b border-border-default px-3.5">
        <Link href="/" className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-primary text-xs font-bold text-white">
            CO
          </div>
          {!isCompact ? (
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-text-primary">
                {auth.company.name}
              </p>
              <p className="truncate text-[11px] text-text-muted">Company OS</p>
            </div>
          ) : null}
        </Link>
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="hidden rounded-md p-1 text-text-muted hover:bg-subtle hover:text-text-primary lg:inline-flex cursor-pointer"
          aria-label={isCompact ? "Expand sidebar" : "Collapse sidebar"}
        >
          {isCompact ? (
            <ChevronRight className="h-4 w-4" />
          ) : (
            <ChevronLeft className="h-4 w-4" />
          )}
        </button>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-2.5 py-4">
        {navGroups.map((group) => (
          <div key={group.label}>
            {!isCompact ? (
              <p className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                {group.label}
              </p>
            ) : null}
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = isActivePath(item.href);
                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    title={isCompact ? item.label : undefined}
                    className={cn(
                      "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors",
                      active
                        ? "bg-subtle text-text-primary"
                        : "text-text-secondary hover:bg-subtle/70 hover:text-text-primary",
                      isCompact && "justify-center px-2"
                    )}
                  >
                    <Icon
                      className={cn(
                        "h-4 w-4 shrink-0",
                        active ? "text-brand-accent" : "text-text-muted"
                      )}
                    />
                    {!isCompact ? (
                      <span className="truncate">{item.label}</span>
                    ) : null}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-border-default p-3">
        <div className={cn("flex items-center gap-2.5", isCompact && "justify-center")}>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-primary text-xs font-semibold text-white">
            {getInitials(auth.employee.full_name)}
          </div>
          {!isCompact ? (
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-text-primary">
                {auth.employee.full_name}
              </p>
              <p className="truncate text-[11px] text-text-muted">
                {auth.employee.designation}
              </p>
            </div>
          ) : null}
          {!isCompact ? (
            <button
              type="button"
              onClick={handleSignOut}
              title="Sign out"
              className="rounded-md p-1.5 text-text-muted hover:bg-subtle hover:text-text-primary cursor-pointer"
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-canvas">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          "hidden shrink-0 border-r border-border-default bg-surface transition-all duration-150 lg:block",
          collapsed ? "w-[68px]" : "w-[240px]"
        )}
      >
        <div className="sticky top-0 h-screen">
          {sidebarNavContent(collapsed)}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 h-full w-64 bg-surface shadow-xl">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute right-3 top-3.5 rounded p-1 text-text-muted hover:bg-subtle"
              aria-label="Close navigation menu"
            >
              <X className="h-4 w-4" />
            </button>
            {sidebarNavContent(false)}
          </aside>
        </div>
      ) : null}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col pb-16 lg:pb-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-border-default bg-surface/95 px-4 backdrop-blur-xs sm:px-6">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-md p-1.5 text-text-secondary hover:bg-subtle lg:hidden cursor-pointer"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="flex h-9 w-48 items-center justify-between gap-2 rounded-md border border-border-default bg-canvas px-3 text-xs text-text-muted transition-colors hover:border-border-strong sm:w-72 cursor-pointer"
            >
              <span className="flex items-center gap-2 truncate">
                <Search className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Search customers, team...</span>
              </span>
              <kbd className="hidden rounded border border-border-default bg-surface px-1.5 py-0.5 font-mono text-[10px] text-text-muted sm:inline">
                Ctrl K
              </kbd>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <Badge tone="blue" className="hidden sm:inline-flex capitalize">
              {auth.persona.replace("_", " ")}
            </Badge>

            {canCreateCustomer ||
            canCreateEmployee ||
            canCreateEvent ||
            canCreateTask ||
            canCreateLead ||
            canCreateTicket ||
            canCreateMachine ||
            canCreateKb ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setQuickCreateOpen((v) => !v)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md bg-brand-primary px-3 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Quick Create</span>
                </button>
                {quickCreateOpen ? (
                  <>
                    <div
                      className="fixed inset-0 z-30"
                      onClick={() => setQuickCreateOpen(false)}
                    />
                    <div className="absolute right-0 z-40 mt-1.5 w-48 rounded-lg border border-border-default bg-surface p-1.5 shadow-lg">
                      {canCreateEvent ? (
                        <Link
                          href="/calendar?new=1"
                          onClick={() => setQuickCreateOpen(false)}
                          className="block rounded-md px-3 py-2 text-xs font-medium text-text-primary hover:bg-subtle"
                        >
                          Schedule Event
                        </Link>
                      ) : null}
                      {canCreateTask ? (
                        <Link
                          href="/tasks?new=1"
                          onClick={() => setQuickCreateOpen(false)}
                          className="block rounded-md px-3 py-2 text-xs font-medium text-text-primary hover:bg-subtle"
                        >
                          New Task
                        </Link>
                      ) : null}
                      {canCreateLead ? (
                        <Link
                          href="/crm/leads?new=1"
                          onClick={() => setQuickCreateOpen(false)}
                          className="block rounded-md px-3 py-2 text-xs font-medium text-text-primary hover:bg-subtle"
                        >
                          New Lead
                        </Link>
                      ) : null}
                      {canCreateTicket ? (
                        <Link
                          href="/service/tickets?new=1"
                          onClick={() => setQuickCreateOpen(false)}
                          className="block rounded-md px-3 py-2 text-xs font-medium text-text-primary hover:bg-subtle"
                        >
                          New Service Ticket
                        </Link>
                      ) : null}
                      {canCreateMachine ? (
                        <Link
                          href="/machines?new=1"
                          onClick={() => setQuickCreateOpen(false)}
                          className="block rounded-md px-3 py-2 text-xs font-medium text-text-primary hover:bg-subtle"
                        >
                          Register Machine
                        </Link>
                      ) : null}
                      {canCreateKb ? (
                        <Link
                          href="/knowledge?new=1"
                          onClick={() => setQuickCreateOpen(false)}
                          className="block rounded-md px-3 py-2 text-xs font-medium text-text-primary hover:bg-subtle"
                        >
                          New Knowledge Article
                        </Link>
                      ) : null}
                      {canCreateCustomer ? (
                        <Link
                          href="/customers?new=1"
                          onClick={() => setQuickCreateOpen(false)}
                          className="block rounded-md px-3 py-2 text-xs font-medium text-text-primary hover:bg-subtle"
                        >
                          New Customer
                        </Link>
                      ) : null}
                      {canCreateEmployee ? (
                        <Link
                          href="/admin/employees?invite=1"
                          onClick={() => setQuickCreateOpen(false)}
                          className="block rounded-md px-3 py-2 text-xs font-medium text-text-primary hover:bg-subtle"
                        >
                          Invite Employee
                        </Link>
                      ) : null}
                    </div>
                  </>
                ) : null}
              </div>
            ) : null}

            <button
              type="button"
              onClick={() => setNotificationsOpen(true)}
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-md border border-border-default bg-surface text-text-secondary hover:bg-subtle hover:text-text-primary cursor-pointer"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 ? (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              ) : null}
            </button>
          </div>
        </header>

        {/* Main Workspace Canvas */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 flex h-14 items-center justify-around border-t border-border-default bg-surface px-2 lg:hidden">
        {mobileBottomItems.map((item) => {
          const Icon = item.icon;
          const active = isActivePath(item.href);
          return (
            <Link
              key={item.id}
              href={item.href}
              className={cn(
                "flex flex-col items-center justify-center gap-0.5 px-3 py-1 text-[11px] font-medium",
                active ? "text-brand-accent" : "text-text-muted"
              )}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <UniversalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
      />
      <NotificationsDrawer
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        employeeId={auth.employee.id}
        initialItems={initialNotifications}
        onUnreadCountChange={setUnreadCount}
      />
    </div>
  );
}

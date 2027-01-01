"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Bell,
  Bot,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  LogOut,
  Menu,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
  X,
} from "lucide-react";
import type { AuthContext } from "@/core/auth/context";
import { hasPermission } from "@/core/auth/permissions";
import { createBrowserSupabaseClient } from "@/core/db/client";
import type { NotificationRow } from "@/core/db/types";
import { triggerPlatformTour } from "@/lib/tour-trigger";
import { cn, getInitials } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import {
  getMobileBottomNavItems,
  getNavigationGroups,
} from "./nav-config";
import type { QuickCreateMode } from "./quick-create-modal";
import { useTheme } from "./theme-provider";

const UniversalSearchModal = dynamic(
  () => import("./universal-search-modal").then((m) => m.UniversalSearchModal),
  { ssr: false }
);
const CopilotDrawer = dynamic(
  () => import("./copilot-drawer").then((m) => m.CopilotDrawer),
  { ssr: false }
);
const QuickCreateModal = dynamic(
  () => import("./quick-create-modal").then((m) => m.QuickCreateModal),
  { ssr: false }
);
const NotificationsDrawer = dynamic(
  () => import("./notifications-drawer").then((m) => m.NotificationsDrawer),
  { ssr: false }
);
const PlatformTour = dynamic(
  () => import("./platform-tour").then((m) => m.PlatformTour),
  { ssr: false }
);

interface AppShellProps {
  auth: AuthContext;
  initialNotifications: NotificationRow[];
  initialUnreadCount: number;
  todayAttendanceStatus?: "checked_in" | "checked_out" | "not_checked_in" | null;
  children: React.ReactNode;
}

export function AppShell({
  auth,
  initialNotifications,
  initialUnreadCount,
  todayAttendanceStatus = null,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { toggleTheme } = useTheme();

  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [copilotOpen, setCopilotOpen] = React.useState(false);
  const [notificationsOpen, setNotificationsOpen] = React.useState(false);
  const [quickCreateOpen, setQuickCreateOpen] = React.useState(false);
  const [quickCreateMode, setQuickCreateMode] =
    React.useState<QuickCreateMode>(null);
  const [unreadCount, setUnreadCount] = React.useState(initialUnreadCount);
  const [navTarget, setNavTarget] = React.useState<string | null>(null);
  const quickCreateTriggerRef = React.useRef<HTMLButtonElement>(null);
  const isNavigating = navTarget !== null && navTarget !== pathname;

  React.useEffect(() => {
    if (!quickCreateOpen) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setQuickCreateOpen(false);
        quickCreateTriggerRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [quickCreateOpen]);

  React.useEffect(() => {
    const t = window.setTimeout(() => setNavTarget(null), 0);
    return () => window.clearTimeout(t);
  }, [pathname]);

  React.useEffect(() => {
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // SW registration is progressive enhancement
      });
    }
  }, []);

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
      } else if ((e.metaKey || e.ctrlKey) && e.key === "/") {
        e.preventDefault();
        setCopilotOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  async function handleSignOut() {
    const supabase = createBrowserSupabaseClient();
    await supabase.auth.signOut();
    router.replace("/login");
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

  const EXACT_MATCH_ROUTES = new Set([
    "/",
    "/crm",
    "/service",
    "/admin",
    "/management",
  ]);

  function isActivePath(href: string): boolean {
    const current = isNavigating && navTarget ? navTarget : pathname;
    if (EXACT_MATCH_ROUTES.has(href)) return current === href;
    return current === href || current.startsWith(`${href}/`);
  }

  const sidebarNavContent = (isCompact: boolean) => (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center justify-between gap-2 border-b border-border-default px-3.5">
        <Link
          href="/"
          onClick={() => {
            setMobileMenuOpen(false);
            setNavTarget("/");
          }}
          className="flex min-w-0 flex-1 items-center gap-2.5"
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-primary text-xs font-semibold text-white">
            CO
          </div>
          {!isCompact ? (
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-text-primary">
                {auth.company.name}
              </p>
              <p className="truncate text-[11px] text-text-muted">Company OS</p>
            </div>
          ) : null}
        </Link>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-text-muted hover:bg-subtle hover:text-text-primary lg:hidden cursor-pointer"
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="hidden shrink-0 rounded-md p-1 text-text-muted hover:bg-subtle hover:text-text-primary lg:inline-flex cursor-pointer"
          aria-label={isCompact ? "Expand sidebar" : "Collapse sidebar"}
        >
          {isCompact ? (
            <ChevronRight className="h-4 w-4" />
          ) : (
            <ChevronLeft className="h-4 w-4" />
          )}
        </button>
      </div>

      <nav
        data-tour="sidebar-nav"
        className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-2.5 py-4"
      >
        {navGroups.map((group) => (
          <div key={group.label}>
            {!isCompact ? (
              <p className="mb-1.5 px-2.5 text-xs font-medium text-text-muted">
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
                    onMouseEnter={() => router.prefetch(item.href)}
                    onTouchStart={() => router.prefetch(item.href)}
                    onClick={() => {
                      setMobileMenuOpen(false);
                      if (item.href !== pathname) {
                        setNavTarget(item.href);
                      }
                    }}
                    title={isCompact ? item.label : undefined}
                    className={cn(
                      "flex min-h-11 items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors lg:min-h-9",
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
          <Link
            href="/settings"
            onClick={() => {
              setMobileMenuOpen(false);
              setNavTarget("/settings");
            }}
            title="My Account & Security"
            className={cn(
              "flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-md p-1 transition-colors hover:bg-subtle lg:min-h-9",
              isCompact && "flex-none justify-center"
            )}
          >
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
          </Link>
          {!isCompact ? (
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                data-tour="tour-trigger"
                onClick={() => {
                  setMobileMenuOpen(false);
                  triggerPlatformTour();
                }}
                title="Interactive Platform Tour"
                aria-label="Start platform tour"
                className="inline-flex h-10 w-10 items-center justify-center rounded-md text-text-muted hover:bg-subtle hover:text-text-primary lg:h-8 lg:w-8 cursor-pointer"
              >
                <HelpCircle className="h-4 w-4" />
              </button>
              <Link
                href="/settings"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setNavTarget("/settings");
                }}
                title="Account Settings"
                aria-label="Account Settings"
                className="inline-flex h-10 w-10 items-center justify-center rounded-md text-text-muted hover:bg-subtle hover:text-text-primary lg:h-8 lg:w-8"
              >
                <Settings className="h-4 w-4" />
              </Link>
              <button
                type="button"
                onClick={handleSignOut}
                title="Sign out"
                className="inline-flex h-10 w-10 items-center justify-center rounded-md text-text-muted hover:bg-subtle hover:text-text-primary lg:h-8 lg:w-8 cursor-pointer"
                aria-label="Sign out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-dvh bg-canvas">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          "hidden shrink-0 border-r border-border-default bg-surface transition-[width] duration-150 ease-out lg:block",
          collapsed ? "w-16" : "w-60"
        )}
      >
        <div className="sticky top-0 h-dvh">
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
          <aside className="relative z-10 h-full w-72 max-w-[85vw] border-r border-border-default bg-surface pb-[env(safe-area-inset-bottom)] shadow-lg dark:shadow-none">
            {sidebarNavContent(false)}
          </aside>
        </div>
      ) : null}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-1.5 border-b border-border-default bg-surface px-2.5 sm:gap-3 sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-text-secondary hover:bg-subtle lg:hidden cursor-pointer"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>

            <button
              type="button"
              data-tour="search"
              aria-label="Search workspace"
              onClick={() => setSearchOpen(true)}
              className="flex h-11 min-w-0 flex-1 max-w-72 items-center justify-between gap-2 rounded-md border border-border-default bg-canvas px-2.5 text-xs text-text-muted transition-colors hover:border-border-strong sm:h-9 sm:px-3 cursor-pointer"
            >
              <span className="flex items-center gap-1.5 truncate sm:gap-2">
                <Search className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                <span className="truncate">Search</span>
              </span>
              <kbd className="hidden rounded border border-border-default bg-surface px-1.5 py-0.5 font-mono text-[10px] text-text-muted sm:inline">
                Ctrl K
              </kbd>
            </button>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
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
                  ref={quickCreateTriggerRef}
                  type="button"
                  data-tour="quick-create"
                  aria-label="Quick Create"
                  title="Quick Create (Task, Lead, Ticket)"
                  onClick={() => setQuickCreateOpen((v) => !v)}
                  className="inline-flex h-11 w-11 items-center justify-center gap-1.5 rounded-md bg-brand-primary px-0 text-xs font-medium text-white hover:bg-slate-800 sm:h-9 sm:w-auto sm:px-3 cursor-pointer"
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
                    <div className="absolute right-0 z-40 mt-1.5 w-56 rounded-lg border border-border-default bg-surface p-1.5 shadow-lg">
                      {canCreateTask || canCreateLead || canCreateTicket ? (
                        <div className="space-y-0.5">
                          <p className="px-2.5 py-1 text-[11px] font-medium text-text-muted">
                            Create Inline
                          </p>
                          {canCreateTask ? (
                            <button
                              type="button"
                              onClick={() => {
                                setQuickCreateOpen(false);
                                setQuickCreateMode("task");
                              }}
                              className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-xs font-medium text-text-primary hover:bg-subtle cursor-pointer"
                            >
                              <span>New Task</span>
                              <Plus className="h-3.5 w-3.5 text-text-muted" />
                            </button>
                          ) : null}
                          {canCreateLead ? (
                            <button
                              type="button"
                              onClick={() => {
                                setQuickCreateOpen(false);
                                setQuickCreateMode("lead");
                              }}
                              className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-xs font-medium text-text-primary hover:bg-subtle cursor-pointer"
                            >
                              <span>New Lead</span>
                              <Plus className="h-3.5 w-3.5 text-text-muted" />
                            </button>
                          ) : null}
                          {canCreateTicket ? (
                            <button
                              type="button"
                              onClick={() => {
                                setQuickCreateOpen(false);
                                setQuickCreateMode("ticket");
                              }}
                              className="flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-xs font-medium text-text-primary hover:bg-subtle cursor-pointer"
                            >
                              <span>New Service Ticket</span>
                              <Plus className="h-3.5 w-3.5 text-text-muted" />
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                      {(canCreateTask || canCreateLead || canCreateTicket) &&
                      (canCreateEvent ||
                        canCreateMachine ||
                        canCreateKb ||
                        canCreateCustomer ||
                        canCreateEmployee) ? (
                        <div className="my-1.5 border-t border-border-default" />
                      ) : null}
                      {canCreateEvent ||
                      canCreateMachine ||
                      canCreateKb ||
                      canCreateCustomer ||
                      canCreateEmployee ? (
                        <div className="space-y-0.5">
                          <p className="px-2.5 py-1 text-[11px] font-medium text-text-muted">
                            Open Form
                          </p>
                          {canCreateEvent ? (
                            <Link
                              href="/calendar?new=1"
                              onClick={() => setQuickCreateOpen(false)}
                              className="flex items-center justify-between rounded-md px-2.5 py-2 text-xs font-medium text-text-primary hover:bg-subtle"
                            >
                              <span>Schedule Event</span>
                              <ArrowUpRight className="h-3.5 w-3.5 text-text-muted" />
                            </Link>
                          ) : null}
                          {canCreateMachine ? (
                            <Link
                              href="/machines?new=1"
                              onClick={() => setQuickCreateOpen(false)}
                              className="flex items-center justify-between rounded-md px-2.5 py-2 text-xs font-medium text-text-primary hover:bg-subtle"
                            >
                              <span>Register Machine</span>
                              <ArrowUpRight className="h-3.5 w-3.5 text-text-muted" />
                            </Link>
                          ) : null}
                          {canCreateKb ? (
                            <Link
                              href="/knowledge?new=1"
                              onClick={() => setQuickCreateOpen(false)}
                              className="flex items-center justify-between rounded-md px-2.5 py-2 text-xs font-medium text-text-primary hover:bg-subtle"
                            >
                              <span>New Knowledge Article</span>
                              <ArrowUpRight className="h-3.5 w-3.5 text-text-muted" />
                            </Link>
                          ) : null}
                          {canCreateCustomer ? (
                            <Link
                              href="/customers?new=1"
                              onClick={() => setQuickCreateOpen(false)}
                              className="flex items-center justify-between rounded-md px-2.5 py-2 text-xs font-medium text-text-primary hover:bg-subtle"
                            >
                              <span>New Customer</span>
                              <ArrowUpRight className="h-3.5 w-3.5 text-text-muted" />
                            </Link>
                          ) : null}
                          {canCreateEmployee ? (
                            <Link
                              href="/admin/employees?invite=1"
                              onClick={() => setQuickCreateOpen(false)}
                              className="flex items-center justify-between rounded-md px-2.5 py-2 text-xs font-medium text-text-primary hover:bg-subtle"
                            >
                              <span>Invite Employee</span>
                              <ArrowUpRight className="h-3.5 w-3.5 text-text-muted" />
                            </Link>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  </>
                ) : null}
              </div>
            ) : null}

            <button
              type="button"
              onClick={() => setCopilotOpen(true)}
              className="inline-flex h-11 w-11 items-center justify-center gap-1.5 rounded-md border border-border-default bg-surface px-0 text-xs font-medium text-text-primary hover:bg-subtle sm:h-9 sm:w-auto sm:px-2.5 cursor-pointer"
              aria-label="Open Knowledge Chatbot"
              title="Ask Knowledge & Resolved Issues Chatbot (Ctrl + /)"
            >
              <Bot className="h-4 w-4 text-brand-accent" />
              <span className="hidden md:inline">Ask AI</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex h-11 w-11 items-center justify-center rounded-md border border-border-default bg-surface text-text-secondary hover:bg-subtle hover:text-text-primary sm:h-9 sm:w-9 cursor-pointer"
              aria-label="Toggle dark mode"
              title="Toggle light/dark mode"
            >
              <Moon className="h-4 w-4 dark:hidden" />
              <Sun className="hidden h-4 w-4 dark:block" />
            </button>

            <button
              type="button"
              data-tour="notifications"
              onClick={() => setNotificationsOpen(true)}
              className="relative inline-flex h-11 w-11 items-center justify-center rounded-md border border-border-default bg-surface text-text-secondary hover:bg-subtle hover:text-text-primary sm:h-9 sm:w-9 cursor-pointer"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 ? (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              ) : null}
            </button>
          </div>
        </header>

        {/* Top Navigation Progress Bar */}
        {isNavigating ? (
          <div className="fixed inset-x-0 top-0 z-50 h-0.5 bg-brand-accent" />
        ) : null}

        {/* Main Workspace Canvas */}
        <main className="mx-auto w-full min-w-0 max-w-[1440px] flex-1 overflow-x-clip px-3 py-4 sm:px-6 sm:py-6">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav
        data-tour="mobile-bottom-nav"
        className="fixed bottom-0 left-0 right-0 z-30 flex min-h-14 items-center justify-around border-t border-border-default bg-surface px-1 pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {mobileBottomItems.map((item) => {
          const Icon = item.icon;
          const current = isNavigating && navTarget ? navTarget : pathname;
          const hasDedicatedPipelineTab = mobileBottomItems.some(
            (nav) => nav.href === "/crm/pipeline"
          );
          const active =
            item.href === "/crm" && !hasDedicatedPipelineTab
              ? current === "/crm" || current.startsWith("/crm/")
              : isActivePath(item.href);
          return (
            <Link
              key={item.id}
              href={item.href}
              onTouchStart={() => router.prefetch(item.href)}
              onClick={() => {
                if (item.href !== pathname) {
                  setNavTarget(item.href);
                }
              }}
              className={cn(
                "relative flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium transition-transform active:scale-95",
                active ? "text-brand-accent" : "text-text-muted"
              )}
            >
              <Icon className="h-4 w-4" />
              {item.id === "attendance" &&
              (todayAttendanceStatus === "checked_in" ||
                todayAttendanceStatus === "not_checked_in") ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute right-[26%] top-1.5 h-2 w-2 rounded-full ring-2 ring-surface",
                    todayAttendanceStatus === "checked_in"
                      ? "bg-emerald-500"
                      : "bg-amber-500"
                  )}
                />
              ) : null}
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          aria-label="Open all navigation modules"
          className="flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium text-text-muted transition-transform hover:text-text-primary active:scale-95 cursor-pointer"
        >
          <Menu className="h-4 w-4" />
          <span>More</span>
        </button>
      </nav>

      {searchOpen ? (
        <UniversalSearchModal
          open={searchOpen}
          onClose={() => setSearchOpen(false)}
        />
      ) : null}
      {copilotOpen ? (
        <CopilotDrawer
          open={copilotOpen}
          onClose={() => setCopilotOpen(false)}
        />
      ) : null}
      {quickCreateOpen || quickCreateMode ? (
        <QuickCreateModal
          mode={quickCreateMode}
          prefetch={quickCreateOpen}
          currentEmployeeId={auth.employee.id}
          onClose={() => setQuickCreateMode(null)}
        />
      ) : null}
      <NotificationsDrawer
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        employeeId={auth.employee.id}
        initialItems={initialNotifications}
        onUnreadCountChange={setUnreadCount}
      />
      <PlatformTour auth={auth} />
    </div>
  );
}

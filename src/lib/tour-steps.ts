import type { AuthContext } from "@/core/auth/context";
import { hasPermission } from "@/core/auth/permissions";

export interface PlatformTourStep {
  id: string;
  badge: string;
  title: string;
  description: string;
  targetSelector?: string;
  mobileTargetSelector?: string;
  href?: string;
  actionLabel?: string;
}

export function buildPlatformTourSteps(auth: AuthContext): PlatformTourStep[] {
  const permSet = new Set(auth.permissions);
  const firstName = auth.employee.full_name.trim().split(/\s+/)[0] || "there";
  const personaLabel = auth.persona.replace(/_/g, " ");

  const steps: PlatformTourStep[] = [
    {
      id: "welcome",
      badge: "Welcome",
      title: `Hi ${firstName}, welcome to ${auth.company.name}`,
      description: `Your ${personaLabel} workspace brings customers, sales, service engineering, machines, schedules, and approvals into one connected platform. Take a 60-second tour to explore your tools.`,
    },
    {
      id: "search",
      badge: "Navigation",
      title: "Universal Search (Ctrl + K)",
      description:
        "Jump straight to any customer, phone number, machine serial number, service ticket, lead, or KB error-code manual from anywhere.",
      targetSelector: '[data-tour="search"]',
    },
    {
      id: "quick-create",
      badge: "Speed",
      title: "Quick Create from Any Screen",
      description:
        "Create a Task, Lead, or Service Ticket inline without leaving the page you are working on.",
      targetSelector: '[data-tour="quick-create"]',
    },
    {
      id: "workspace-nav",
      badge: "Workspace",
      title: "Role-Tailored Modules",
      description:
        "Your navigation only displays modules matching your assigned roles and capabilities — keeping daily work clean and focused.",
      targetSelector: '[data-tour="sidebar-nav"]',
      mobileTargetSelector: '[data-tour="mobile-bottom-nav"]',
    },
  ];

  if (hasPermission(permSet, "crm", "view")) {
    steps.push({
      id: "crm-pipeline",
      badge: "Sales CRM",
      title: "Pipeline, Quotations & Deal Handoff",
      description:
        "Track leads, move deals through Kanban stages, generate GST Proforma PDF quotations, and convert Won deals straight into Machine + Installation tickets.",
      targetSelector: 'a[href="/crm/pipeline"]',
      href: "/crm/pipeline",
      actionLabel: "Open Sales Pipeline",
    });
  }

  if (hasPermission(permSet, "service", "view")) {
    steps.push({
      id: "service-field",
      badge: "Field Service",
      title: "My Field Day, Dispatch & Reports",
      description:
        "Manage today's site visits, log parts used (even offline), capture customer acknowledgement on the Share Portal, and generate PDF service reports.",
      targetSelector: 'a[href="/service/my-day"]',
      href: "/service/my-day",
      actionLabel: "Open My Field Day",
    });
  }

  if (hasPermission(permSet, "calendar", "view") || hasPermission(permSet, "tasks", "view")) {
    steps.push({
      id: "calendar-tasks",
      badge: "Scheduling",
      title: "Unified Calendar & Tasks",
      description:
        "All sales demos, installations, breakdown calls, and follow-ups share one conflict-checked calendar and cross-module task board.",
      targetSelector: hasPermission(permSet, "calendar", "view")
        ? 'a[href="/calendar"]'
        : 'a[href="/tasks"]',
      href: hasPermission(permSet, "calendar", "view") ? "/calendar" : "/tasks",
      actionLabel: hasPermission(permSet, "calendar", "view")
        ? "Open Calendar"
        : "Open Tasks",
    });
  }

  if (hasPermission(permSet, "catalog", "view")) {
    steps.push({
      id: "machines-catalog",
      badge: "Assets & KB",
      title: "Machines, Stock & Asset Stickers",
      description:
        "Look up every installed machine's serial, warranty, AMC coverage certificate, printable barcode sticker, and troubleshooting SOPs.",
      targetSelector: 'a[href="/machines"]',
      href: "/machines",
      actionLabel: "Open Machine Registry",
    });
  }

  if (hasPermission(permSet, "analytics", "view")) {
    steps.push({
      id: "management",
      badge: "Leadership",
      title: "Management Control Centre",
      description:
        "Monitor live pipeline health, overdue SLAs, engineer workload, expiring warranties, and approval requests without chasing status updates.",
      targetSelector: 'a[href="/management"]',
      href: "/management",
      actionLabel: "Open Control Centre",
    });
  }

  if (hasPermission(permSet, "admin", "view")) {
    steps.push({
      id: "admin-setup",
      badge: "Setup",
      title: "Invite Your Team & Configure Lists",
      description:
        "Invite staff, assign multi-role capabilities or per-employee overrides, set working hours, and customize dropdown workflows.",
      targetSelector: 'a[href="/admin/employees"]',
      href: "/admin/employees",
      actionLabel: "Manage Employees",
    });
  }

  steps.push({
    id: "notifications",
    badge: "Realtime",
    title: "Notification Inbox & Alerts",
    description:
      "Receive instant alerts for meeting invites, ticket assignments, overdue follow-ups, and customer Share Portal sign-offs.",
    targetSelector: '[data-tour="notifications"]',
  });

  steps.push({
    id: "settings-replay",
    badge: "All Set",
    title: "Account Settings & Replay Anytime",
    description:
      "Update your profile or password in Account Settings, or click the ? Tour button in the sidebar footer (or More menu on mobile) anytime you want a refresher.",
    targetSelector: '[data-tour="tour-trigger"]',
    href: "/settings",
    actionLabel: "View Account Settings",
  });

  return steps;
}

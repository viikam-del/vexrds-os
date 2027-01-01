import {
  Activity,
  BarChart3,
  BookOpen,
  Bot,
  Box,
  Building2,
  Calendar,
  CalendarCheck2,
  CheckSquare,
  ClipboardCheck,
  ClipboardList,
  Clock,
  FileCheck2,
  Fingerprint,
  Home,
  Kanban,
  Printer,
  Shield,
  SlidersHorizontal,
  TrendingUp,
  UserPlus,
  Users,
  UserCog,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { hasPermission, type PermissionKey } from "@/core/auth/permissions";

export interface NavItem {
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
  requiredPermission?: { module: string; action: string };
  anyOfPermissions?: ReadonlyArray<{ module: string; action: string }>;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export function getNavigationGroups(
  permissions: readonly PermissionKey[]
): NavGroup[] {
  const permSet = new Set(permissions);

  const groups: NavGroup[] = [
    {
      label: "Workspace",
      items: [
        {
          id: "home",
          label: "Home",
          href: "/",
          icon: Home,
        },
        {
          id: "calendar",
          label: "Calendar",
          href: "/calendar",
          icon: Calendar,
          requiredPermission: { module: "calendar", action: "view" },
        },
        {
          id: "tasks",
          label: "Tasks",
          href: "/tasks",
          icon: CheckSquare,
          requiredPermission: { module: "tasks", action: "view" },
        },
        {
          id: "attendance",
          label: "Attendance",
          href: "/attendance",
          icon: Fingerprint,
          requiredPermission: { module: "attendance", action: "view_own" },
        },
        {
          id: "ai-assistant",
          label: "AI Copilot & OCR",
          href: "/assistant",
          icon: Bot,
        },
      ],
    },
    {
      label: "Sales & Customers",
      items: [
        {
          id: "customers",
          label: "Customers",
          href: "/customers",
          icon: Building2,
          requiredPermission: { module: "customers", action: "view" },
        },
        {
          id: "crm-overview",
          label: "CRM Overview",
          href: "/crm",
          icon: BarChart3,
          requiredPermission: { module: "crm", action: "view" },
        },
        {
          id: "crm-leads",
          label: "Leads",
          href: "/crm/leads",
          icon: UserPlus,
          requiredPermission: { module: "crm", action: "view" },
        },
        {
          id: "crm-pipeline",
          label: "Sales Pipeline",
          href: "/crm/pipeline",
          icon: Kanban,
          requiredPermission: { module: "crm", action: "view" },
        },
        {
          id: "crm-follow-ups",
          label: "Follow-ups",
          href: "/crm/follow-ups",
          icon: Clock,
          requiredPermission: { module: "crm", action: "view" },
        },
      ],
    },
    {
      label: "Service & Engineering",
      items: [
        {
          id: "service-overview",
          label: "Service Overview",
          href: "/service",
          icon: BarChart3,
          requiredPermission: { module: "service", action: "view" },
        },
        {
          id: "service-my-day",
          label: "My Field Day",
          href: "/service/my-day",
          icon: Wrench,
          requiredPermission: { module: "service", action: "view" },
        },
        {
          id: "service-tickets",
          label: "Service Tickets",
          href: "/service/tickets",
          icon: ClipboardList,
          requiredPermission: { module: "service", action: "view" },
        },
        {
          id: "service-dispatch",
          label: "Dispatch Board",
          href: "/service/dispatch",
          icon: Calendar,
          requiredPermission: { module: "service", action: "assign" },
        },
        {
          id: "service-amc",
          label: "AMC Contracts",
          href: "/intelligence/amc",
          icon: FileCheck2,
          requiredPermission: { module: "service", action: "view" },
        },
      ],
    },
    {
      label: "Catalogue, Machines & KB",
      items: [
        {
          id: "catalog-products",
          label: "Product Catalogue",
          href: "/catalog",
          icon: Box,
          requiredPermission: { module: "catalog", action: "view" },
        },
        {
          id: "machines-registry",
          label: "Machine Registry",
          href: "/machines",
          icon: Printer,
          requiredPermission: { module: "catalog", action: "view" },
        },
        {
          id: "knowledge-base",
          label: "Knowledge Base",
          href: "/knowledge",
          icon: BookOpen,
          requiredPermission: { module: "catalog", action: "view" },
        },
      ],
    },
    {
      label: "Management Intelligence",
      items: [
        {
          id: "management-overview",
          label: "Control Centre",
          href: "/management",
          icon: TrendingUp,
          requiredPermission: { module: "analytics", action: "view" },
        },
        {
          id: "management-approvals",
          label: "Approvals",
          href: "/management/approvals",
          icon: ClipboardCheck,
        },
        {
          id: "intelligence-predictive",
          label: "Predictive & Automation",
          href: "/intelligence/predictive",
          icon: Activity,
          requiredPermission: { module: "analytics", action: "view" },
        },
      ],
    },
    {
      label: "Administration",
      items: [
        {
          id: "admin-attendance",
          label: "Attendance Admin",
          href: "/admin/attendance",
          icon: CalendarCheck2,
          anyOfPermissions: [
            { module: "attendance", action: "view_team" },
            { module: "attendance", action: "view_all" },
            { module: "attendance", action: "approve" },
            { module: "attendance", action: "manage" },
          ],
        },
        {
          id: "admin-employees",
          label: "Employees",
          href: "/admin/employees",
          icon: Users,
          requiredPermission: { module: "admin", action: "view" },
        },
        {
          id: "admin-roles",
          label: "Roles & Permissions",
          href: "/admin/roles",
          icon: UserCog,
          requiredPermission: { module: "admin", action: "view" },
        },
        {
          id: "admin-company",
          label: "Company & Config",
          href: "/admin/company",
          icon: SlidersHorizontal,
          requiredPermission: { module: "admin", action: "view" },
        },
        {
          id: "admin-audit",
          label: "Audit Logs",
          href: "/admin/audit",
          icon: Shield,
          requiredPermission: { module: "admin", action: "audit_view" },
        },
      ],
    },
  ];

  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (
          item.requiredPermission &&
          !hasPermission(
            permSet,
            item.requiredPermission.module,
            item.requiredPermission.action
          )
        ) {
          return false;
        }
        if (
          item.anyOfPermissions &&
          item.anyOfPermissions.length > 0 &&
          !item.anyOfPermissions.some((perm) =>
            hasPermission(permSet, perm.module, perm.action)
          )
        ) {
          return false;
        }
        return true;
      }),
    }))
    .filter((group) => group.items.length > 0);
}

export function getMobileBottomNavItems(
  permissions: readonly PermissionKey[]
): NavItem[] {
  const permSet = new Set(permissions);
  const hasCrm = hasPermission(permSet, "crm", "view");
  const hasService = hasPermission(permSet, "service", "view");
  const canAssignService = hasPermission(permSet, "service", "assign");
  const hasCalendar = hasPermission(permSet, "calendar", "view");
  const hasCustomers = hasPermission(permSet, "customers", "view");
  const hasCatalog = hasPermission(permSet, "catalog", "view");
  const hasTasks = hasPermission(permSet, "tasks", "view");
  const hasAttendance =
    hasPermission(permSet, "attendance", "view_own") ||
    hasPermission(permSet, "attendance", "punch");

  const candidates: NavItem[] = [{ id: "home", label: "Home", href: "/", icon: Home }];

  // Slot 2: Sales hub when CRM is accessible; Field Day for pure field engineers with attendance;
  // otherwise Calendar/Tasks.
  if (hasCrm) {
    candidates.push({
      id: "crm-overview",
      label: "Sales",
      href: "/crm",
      icon: TrendingUp,
    });
  } else if (hasService && !canAssignService && hasAttendance) {
    candidates.push({
      id: "service-my-day",
      label: "Field",
      href: "/service/my-day",
      icon: Wrench,
    });
  } else if (hasCalendar) {
    candidates.push({
      id: "calendar",
      label: "Calendar",
      href: "/calendar",
      icon: Calendar,
    });
  } else if (hasTasks) {
    candidates.push({
      id: "tasks",
      label: "Tasks",
      href: "/tasks",
      icon: CheckSquare,
    });
  }

  // Slot 3: Single distinct Service tab (Tickets for admins/dispatchers/hybrid; Field for field-only engineers)
  // or Attendance/Pipeline/Customers.
  if (hasService && (hasCrm || canAssignService || !hasAttendance)) {
    if (!hasCrm && !canAssignService) {
      candidates.push({
        id: "service-my-day",
        label: "Field",
        href: "/service/my-day",
        icon: Wrench,
      });
    } else {
      candidates.push({
        id: "service-tickets",
        label: "Tickets",
        href: "/service/tickets",
        icon: ClipboardList,
      });
    }
  } else if (hasService && !hasCrm && !canAssignService && hasAttendance) {
    if (hasCalendar) {
      candidates.push({
        id: "calendar",
        label: "Calendar",
        href: "/calendar",
        icon: Calendar,
      });
    } else if (hasCatalog) {
      candidates.push({
        id: "knowledge-base",
        label: "KB",
        href: "/knowledge",
        icon: BookOpen,
      });
    }
  } else if (hasCrm) {
    candidates.push({
      id: "crm-pipeline",
      label: "Pipeline",
      href: "/crm/pipeline",
      icon: Kanban,
    });
  } else if (hasCustomers) {
    candidates.push({
      id: "customers",
      label: "Customers",
      href: "/customers",
      icon: Building2,
    });
  }

  // Slot 4: One-tap Attendance when enabled; otherwise KB / Customers / Calendar / Tasks fallback
  if (hasAttendance) {
    candidates.push({
      id: "attendance",
      label: "Attendance",
      href: "/attendance",
      icon: Fingerprint,
    });
  } else if (!hasService && hasCustomers) {
    candidates.push({
      id: "customers",
      label: "Customers",
      href: "/customers",
      icon: Building2,
    });
  } else if (hasCatalog) {
    candidates.push({
      id: "knowledge-base",
      label: "KB",
      href: "/knowledge",
      icon: BookOpen,
    });
  } else if (hasCalendar) {
    candidates.push({
      id: "calendar",
      label: "Calendar",
      href: "/calendar",
      icon: Calendar,
    });
  } else if (hasCustomers) {
    candidates.push({
      id: "customers",
      label: "Customers",
      href: "/customers",
      icon: Building2,
    });
  } else if (hasTasks) {
    candidates.push({
      id: "tasks",
      label: "Tasks",
      href: "/tasks",
      icon: CheckSquare,
    });
  }

  const deduped: NavItem[] = [];
  for (const item of candidates) {
    if (!deduped.some((existing) => existing.id === item.id)) {
      deduped.push(item);
    }
  }
  return deduped.slice(0, 4);
}

import {
  Activity,
  BarChart3,
  BookOpen,
  Bot,
  Box,
  Building2,
  Calendar,
  CheckSquare,
  ClipboardCheck,
  ClipboardList,
  Clock,
  FileCheck2,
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
      items: group.items.filter(
        (item) =>
          !item.requiredPermission ||
          hasPermission(
            permSet,
            item.requiredPermission.module,
            item.requiredPermission.action
          )
      ),
    }))
    .filter((group) => group.items.length > 0);
}

export function getMobileBottomNavItems(
  permissions: readonly PermissionKey[]
): NavItem[] {
  const permSet = new Set(permissions);
  const items: NavItem[] = [
    { id: "home", label: "Home", href: "/", icon: Home },
  ];

  if (hasPermission(permSet, "calendar", "view")) {
    items.push({
      id: "calendar",
      label: "Calendar",
      href: "/calendar",
      icon: Calendar,
    });
  }

  if (hasPermission(permSet, "service", "view")) {
    items.push({
      id: "service-my-day",
      label: "Field",
      href: "/service/my-day",
      icon: Wrench,
    });
  } else if (hasPermission(permSet, "crm", "view")) {
    items.push({
      id: "crm-pipeline",
      label: "Pipeline",
      href: "/crm/pipeline",
      icon: Kanban,
    });
  }

  if (hasPermission(permSet, "customers", "view")) {
    items.push({
      id: "customers",
      label: "Customers",
      href: "/customers",
      icon: Building2,
    });
  }

  if (hasPermission(permSet, "tasks", "view")) {
    items.push({
      id: "tasks",
      label: "Tasks",
      href: "/tasks",
      icon: CheckSquare,
    });
  } else if (hasPermission(permSet, "service", "view")) {
    items.push({
      id: "service-tickets",
      label: "Tickets",
      href: "/service/tickets",
      icon: ClipboardList,
    });
  }

  return items.slice(0, 5);
}

import Link from "next/link";
import { Shield } from "lucide-react";
import { can, requirePageAuthContext } from "@/core/auth/context";
import { listEmployees, listSystemConfigs } from "@/modules/admin/service";
import { getCrmDashboardData, listFollowUps } from "@/modules/crm/service";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { buttonVariants } from "@/components/ui/button";
import { CrmDashboardClient } from "@/components/modules/crm/crm-dashboard-client";

export default async function CrmDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ employeeId?: string; days?: string }>;
}) {
  const auth = await requirePageAuthContext();
  if (!can(auth, "crm", "view")) {
    return (
      <EmptyState
        icon={Shield}
        title="Access Restricted"
        description="You do not have permission to view the Sales CRM workspace."
      />
    );
  }

  const sp = await searchParams;
  const days = Number(sp.days) || 30;
  const employeeId = sp.employeeId || "all";

  const [metrics, employees, sources, followUps] = await Promise.all([
    getCrmDashboardData(auth, { employeeId, days }),
    listEmployees(auth.company.id),
    listSystemConfigs(auth.company.id, "lead_source"),
    listFollowUps(auth, { status: "pending" }),
  ]);

  return (
    <div>
      <PageHeader
        title="Sales CRM Overview"
        description="Live pipeline health, lead sources, follow-up adherence, and sales team activity."
        breadcrumbs={[{ label: "Home", href: "/" }, { label: "Sales CRM" }]}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link
              href="/crm/leads"
              className={buttonVariants({ variant: "secondary", size: "sm" })}
            >
              Leads Directory
            </Link>
            <Link
              href="/crm/pipeline"
              className={buttonVariants({ size: "sm" })}
            >
              Open Pipeline
            </Link>
          </div>
        }
      />

      <CrmDashboardClient
        metrics={metrics}
        currency={auth.company.currency}
        employees={employees}
        sources={sources}
        pendingFollowUps={followUps}
        selectedEmployeeId={employeeId}
        selectedDays={days}
      />
    </div>
  );
}

import { Shield } from "lucide-react";
import { can, requirePageAuthContext } from "@/core/auth/context";
import { listEmployees } from "@/modules/admin/service";
import { listFollowUps, listLeads, listOpportunities } from "@/modules/crm/service";
import { listCustomers } from "@/modules/customers/service";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { FollowUpsClient } from "@/components/modules/crm/follow-ups-client";

export default async function CrmFollowUpsPage({
  searchParams,
}: {
  searchParams: Promise<{ new?: string }>;
}) {
  const auth = await requirePageAuthContext();
  if (!can(auth, "crm", "view")) {
    return (
      <EmptyState
        icon={Shield}
        title="Access Restricted"
        description="You do not have permission to view sales follow-ups."
      />
    );
  }

  const sp = await searchParams;
  const canViewCustomers = can(auth, "customers", "view");

  const [followUps, employees, customers, leads, opportunities] =
    await Promise.all([
      listFollowUps(auth),
      listEmployees(auth.company.id),
      canViewCustomers ? listCustomers(auth) : Promise.resolve([]),
      listLeads(auth),
      listOpportunities(auth),
    ]);

  return (
    <div>
      <PageHeader
        title="Follow-ups"
        description="Pending, due-today, and overdue sales follow-ups linked to customers, leads, and deals."
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Sales CRM", href: "/crm" },
          { label: "Follow-ups" },
        ]}
      />
      <FollowUpsClient
        currentEmployeeId={auth.employee.id}
        nowIso={new Date().toISOString()}
        followUps={followUps}
        employees={employees}
        customers={customers}
        leads={leads}
        opportunities={opportunities}
        canCreate={can(auth, "crm", "create")}
        canEdit={can(auth, "crm", "edit")}
        openNewOnLoad={sp.new === "1"}
      />
    </div>
  );
}

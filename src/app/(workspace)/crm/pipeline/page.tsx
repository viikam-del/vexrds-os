import { Shield } from "lucide-react";
import { can, requirePageAuthContext } from "@/core/auth/context";
import { listEmployees, listSystemConfigs } from "@/modules/admin/service";
import { listProducts } from "@/modules/catalog/service";
import { listLeads, listOpportunities } from "@/modules/crm/service";
import { listCustomers } from "@/modules/customers/service";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { PipelineClient } from "@/components/modules/crm/pipeline-client";

export default async function CrmPipelinePage({
  searchParams,
}: {
  searchParams: Promise<{ opp?: string; new?: string; customerId?: string }>;
}) {
  const auth = await requirePageAuthContext();
  if (!can(auth, "crm", "view")) {
    return (
      <EmptyState
        icon={Shield}
        title="Access Restricted"
        description="You do not have permission to view the sales pipeline."
      />
    );
  }

  const sp = await searchParams;
  const canViewCustomers = can(auth, "customers", "view");
  const canViewCatalog = can(auth, "catalog", "view") || can(auth, "service", "view");

  const [opportunities, leads, stages, eventCategories, employees, customers, catalogProducts] =
    await Promise.all([
      listOpportunities(auth),
      listLeads(auth),
      listSystemConfigs(auth.company.id, "pipeline_stage"),
      listSystemConfigs(auth.company.id, "event_category"),
      listEmployees(auth.company.id),
      canViewCustomers ? listCustomers(auth) : Promise.resolve([]),
      canViewCatalog ? listProducts(auth) : Promise.resolve([]),
    ]);

  const activeLeads = leads.filter(
    (l) => l.status_code !== "converted" && l.status_code !== "archived"
  );
  const machineProducts = catalogProducts.filter((p) => p.product_type === "machine");

  return (
    <div>
      <PageHeader
        title="Sales Pipeline"
        description="Visual Kanban board enforcing accountable owners, next actions, and cross-team demos."
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Sales CRM", href: "/crm" },
          { label: "Pipeline" },
        ]}
      />
      <PipelineClient
        currentEmployeeId={auth.employee.id}
        currency={auth.company.currency}
        opportunities={opportunities}
        leads={activeLeads}
        stages={stages}
        eventCategories={eventCategories}
        employees={employees}
        customers={customers}
        machineProducts={machineProducts}
        catalogProducts={catalogProducts}
        canCreate={can(auth, "crm", "create")}
        canEdit={can(auth, "crm", "edit")}
        canSchedule={can(auth, "calendar", "create")}
        canOverrideConflict={can(auth, "calendar", "override_conflict")}
        canCreateHandoff={
          can(auth, "service", "create") &&
          (can(auth, "catalog", "create") || can(auth, "service", "create"))
        }
        initialOppId={sp.opp ?? ""}
        openNewOnLoad={sp.new === "1"}
        defaultCustomerId={sp.customerId ?? ""}
      />
    </div>
  );
}

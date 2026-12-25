import { Shield } from "lucide-react";
import { can, requirePageAuthContext } from "@/core/auth/context";
import { listEmployees, listSystemConfigs } from "@/modules/admin/service";
import { listLeads } from "@/modules/crm/service";
import { listCustomers } from "@/modules/customers/service";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { LeadsClient } from "@/components/modules/crm/leads-client";

export default async function CrmLeadsPage({
  searchParams,
}: {
  searchParams: Promise<{ new?: string; lead?: string }>;
}) {
  const auth = await requirePageAuthContext();
  if (!can(auth, "crm", "view")) {
    return (
      <EmptyState
        icon={Shield}
        title="Access Restricted"
        description="You do not have permission to view leads."
      />
    );
  }

  const sp = await searchParams;
  const canViewCustomers = can(auth, "customers", "view");

  const [leads, sources, customerCategories, stages, eventCategories, employees, customers] =
    await Promise.all([
      listLeads(auth),
      listSystemConfigs(auth.company.id, "lead_source"),
      listSystemConfigs(auth.company.id, "customer_category"),
      listSystemConfigs(auth.company.id, "pipeline_stage"),
      listSystemConfigs(auth.company.id, "event_category"),
      listEmployees(auth.company.id),
      canViewCustomers ? listCustomers(auth) : Promise.resolve([]),
    ]);

  return (
    <div>
      <PageHeader
        title="Leads"
        description="Capture inbound enquiries rapidly, enrich requirements, and convert qualified leads into Customer 360 & Pipeline deals."
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Sales CRM", href: "/crm" },
          { label: "Leads" },
        ]}
      />
      <LeadsClient
        currentEmployeeId={auth.employee.id}
        currency={auth.company.currency}
        leads={leads}
        sources={sources}
        customerCategories={customerCategories}
        stages={stages}
        eventCategories={eventCategories}
        employees={employees}
        customers={customers}
        canCreate={can(auth, "crm", "create")}
        canEdit={can(auth, "crm", "edit")}
        canSchedule={can(auth, "calendar", "create")}
        canOverrideConflict={can(auth, "calendar", "override_conflict")}
        openNewOnLoad={sp.new === "1"}
        initialLeadId={sp.lead ?? ""}
      />
    </div>
  );
}

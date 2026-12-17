import { Shield } from "lucide-react";
import { can, requirePageAuthContext } from "@/core/auth/context";
import { createServerSupabaseClient } from "@/core/db/server";
import { listAmcContracts } from "@/modules/amc/service";
import { listCustomers } from "@/modules/customers/service";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { AmcClient } from "@/components/modules/intelligence/amc-client";

export default async function AmcContractsPage() {
  const auth = await requirePageAuthContext();
  if (
    !can(auth, "service", "view") &&
    !can(auth, "customers", "view") &&
    !can(auth, "analytics", "view")
  ) {
    return (
      <EmptyState
        icon={Shield}
        title="Access Restricted"
        description="You do not have permission to view AMC & Preventive Maintenance contracts."
      />
    );
  }

  const supabase = await createServerSupabaseClient();
  const [contracts, customers, machinesRes] = await Promise.all([
    listAmcContracts(auth),
    can(auth, "customers", "view") ? listCustomers(auth) : Promise.resolve([]),
    supabase
      .from("machine_instances")
      .select("id, customer_id, machine_code, model_name, serial_number")
      .eq("company_id", auth.company.id)
      .is("deleted_at", null)
      .order("machine_code", { ascending: true }),
  ]);

  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <div>
      <PageHeader
        title="AMC & Preventive Maintenance Contracts"
        description="Track annual maintenance agreements, SLA response targets, PM visit allowances, and 1-click preventive ticket scheduling."
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Service", href: "/service" },
          { label: "AMC Contracts" },
        ]}
      />
      <AmcClient
        currency={auth.company.currency}
        contracts={contracts}
        customers={customers}
        machines={machinesRes.data ?? []}
        todayIso={todayIso}
        canCreate={
          can(auth, "service", "create") || can(auth, "service", "edit")
        }
        canSchedulePm={can(auth, "service", "create")}
        canCreateRenewal={can(auth, "crm", "create")}
      />
    </div>
  );
}

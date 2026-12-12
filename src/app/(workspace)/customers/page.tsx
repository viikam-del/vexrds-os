import { Shield } from "lucide-react";
import { can, requirePageAuthContext } from "@/core/auth/context";
import { listEmployees, listSystemConfigs } from "@/modules/admin/service";
import { listCustomers } from "@/modules/customers/service";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { CustomersDirectoryClient } from "@/components/modules/customers/customers-directory-client";

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ new?: string }>;
}) {
  const auth = await requirePageAuthContext();
  if (!can(auth, "customers", "view")) {
    return (
      <EmptyState
        icon={Shield}
        title="Access Restricted"
        description="You do not have permission to view the customer directory."
      />
    );
  }

  const sp = await searchParams;
  const [customers, categories, employees] = await Promise.all([
    listCustomers(auth),
    listSystemConfigs(auth.company.id, "customer_category"),
    listEmployees(auth.company.id),
  ]);

  return (
    <div>
      <PageHeader
        title="Customers"
        description="Central customer database shared across Sales, Service, Machines, and Calendar."
        breadcrumbs={[{ label: "Home", href: "/" }, { label: "Customers" }]}
      />
      <CustomersDirectoryClient
        customers={customers}
        categories={categories}
        employees={employees}
        canCreate={can(auth, "customers", "create")}
        canExport={can(auth, "customers", "export")}
        openNewOnLoad={sp.new === "1"}
      />
    </div>
  );
}

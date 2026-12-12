import { notFound } from "next/navigation";
import { Shield } from "lucide-react";
import { can, requirePageAuthContext } from "@/core/auth/context";
import { NotFoundError } from "@/core/errors/app-error";
import { listEmployees, listSystemConfigs } from "@/modules/admin/service";
import { getCustomer360 } from "@/modules/customers/service";
import { EmptyState } from "@/components/shared/empty-state";
import { Customer360Client } from "@/components/modules/customers/customer-360-client";

export default async function Customer360Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const auth = await requirePageAuthContext();
  if (!can(auth, "customers", "view")) {
    return (
      <EmptyState
        icon={Shield}
        title="Access Restricted"
        description="You do not have permission to view customer records."
      />
    );
  }

  const { id } = await params;
  const sp = await searchParams;

  let data;
  try {
    data = await getCustomer360(auth, id);
  } catch (err) {
    if (err instanceof NotFoundError) {
      notFound();
    }
    throw err;
  }

  const [categories, employees] = await Promise.all([
    listSystemConfigs(auth.company.id, "customer_category"),
    listEmployees(auth.company.id),
  ]);

  return (
    <Customer360Client
      data={data}
      categories={categories}
      employees={employees}
      canEdit={can(auth, "customers", "edit")}
      canDelete={can(auth, "customers", "delete")}
      initialTab={sp.tab ?? "overview"}
    />
  );
}

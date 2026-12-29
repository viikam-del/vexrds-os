import { redirect } from "next/navigation";
import { can, requirePageAuthContext } from "@/core/auth/context";
import { createServerSupabaseClient } from "@/core/db/server";
import { listEmployees } from "@/modules/admin/service";
import { getMachineDetail, listProducts } from "@/modules/catalog/service";
import { listCustomers } from "@/modules/customers/service";
import { MachineDetailClient } from "@/components/modules/catalog/machine-detail-client";

export default async function MachineDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const auth = await requirePageAuthContext();
  if (
    !can(auth, "catalog", "view") &&
    !can(auth, "service", "view") &&
    !can(auth, "customers", "view")
  ) {
    redirect("/?denied=catalog");
  }

  const { id } = await params;
  const supabase = await createServerSupabaseClient();

  const [detail, machineProducts, customers, employees, locationsRes] =
    await Promise.all([
      getMachineDetail(auth, id),
      listProducts(auth, { productType: "machine" }),
      can(auth, "customers", "view") ? listCustomers(auth) : Promise.resolve([]),
      listEmployees(auth.company.id),
      supabase
        .from("customer_locations")
        .select("id, customer_id, location_name, city")
        .eq("company_id", auth.company.id)
        .is("deleted_at", null)
        .order("is_primary", { ascending: false }),
    ]);

  return (
    <MachineDetailClient
      detail={detail}
      machineProducts={machineProducts}
      customers={customers.map((c) => ({
        id: c.id,
        business_name: c.business_name,
        customer_code: c.customer_code,
      }))}
      locations={
        (locationsRes.data ?? []) as Array<{
          id: string;
          customer_id: string;
          location_name: string;
          city: string;
        }>
      }
      employees={employees}
      canEdit={can(auth, "catalog", "edit") || can(auth, "service", "edit")}
      canCreateTicket={can(auth, "service", "create")}
      canExport={can(auth, "catalog", "export") || can(auth, "service", "export")}
      nowIso={new Date().toISOString()}
    />
  );
}

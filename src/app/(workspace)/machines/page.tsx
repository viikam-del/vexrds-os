import { redirect } from "next/navigation";
import { can, requirePageAuthContext } from "@/core/auth/context";
import { createServerSupabaseClient } from "@/core/db/server";
import { listEmployees } from "@/modules/admin/service";
import { listMachines, listProducts } from "@/modules/catalog/service";
import { listCustomers } from "@/modules/customers/service";
import { MachinesClient } from "@/components/modules/catalog/machines-client";

export default async function MachinesPage({
  searchParams,
}: {
  searchParams: Promise<{ new?: string; customerId?: string; productId?: string }>;
}) {
  const auth = await requirePageAuthContext();
  if (
    !can(auth, "catalog", "view") &&
    !can(auth, "service", "view") &&
    !can(auth, "customers", "view")
  ) {
    redirect("/?denied=catalog");
  }

  const sp = await searchParams;
  const supabase = await createServerSupabaseClient();

  const [machines, products, customers, employees, locationsRes] =
    await Promise.all([
      listMachines(auth, {
        customerId: sp.customerId || undefined,
        productId: sp.productId || undefined,
      }),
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
    <MachinesClient
      machines={machines}
      machineProducts={products}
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
      canCreate={can(auth, "catalog", "create") || can(auth, "service", "create")}
      canExport={can(auth, "catalog", "export") || can(auth, "service", "export")}
      initialCreateOpen={sp.new === "1"}
      initialCustomerId={sp.customerId ?? ""}
      initialProductId={sp.productId ?? ""}
      nowIso={new Date().toISOString()}
    />
  );
}

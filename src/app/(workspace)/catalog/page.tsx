import { redirect } from "next/navigation";
import { can, requirePageAuthContext } from "@/core/auth/context";
import { listSystemConfigs } from "@/modules/admin/service";
import { listProducts } from "@/modules/catalog/service";
import { CatalogClient } from "@/components/modules/catalog/catalog-client";

export default async function CatalogPage({
  searchParams,
}: {
  searchParams: Promise<{ new?: string }>;
}) {
  const auth = await requirePageAuthContext();
  if (!can(auth, "catalog", "view") && !can(auth, "service", "view")) {
    redirect("/?denied=catalog");
  }

  const sp = await searchParams;
  const [products, categories] = await Promise.all([
    listProducts(auth),
    listSystemConfigs(auth.company.id, "product_category"),
  ]);

  return (
    <CatalogClient
      products={products}
      categories={categories}
      canCreate={can(auth, "catalog", "create")}
      initialCreateOpen={sp.new === "1"}
    />
  );
}

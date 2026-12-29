import { redirect } from "next/navigation";
import { can, requirePageAuthContext } from "@/core/auth/context";
import { listSystemConfigs } from "@/modules/admin/service";
import { getProductDetail, listProducts } from "@/modules/catalog/service";
import { ProductDetailClient } from "@/components/modules/catalog/product-detail-client";

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const auth = await requirePageAuthContext();
  if (!can(auth, "catalog", "view") && !can(auth, "service", "view")) {
    redirect("/?denied=catalog");
  }

  const { id } = await params;
  const [detail, allProducts, categories] = await Promise.all([
    getProductDetail(auth, id),
    listProducts(auth),
    listSystemConfigs(auth.company.id, "product_category"),
  ]);

  return (
    <ProductDetailClient
      detail={detail}
      allProducts={allProducts}
      categories={categories}
      currency={auth.company.currency}
      canEdit={can(auth, "catalog", "edit")}
      canCreateCompat={
        can(auth, "catalog", "edit") || can(auth, "catalog", "create")
      }
      canCreateKb={
        can(auth, "catalog", "create") ||
        can(auth, "catalog", "edit") ||
        can(auth, "service", "edit")
      }
      canExport={can(auth, "catalog", "export") || can(auth, "service", "export")}
    />
  );
}

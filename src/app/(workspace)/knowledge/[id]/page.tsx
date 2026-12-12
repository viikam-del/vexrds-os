import { redirect } from "next/navigation";
import { can, requirePageAuthContext } from "@/core/auth/context";
import { listSystemConfigs } from "@/modules/admin/service";
import { getKbArticleDetail, listProducts } from "@/modules/catalog/service";
import { KbDetailClient } from "@/components/modules/catalog/kb-detail-client";

export default async function KbArticleDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const auth = await requirePageAuthContext();
  if (!can(auth, "catalog", "view") && !can(auth, "service", "view")) {
    redirect("/?denied=catalog");
  }

  const { id } = await params;
  const [detail, products, categories] = await Promise.all([
    getKbArticleDetail(auth, id),
    listProducts(auth),
    listSystemConfigs(auth.company.id, "product_category"),
  ]);

  const canEdit =
    can(auth, "catalog", "edit") ||
    (detail.article.created_by === auth.employee.id &&
      (can(auth, "catalog", "create") || can(auth, "service", "edit")));

  return (
    <KbDetailClient
      detail={detail}
      products={products}
      categories={categories}
      canEdit={canEdit}
      canDelete={can(auth, "catalog", "delete")}
    />
  );
}

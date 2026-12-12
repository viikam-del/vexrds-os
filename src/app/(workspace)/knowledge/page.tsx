import { redirect } from "next/navigation";
import { can, requirePageAuthContext } from "@/core/auth/context";
import { listSystemConfigs } from "@/modules/admin/service";
import { listKbArticles, listProducts } from "@/modules/catalog/service";
import { KnowledgeClient } from "@/components/modules/catalog/knowledge-client";

export default async function KnowledgeBasePage({
  searchParams,
}: {
  searchParams: Promise<{ new?: string; productId?: string; q?: string }>;
}) {
  const auth = await requirePageAuthContext();
  if (!can(auth, "catalog", "view") && !can(auth, "service", "view")) {
    redirect("/?denied=catalog");
  }

  const sp = await searchParams;
  const [articles, products, categories] = await Promise.all([
    listKbArticles(auth),
    listProducts(auth),
    listSystemConfigs(auth.company.id, "product_category"),
  ]);

  return (
    <KnowledgeClient
      articles={articles}
      products={products}
      categories={categories}
      canCreate={
        can(auth, "catalog", "create") ||
        can(auth, "catalog", "edit") ||
        can(auth, "service", "edit")
      }
      initialCreateOpen={sp.new === "1"}
      initialProductId={sp.productId ?? ""}
      initialQuery={sp.q ?? ""}
    />
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  BookOpen,
  Film,
  Plus,
  Search,
} from "lucide-react";
import type { SystemConfigRow } from "@/core/db/types";
import {
  createKbArticleAction,
  updateKbArticleAction,
} from "@/modules/catalog/actions";
import { KB_ARTICLE_TYPE_OPTIONS } from "@/modules/catalog/schemas";
import type { KbArticleView, ProductListItem } from "@/modules/catalog/service";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { formatDate } from "@/lib/utils";

interface Props {
  articles: KbArticleView[];
  products: ProductListItem[];
  categories: SystemConfigRow[];
  canCreate: boolean;
  initialCreateOpen?: boolean;
  initialProductId?: string;
  initialQuery?: string;
}

export function KnowledgeClient({
  articles,
  products,
  categories,
  canCreate,
  initialCreateOpen = false,
  initialProductId = "",
  initialQuery = "",
}: Props) {
  const router = useRouter();
  const [search, setSearch] = React.useState(initialQuery);
  const [typeFilter, setTypeFilter] = React.useState("all");
  const [categoryFilter, setCategoryFilter] = React.useState("all");
  const [productFilter, setProductFilter] = React.useState(
    initialProductId || "all"
  );
  const [createOpen, setCreateOpen] = React.useState(initialCreateOpen);

  const categoryLabel = React.useCallback(
    (code: string | null) =>
      code ? categories.find((c) => c.code === code)?.label ?? code : "General",
    [categories]
  );

  const filtered = React.useMemo(() => {
    return articles.filter((a) => {
      if (typeFilter !== "all" && a.article_type !== typeFilter) return false;
      if (
        categoryFilter !== "all" &&
        a.product_category_code !== categoryFilter
      ) {
        return false;
      }
      if (productFilter !== "all" && a.product_id !== productFilter) {
        return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hit =
          a.title.toLowerCase().includes(q) ||
          a.article_code.toLowerCase().includes(q) ||
          (a.error_code ?? "").toLowerCase().includes(q) ||
          (a.brand ?? "").toLowerCase().includes(q) ||
          (a.problem_category ?? "").toLowerCase().includes(q) ||
          (a.technical_topic ?? "").toLowerCase().includes(q) ||
          (a.summary ?? "").toLowerCase().includes(q) ||
          a.tags.some((t) => t.toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });
  }, [articles, typeFilter, categoryFilter, productFilter, search]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Technical Knowledge Base"
        description="Searchable repository for machine manuals, installation guides, error-code references, troubleshooting SOPs, brochures, and videos."
        actions={
          canCreate ? (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-3.5 w-3.5" />
              Add Knowledge Article
            </Button>
          ) : undefined
        }
      />

      <Card>
        <CardContent className="grid gap-3 md:grid-cols-4">
          <div className="relative md:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-text-muted" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, error code (e.g. E-04), brand, topic, or tag..."
              className="pl-9"
            />
          </div>
          <Select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
          >
            <option value="all">All Document Types</option>
            {KB_ARTICLE_TYPE_OPTIONS.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </Select>
          <Select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="all">All Product Categories</option>
            {categories.map((c) => (
              <option key={c.code} value={c.code}>
                {c.label}
              </option>
            ))}
          </Select>
          <div className="md:col-span-2">
            <Select
              value={productFilter}
              onChange={(e) => setProductFilter(e.target.value)}
            >
              <option value="all">All Printer / Product Models</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.sku} · {p.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex items-center text-xs text-text-muted md:col-span-2">
            Showing {filtered.length} of {articles.length} technical documents
          </div>
        </CardContent>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No knowledge articles match"
          description="Upload machine manuals, error-code troubleshooting notes, installation checklists, and SOPs for your team."
          action={
            canCreate ? (
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                <Plus className="h-3.5 w-3.5" />
                Add Knowledge Article
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((a) => (
            <Link key={a.id} href={`/knowledge/${a.id}`} className="group">
              <Card className="h-full transition-colors group-hover:border-border-strong">
                <CardContent className="flex h-full flex-col justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-medium text-text-muted">
                        {a.article_code}
                      </span>
                      <Badge tone="blue">
                        {a.article_type.replace(/_/g, " ")}
                      </Badge>
                    </div>
                    <h3 className="mt-1.5 text-sm font-semibold text-text-primary group-hover:text-brand-accent">
                      {a.title}
                    </h3>
                    {a.summary ? (
                      <p className="mt-1.5 line-clamp-2 text-xs text-text-secondary">
                        {a.summary}
                      </p>
                    ) : null}
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {a.error_code ? (
                        <Badge tone="amber">
                          <AlertCircle className="mr-1 h-3 w-3" />
                          {a.error_code}
                        </Badge>
                      ) : null}
                      {a.video_url ? (
                        <Badge tone="indigo">
                          <Film className="mr-1 h-3 w-3" />
                          Video
                        </Badge>
                      ) : null}
                      {a.brand ? <Badge tone="slate">{a.brand}</Badge> : null}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-default pt-2.5 text-[11px] text-text-muted">
                    <span>
                      {a.product?.name ?? categoryLabel(a.product_category_code)}
                    </span>
                    <span>
                      Updated {formatDate(a.updated_at)}
                    </span>
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}

      <KbArticleFormDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        products={products}
        categories={categories}
        initialProductId={initialProductId}
        onSaved={(id) => {
          setCreateOpen(false);
          router.push(`/knowledge/${id}`);
          router.refresh();
        }}
      />
    </div>
  );
}

export function KbArticleFormDialog({
  open,
  onClose,
  products,
  categories,
  initialProductId = "",
  initialArticle,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  products: ProductListItem[];
  categories: SystemConfigRow[];
  initialProductId?: string;
  initialArticle?: KbArticleView | null;
  onSaved: (id: string) => void;
}) {
  const [title, setTitle] = React.useState(initialArticle?.title ?? "");
  const [articleType, setArticleType] = React.useState<string>(
    initialArticle?.article_type ?? "troubleshooting"
  );
  const [productCategoryCode, setProductCategoryCode] = React.useState(
    initialArticle?.product_category_code ?? ""
  );
  const [brand, setBrand] = React.useState(initialArticle?.brand ?? "");
  const [productId, setProductId] = React.useState(
    initialArticle?.product_id ?? initialProductId
  );
  const [problemCategory, setProblemCategory] = React.useState(
    initialArticle?.problem_category ?? ""
  );
  const [errorCode, setErrorCode] = React.useState(
    initialArticle?.error_code ?? ""
  );
  const [technicalTopic, setTechnicalTopic] = React.useState(
    initialArticle?.technical_topic ?? ""
  );
  const [summary, setSummary] = React.useState(initialArticle?.summary ?? "");
  const [contentMarkdown, setContentMarkdown] = React.useState(
    initialArticle?.content_markdown ?? ""
  );
  const [videoUrl, setVideoUrl] = React.useState(initialArticle?.video_url ?? "");
  const [tagsText, setTagsText] = React.useState(
    (initialArticle?.tags ?? []).join(", ")
  );
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);

    const tags = tagsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const payload = {
      ...(initialArticle ? { id: initialArticle.id } : {}),
      title,
      articleType,
      productCategoryCode,
      brand,
      productId: productId || null,
      problemCategory,
      errorCode,
      technicalTopic,
      summary,
      contentMarkdown,
      videoUrl,
      tags,
    };

    const res = initialArticle
      ? await updateKbArticleAction(payload)
      : await createKbArticleAction(payload);

    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onSaved(res.data.id);
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={
        initialArticle
          ? `Edit ${initialArticle.article_code}`
          : "Publish Knowledge Article / Technical Document"
      }
      description="Share manuals, error-code resolutions, SOPs, and field notes. Upload PDFs after saving."
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label className="mb-1 block text-xs font-medium text-text-secondary">
            Title *
          </label>
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Epson i3200 White Ink Capping Station Flush SOP"
            required
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Document Type
            </label>
            <Select
              value={articleType}
              onChange={(e) => setArticleType(e.target.value)}
            >
              {KB_ARTICLE_TYPE_OPTIONS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Product Category
            </label>
            <Select
              value={productCategoryCode}
              onChange={(e) => setProductCategoryCode(e.target.value)}
            >
              <option value="">All / General</option>
              {categories.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Specific Model
            </label>
            <Select
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
            >
              <option value="">Multiple / General</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.sku} · {p.name}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Brand
            </label>
            <Input
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="e.g. Epson / Mimaki"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Error Code
            </label>
            <Input
              value={errorCode}
              onChange={(e) => setErrorCode(e.target.value)}
              placeholder="e.g. ERR-014"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Problem Category
            </label>
            <Input
              value={problemCategory}
              onChange={(e) => setProblemCategory(e.target.value)}
              placeholder="e.g. Printhead / Ink Flow"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Technical Topic
            </label>
            <Input
              value={technicalTopic}
              onChange={(e) => setTechnicalTopic(e.target.value)}
              placeholder="e.g. Calibration"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-text-secondary">
            Summary
          </label>
          <Input
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="One-line overview for quick search results"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-text-secondary">
            Procedure / Technical Content
          </label>
          <Textarea
            rows={6}
            value={contentMarkdown}
            onChange={(e) => setContentMarkdown(e.target.value)}
            placeholder="Step-by-step installation, troubleshooting, voltage tolerances, or SOP..."
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Video Link (Optional)
            </label>
            <Input
              value={videoUrl}
              onChange={(e) => setVideoUrl(e.target.value)}
              placeholder="https://..."
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Tags (comma-separated)
            </label>
            <Input
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="dtf, printhead, damper, flushing"
            />
          </div>
        </div>

        {error ? (
          <p className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/50 dark:text-red-300">
            {error}
          </p>
        ) : null}

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving
              ? "Saving..."
              : initialArticle
                ? "Save Changes"
                : "Publish Article"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

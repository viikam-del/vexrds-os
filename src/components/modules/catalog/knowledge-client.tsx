"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  BookOpen,
  FileText,
  Film,
  Image as ImageIcon,
  Link2,
  MessageCircle,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type { KbMediaLink, SystemConfigRow } from "@/core/db/types";
import {
  createKbArticleAction,
  createKbShareLinkAction,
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
import {
  FormAlert,
  FormField,
  FormFooter,
  FormSection,
} from "@/components/ui/form-layout";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import {
  formatFileBytes,
  KB_MEDIA_ACCEPT,
  uploadEntityAttachmentFile,
} from "@/lib/attachment-upload";
import { KB_SOP_TEMPLATE } from "@/lib/form-presets";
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
  const { toast } = useToast();
  const [search, setSearch] = React.useState(initialQuery);
  const [typeFilter, setTypeFilter] = React.useState("all");
  const [categoryFilter, setCategoryFilter] = React.useState("all");
  const [productFilter, setProductFilter] = React.useState(
    initialProductId || "all"
  );
  const [createOpen, setCreateOpen] = React.useState(initialCreateOpen);
  const [sharingId, setSharingId] = React.useState<string | null>(null);

  async function handleCardShareWhatsApp(articleId: string) {
    setSharingId(articleId);
    const res = await createKbShareLinkAction({ articleId });
    setSharingId(null);
    if (!res.ok) {
      toast({
        tone: "error",
        title: "Share link failed",
        description: res.error,
      });
      return;
    }
    window.open(res.data.whatsappUrl, "_blank", "noopener,noreferrer");
  }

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
            aria-label="Filter by product category"
          >
            <option value="all">All Categories</option>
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
          {filtered.map((a) => {
            const counts = a.media_counts;
            const driveCount = (a.media_links?.length ?? 0) + (a.video_url ? 1 : 0);
            return (
              <Card
                key={a.id}
                className="flex h-full flex-col justify-between transition-colors hover:border-border-strong"
              >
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
                    <Link href={`/knowledge/${a.id}`} className="group block">
                      <h3 className="mt-1.5 text-sm font-semibold text-text-primary group-hover:text-brand-accent">
                        {a.title}
                      </h3>
                    </Link>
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
                      {counts && counts.pdfs > 0 ? (
                        <Badge tone="slate">
                          <FileText className="mr-1 h-3 w-3" />
                          {counts.pdfs} PDF{counts.pdfs > 1 ? "s" : ""}
                        </Badge>
                      ) : null}
                      {counts && counts.images > 0 ? (
                        <Badge tone="slate">
                          <ImageIcon className="mr-1 h-3 w-3" />
                          {counts.images} Photo{counts.images > 1 ? "s" : ""}
                        </Badge>
                      ) : null}
                      {counts && counts.videos > 0 ? (
                        <Badge tone="indigo">
                          <Film className="mr-1 h-3 w-3" />
                          {counts.videos} Video{counts.videos > 1 ? "s" : ""}
                        </Badge>
                      ) : null}
                      {driveCount > 0 ? (
                        <Badge tone="indigo">
                          <Link2 className="mr-1 h-3 w-3" />
                          {driveCount} Link{driveCount > 1 ? "s" : ""}
                        </Badge>
                      ) : null}
                      {a.brand ? <Badge tone="slate">{a.brand}</Badge> : null}
                    </div>
                  </div>
                  <div className="space-y-2 border-t border-border-default pt-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-text-muted">
                      <span>
                        {a.product?.name ?? categoryLabel(a.product_category_code)}
                      </span>
                      <span>Updated {formatDate(a.updated_at)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/knowledge/${a.id}`}
                        className="inline-flex min-h-8 flex-1 items-center justify-center rounded-md border border-border-default bg-surface px-2.5 text-xs font-medium text-text-primary hover:bg-subtle"
                      >
                        Open Media &amp; Details
                      </Link>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        className="min-h-8 text-xs text-emerald-700 dark:text-emerald-300"
                        disabled={sharingId === a.id}
                        onClick={() => handleCardShareWhatsApp(a.id)}
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        {sharingId === a.id ? "..." : "WhatsApp"}
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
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
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const [title, setTitle] = React.useState(initialArticle?.title ?? "");
  const [articleType, setArticleType] = React.useState<string>(
    initialArticle?.article_type ?? "brochure"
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
  const [mediaLinks, setMediaLinks] = React.useState<KbMediaLink[]>(
    initialArticle?.media_links ?? []
  );
  const [queuedFiles, setQueuedFiles] = React.useState<File[]>([]);
  const [tagsText, setTagsText] = React.useState(
    (initialArticle?.tags ?? []).join(", ")
  );
  const [saving, setSaving] = React.useState(false);
  const [uploadStatus, setUploadStatus] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  function handleQueueFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? []);
    if (picked.length === 0) return;

    const tooLarge = picked.find((f) => f.size > 50 * 1024 * 1024);
    if (tooLarge) {
      setError(
        `"${tooLarge.name}" exceeds the 50 MB direct upload limit. Upload large videos to Google Drive and paste the link below.`
      );
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    setError(null);
    setQueuedFiles((prev) => [...prev, ...picked]);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function addMediaLinkPreset(label: string, kind: KbMediaLink["kind"]) {
    setMediaLinks((prev) => [...prev, { label, url: "", kind }]);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setUploadStatus(null);
    setError(null);

    const tags = tagsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const cleanLinks = mediaLinks
      .map((l) => ({
        label: l.label.trim(),
        url: l.url.trim(),
        kind: l.kind,
      }))
      .filter((l) => l.label && l.url);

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
      mediaLinks: cleanLinks,
      tags,
    };

    const res = initialArticle
      ? await updateKbArticleAction(payload)
      : await createKbArticleAction(payload);

    if (!res.ok) {
      setSaving(false);
      setError(res.error);
      return;
    }

    const articleId = res.data.id;
    if (queuedFiles.length > 0) {
      try {
        for (let i = 0; i < queuedFiles.length; i += 1) {
          const f = queuedFiles[i];
          setUploadStatus(
            `Uploading ${i + 1} of ${queuedFiles.length}: ${f.name}`
          );
          await uploadEntityAttachmentFile({
            entityType: "kb_document",
            entityId: articleId,
            file: f,
            bucketName: "knowledge-base",
          });
        }
      } catch (err) {
        setSaving(false);
        setUploadStatus(null);
        setError(
          err instanceof Error
            ? `Saved article, but file upload failed: ${err.message}`
            : "Saved article, but file upload failed."
        );
        return;
      }
    }

    setSaving(false);
    setUploadStatus(null);
    setQueuedFiles([]);
    onSaved(articleId);
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={
        initialArticle
          ? `Edit ${initialArticle.article_code}`
          : "Add Brochure, Machine Media or Technical Document"
      }
      description="Upload PDFs, machine pictures, and videos (up to 50 MB each), or link Google Drive files for one-tap download and WhatsApp sharing."
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <FormAlert message={error} />

        <FormSection title="1. Article & Product Classification">
          <FormField label="Title" required>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., DTF Pro 60cm Brochure, Sample Photos & Demo Video"
              required
            />
          </FormField>

          <div className="grid gap-3 sm:grid-cols-3">
            <FormField label="Document Type">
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
            </FormField>
            <FormField label="Product Category">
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
            </FormField>
            <FormField label="Specific Model">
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
            </FormField>
          </div>
        </FormSection>

        <FormSection title="2. Brochures, Pictures, Videos & Google Drive Links">
          <div className="space-y-2 rounded-lg border border-dashed border-border-strong bg-canvas p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-text-primary">
                  Direct Media Upload (PDFs, Images, MP4/MOV/WebM up to 50 MB)
                </p>
                <p className="text-[11px] text-text-muted">
                  Stored safely for inline preview, download, and WhatsApp sharing.
                </p>
              </div>
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={KB_MEDIA_ACCEPT}
                  multiple
                  className="hidden"
                  onChange={handleQueueFiles}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload className="h-3.5 w-3.5" />
                  Select Files
                </Button>
              </div>
            </div>

            {queuedFiles.length > 0 ? (
              <div className="space-y-1.5 pt-1">
                {queuedFiles.map((f, idx) => (
                  <div
                    key={`${f.name}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded border border-border-default bg-surface px-2.5 py-1.5 text-xs"
                  >
                    <span className="truncate font-medium text-text-primary">
                      {f.name}
                    </span>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-text-muted">
                        {formatFileBytes(f.size)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setQueuedFiles((prev) =>
                            prev.filter((_, i) => i !== idx)
                          )
                        }
                        className="rounded p-0.5 text-text-muted hover:text-red-600 cursor-pointer"
                        aria-label={`Remove ${f.name}`}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          <FormField
            label="Primary Google Drive / Video Link (Optional)"
            hint="Use this or the links below for large videos (> 50 MB) or shared Google Drive folders."
          >
            <Input
              value={videoUrl}
              onChange={(e) => setVideoUrl(e.target.value)}
              placeholder="https://drive.google.com/... or https://youtu.be/..."
            />
          </FormField>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-text-primary">
                Additional Google Drive / External Links
              </span>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    addMediaLinkPreset("Brochure PDF (Google Drive)", "google_drive")
                  }
                  className="rounded-full border border-border-default bg-surface px-2.5 py-0.5 text-[11px] text-text-secondary hover:bg-subtle cursor-pointer"
                >
                  + Drive Brochure
                </button>
                <button
                  type="button"
                  onClick={() =>
                    addMediaLinkPreset("Machine Photos Folder", "google_drive")
                  }
                  className="rounded-full border border-border-default bg-surface px-2.5 py-0.5 text-[11px] text-text-secondary hover:bg-subtle cursor-pointer"
                >
                  + Photos Folder
                </button>
                <button
                  type="button"
                  onClick={() => addMediaLinkPreset("Demo Video", "video")}
                  className="rounded-full border border-border-default bg-surface px-2.5 py-0.5 text-[11px] text-text-secondary hover:bg-subtle cursor-pointer"
                >
                  + Video Link
                </button>
              </div>
            </div>

            {mediaLinks.map((link, idx) => (
              <div
                key={idx}
                className="grid gap-2 rounded-md border border-border-default bg-canvas p-2.5 sm:grid-cols-12"
              >
                <Select
                  value={link.kind}
                  onChange={(e) => {
                    const kind = e.target.value as KbMediaLink["kind"];
                    setMediaLinks((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, kind } : item))
                    );
                  }}
                  className="sm:col-span-3"
                >
                  <option value="google_drive">Google Drive</option>
                  <option value="video">Video</option>
                  <option value="brochure">Brochure</option>
                  <option value="other">Other Link</option>
                </Select>
                <Input
                  value={link.label}
                  onChange={(e) =>
                    setMediaLinks((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, label: e.target.value } : item
                      )
                    )
                  }
                  placeholder="Label (e.g. Spec Sheet)"
                  className="sm:col-span-4"
                />
                <div className="flex gap-1.5 sm:col-span-5">
                  <Input
                    value={link.url}
                    onChange={(e) =>
                      setMediaLinks((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, url: e.target.value } : item
                        )
                      )
                    }
                    placeholder="https://drive.google.com/..."
                  />
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    onClick={() =>
                      setMediaLinks((prev) => prev.filter((_, i) => i !== idx))
                    }
                    aria-label="Remove link"
                  >
                    <Trash2 className="h-4 w-4 text-red-600" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </FormSection>

        <FormSection title="3. Search Index & Technical Notes">
          <div className="grid gap-3 sm:grid-cols-4">
            <FormField label="Brand">
              <Input
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="e.g., Epson / Mimaki"
              />
            </FormField>
            <FormField label="Error Code">
              <Input
                value={errorCode}
                onChange={(e) => setErrorCode(e.target.value)}
                placeholder="e.g., ERR-014"
              />
            </FormField>
            <FormField label="Problem Category">
              <Input
                value={problemCategory}
                onChange={(e) => setProblemCategory(e.target.value)}
                placeholder="e.g., Printhead / Spec"
              />
            </FormField>
            <FormField label="Technical Topic">
              <Input
                value={technicalTopic}
                onChange={(e) => setTechnicalTopic(e.target.value)}
                placeholder="e.g., Brochure / Calibration"
              />
            </FormField>
          </div>
          <FormField label="One-Line Search Summary">
            <Input
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Brief highlight shown to team & customers when shared"
            />
          </FormField>

          <div className="flex items-center justify-between pt-1">
            <span className="text-xs font-medium text-text-primary">
              Specifications / Procedure Notes (Optional)
            </span>
            <button
              type="button"
              onClick={() =>
                setContentMarkdown((prev) =>
                  prev.trim()
                    ? `${prev.trim()}\n\n${KB_SOP_TEMPLATE}`
                    : KB_SOP_TEMPLATE
                )
              }
              className="min-h-8 rounded border border-border-default bg-surface px-2.5 py-1 text-[11px] font-medium text-brand-accent hover:bg-subtle cursor-pointer"
            >
              + Insert Troubleshooting SOP Template
            </button>
          </div>
          <Textarea
            rows={4}
            value={contentMarkdown}
            onChange={(e) => setContentMarkdown(e.target.value)}
            placeholder="Key machine highlights, dimensions, power requirements, or step-by-step SOP..."
          />
          <FormField label="Tags (comma-separated)">
            <Input
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="dtf, brochure, demo, spec-sheet"
            />
          </FormField>
        </FormSection>

        <FormFooter
          onCancel={onClose}
          saving={saving}
          submitLabel={
            uploadStatus
              ? uploadStatus
              : initialArticle
                ? "Save Changes"
                : "Publish & Upload"
          }
        />
      </form>
    </Dialog>
  );
}

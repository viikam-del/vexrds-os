"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Archive,
  Copy,
  Edit3,
  ExternalLink,
  Film,
  FolderOpen,
  Link2,
  MessageCircle,
} from "lucide-react";
import type { AttachmentRow, SystemConfigRow } from "@/core/db/types";
import type { CommentWithAuthor } from "@/core/comments/comments-service";
import {
  archiveKbArticleAction,
  createKbShareLinkAction,
} from "@/modules/catalog/actions";
import type { KbArticleView, ProductListItem } from "@/modules/catalog/service";
import { PageHeader } from "@/components/shared/page-header";
import {
  AttachmentsPanel,
  type AttachmentItem,
} from "@/components/shared/attachments-panel";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MarkdownContent } from "@/components/shared/markdown-content";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import {
  buildWhatsAppUrl,
  KB_MEDIA_ACCEPT,
  shareMediaViaWhatsApp,
} from "@/lib/attachment-upload";
import { KbArticleFormDialog } from "./knowledge-client";
import { formatDateTime } from "@/lib/utils";

interface Props {
  detail: {
    article: KbArticleView;
    attachments: Array<
      AttachmentRow & { signedUrl: string | null; downloadUrl?: string | null }
    >;
    comments: CommentWithAuthor[];
  };
  products: ProductListItem[];
  categories: SystemConfigRow[];
  canEdit: boolean;
  canDelete: boolean;
}

export function KbDetailClient({
  detail,
  products,
  categories,
  canEdit,
  canDelete,
}: Props) {
  const router = useRouter();
  const { toast } = useToast();
  const { article, attachments } = detail;
  const [editOpen, setEditOpen] = React.useState(false);
  const [archiveOpen, setArchiveOpen] = React.useState(false);
  const [archiving, setArchiving] = React.useState(false);
  const [sharingPack, setSharingPack] = React.useState(false);
  const [sharingFileId, setSharingFileId] = React.useState<string | null>(null);
  const [cachedShareUrl, setCachedShareUrl] = React.useState<string | null>(null);
  const [copiedShare, setCopiedShare] = React.useState(false);

  const mediaLinks = article.media_links ?? [];

  const categoryLabel = article.product_category_code
    ? categories.find((c) => c.code === article.product_category_code)?.label ??
      article.product_category_code
    : "General";

  async function ensureShareLink() {
    if (cachedShareUrl) {
      return {
        shareUrl: cachedShareUrl,
        whatsappUrl: buildWhatsAppUrl(
          `Hello, please find machine details, brochure & media for *${article.title}* here:\n${cachedShareUrl}`
        ),
      };
    }
    const res = await createKbShareLinkAction({ articleId: article.id });
    if (!res.ok) {
      toast({
        tone: "error",
        title: "Share link failed",
        description: res.error,
      });
      return null;
    }
    setCachedShareUrl(res.data.shareUrl);
    return res.data;
  }

  async function handleSharePackWhatsApp() {
    setSharingPack(true);
    const data = await ensureShareLink();
    setSharingPack(false);
    if (!data) return;
    window.open(data.whatsappUrl, "_blank", "noopener,noreferrer");
  }

  async function handleCopyShareLink() {
    setSharingPack(true);
    const data = await ensureShareLink();
    setSharingPack(false);
    if (!data) return;
    try {
      await navigator.clipboard.writeText(data.shareUrl);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2000);
      toast({
        tone: "success",
        title: "Customer link copied",
        description: "Anyone with this link can view & download brochures, photos & videos.",
      });
    } catch {
      toast({
        tone: "info",
        title: "Share link ready",
        description: data.shareUrl,
      });
    }
  }

  async function handleShareSingleFile(file: AttachmentItem) {
    if (!file.signedUrl) return;
    setSharingFileId(file.id);
    const shareData = await ensureShareLink();
    const fallbackText = shareData
      ? `Hello, please find *${file.file_name}* (${article.title}) here:\n${shareData.shareUrl}`
      : `${article.title} — ${file.file_name}`;

    const mode = await shareMediaViaWhatsApp({
      fileName: file.file_name,
      signedUrl: file.signedUrl,
      mimeType: file.mime_type,
      title: `${article.title} · ${file.file_name}`,
      fallbackText,
    });
    setSharingFileId(null);

    if (mode === "native_file") {
      toast({
        tone: "success",
        title: "Shared file",
        description: `${file.file_name} sent to your share sheet.`,
      });
    }
  }

  async function handleArchive() {
    setArchiving(true);
    const res = await archiveKbArticleAction(article.id);
    setArchiving(false);
    if (res.ok) {
      router.push("/knowledge");
      router.refresh();
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={article.title}
        description={`${article.article_code} · ${article.article_type.replace(
          /_/g,
          " "
        )} · Category: ${categoryLabel}`}
        breadcrumbs={[
          { label: "Knowledge Base", href: "/knowledge" },
          { label: article.article_code },
        ]}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="accent"
              disabled={sharingPack}
              onClick={handleSharePackWhatsApp}
            >
              <MessageCircle className="h-3.5 w-3.5" />
              {sharingPack ? "Preparing..." : "Share on WhatsApp"}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={sharingPack}
              onClick={handleCopyShareLink}
            >
              <Copy className="h-3.5 w-3.5" />
              {copiedShare ? "Copied Link!" : "Copy Share Link"}
            </Button>
            {canEdit ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setEditOpen(true)}
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit Article
              </Button>
            ) : null}
            {canDelete ? (
              <Button
                size="sm"
                variant="danger"
                onClick={() => setArchiveOpen(true)}
              >
                <Archive className="h-3.5 w-3.5" />
                Archive
              </Button>
            ) : null}
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Documentation &amp; Overview</CardTitle>
              <div className="flex flex-wrap gap-1.5">
                {article.error_code ? (
                  <Badge tone="amber">
                    <AlertCircle className="mr-1 h-3 w-3" />
                    Error: {article.error_code}
                  </Badge>
                ) : null}
                {article.problem_category ? (
                  <Badge tone="slate">{article.problem_category}</Badge>
                ) : null}
                {article.technical_topic ? (
                  <Badge tone="blue">{article.technical_topic}</Badge>
                ) : null}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {article.summary ? (
                <p className="rounded-md bg-subtle/60 p-3 text-sm font-medium text-text-primary">
                  {article.summary}
                </p>
              ) : null}

              {article.video_url || mediaLinks.length > 0 ? (
                <div className="space-y-2 rounded-lg border border-border-default bg-canvas p-3">
                  <p className="text-xs font-semibold text-text-primary">
                    Google Drive &amp; Video Links
                  </p>
                  <div className="space-y-2">
                    {article.video_url ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border-default bg-surface px-3 py-2">
                        <div className="flex min-w-0 items-center gap-2 text-xs font-medium text-text-primary">
                          <Film className="h-4 w-4 shrink-0 text-brand-accent" />
                          <span className="truncate">
                            Primary Video / Drive Link
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <a
                            href={article.video_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-border-default px-2.5 text-xs font-medium text-text-primary hover:bg-subtle"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            Open
                          </a>
                          <a
                            href={buildWhatsAppUrl(
                              `${article.title}\n${article.video_url}`
                            )}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-border-default px-2.5 text-xs font-medium text-emerald-700 hover:bg-subtle dark:text-emerald-300"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            WhatsApp
                          </a>
                        </div>
                      </div>
                    ) : null}

                    {mediaLinks.map((link, idx) => (
                      <div
                        key={`${link.url}-${idx}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border-default bg-surface px-3 py-2"
                      >
                        <div className="flex min-w-0 items-center gap-2 text-xs font-medium text-text-primary">
                          {link.kind === "google_drive" ? (
                            <FolderOpen className="h-4 w-4 shrink-0 text-amber-600" />
                          ) : link.kind === "video" ? (
                            <Film className="h-4 w-4 shrink-0 text-indigo-600" />
                          ) : (
                            <Link2 className="h-4 w-4 shrink-0 text-brand-accent" />
                          )}
                          <span className="truncate">{link.label}</span>
                          <Badge tone="slate" className="text-[10px]">
                            {link.kind === "google_drive" ? "Google Drive" : link.kind}
                          </Badge>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <a
                            href={link.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-border-default px-2.5 text-xs font-medium text-text-primary hover:bg-subtle"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            Open
                          </a>
                          <a
                            href={buildWhatsAppUrl(
                              `${article.title} — ${link.label}\n${link.url}`
                            )}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-border-default px-2.5 text-xs font-medium text-emerald-700 hover:bg-subtle dark:text-emerald-300"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            WhatsApp
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {article.content_markdown ? (
                <MarkdownContent content={article.content_markdown} />
              ) : (
                <p className="text-sm leading-relaxed text-text-secondary">
                  No inline markdown body recorded — view or share the brochures,
                  photos, videos, and Drive links below.
                </p>
              )}

              {article.tags.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 border-t border-border-default pt-3">
                  {article.tags.map((t) => (
                    <Badge key={t} tone="slate">
                      #{t}
                    </Badge>
                  ))}
                </div>
              ) : null}
            </CardContent>
          </Card>

          <AttachmentsPanel
            entityType="kb_document"
            entityId={article.id}
            attachments={attachments}
            canUpload={canEdit}
            canDelete={canEdit}
            bucketName="knowledge-base"
            accept={KB_MEDIA_ACCEPT}
            multiple
            title="Brochures, Machine Pictures & Videos"
            description="Upload PDFs, machine photos, and videos (up to 50 MB each) to preview, download, or send on WhatsApp."
            emptyTitle="No brochures, photos, or videos uploaded yet"
            emptyDescription="Upload machine brochures (PDF), product images, or demo/service videos for instant download and WhatsApp sharing."
            showMediaGallery
            onShareFile={handleShareSingleFile}
            sharingFileId={sharingFileId}
          />
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Document Classification</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div>
                <p className="text-text-muted">Article Code</p>
                <p className="font-mono font-semibold text-text-primary">
                  {article.article_code}
                </p>
              </div>
              <div>
                <p className="text-text-muted">Product Category</p>
                <p className="font-medium text-text-primary">{categoryLabel}</p>
              </div>
              <div>
                <p className="text-text-muted">Brand</p>
                <p className="font-medium text-text-primary">
                  {article.brand || "All brands"}
                </p>
              </div>
              <div>
                <p className="text-text-muted">Linked Machine / Product Model</p>
                {article.product ? (
                  <Link
                    href={`/catalog/${article.product.id}`}
                    className="font-semibold text-brand-accent hover:underline"
                  >
                    {article.product.sku} · {article.product.name}
                  </Link>
                ) : (
                  <p className="text-text-secondary">General reference</p>
                )}
              </div>
              <div>
                <p className="text-text-muted">Author</p>
                <p className="font-medium text-text-primary">
                  {article.author?.full_name ?? "Team"}
                </p>
              </div>
              <div>
                <p className="text-text-muted">Last Updated</p>
                <p className="text-text-secondary">
                  {formatDateTime(article.updated_at)}
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      <KbArticleFormDialog
        open={editOpen}
        onClose={() => setEditOpen(false)}
        products={products}
        categories={categories}
        initialArticle={article}
        onSaved={() => {
          setEditOpen(false);
          router.refresh();
        }}
      />

      <ConfirmDialog
        open={archiveOpen}
        onClose={() => setArchiveOpen(false)}
        onConfirm={handleArchive}
        loading={archiving}
        title="Archive Knowledge Article?"
        description="Archived technical documents are hidden from search and active reference lists."
        confirmLabel="Archive"
      />
    </div>
  );
}

"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Archive,
  Edit3,
  ExternalLink,
  Film,
} from "lucide-react";
import type { AttachmentRow, SystemConfigRow } from "@/core/db/types";
import type { CommentWithAuthor } from "@/core/comments/comments-service";
import { archiveKbArticleAction } from "@/modules/catalog/actions";
import type { KbArticleView, ProductListItem } from "@/modules/catalog/service";
import { PageHeader } from "@/components/shared/page-header";
import { AttachmentsPanel } from "@/components/shared/attachments-panel";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { KbArticleFormDialog } from "./knowledge-client";
import { formatDateTime } from "@/lib/utils";

interface Props {
  detail: {
    article: KbArticleView;
    attachments: Array<AttachmentRow & { signedUrl: string | null }>;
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
  const { article, attachments } = detail;
  const [editOpen, setEditOpen] = React.useState(false);
  const [archiveOpen, setArchiveOpen] = React.useState(false);
  const [archiving, setArchiving] = React.useState(false);

  const categoryLabel = article.product_category_code
    ? categories.find((c) => c.code === article.product_category_code)?.label ??
      article.product_category_code
    : "General";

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
              <CardTitle>Technical Documentation</CardTitle>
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

              {article.video_url ? (
                <a
                  href={article.video_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-md border border-border-default bg-canvas px-3 py-2 text-xs font-medium text-brand-accent hover:bg-subtle"
                >
                  <Film className="h-4 w-4" />
                  Open Linked Training / Troubleshooting Video
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              ) : null}

              <div className="whitespace-pre-wrap text-sm leading-relaxed text-text-secondary">
                {article.content_markdown ||
                  "No inline markdown body recorded — check attached technical PDFs and manuals below."}
              </div>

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

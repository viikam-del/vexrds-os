"use client";

import * as React from "react";
import {
  Download,
  ExternalLink,
  FileText,
  Film,
  Image as ImageIcon,
  MessageCircle,
  Paperclip,
  Trash2,
  Upload,
} from "lucide-react";
import { useRouter } from "next/navigation";
import type { AttachmentRow } from "@/core/db/types";
import type { AllowedAttachmentBucket } from "@/core/files/storage-service";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import {
  classifyMediaMime,
  formatFileBytes,
  STANDARD_ATTACHMENT_ACCEPT,
  uploadEntityAttachmentFile,
} from "@/lib/attachment-upload";
import { formatDateTime } from "@/lib/utils";

export interface AttachmentItem extends AttachmentRow {
  signedUrl: string | null;
  downloadUrl?: string | null;
}

interface AttachmentsPanelProps {
  entityType: string;
  entityId: string;
  attachments: AttachmentItem[];
  canUpload: boolean;
  canDelete?: boolean;
  bucketName?: AllowedAttachmentBucket;
  accept?: string;
  multiple?: boolean;
  title?: string;
  description?: string;
  emptyTitle?: string;
  emptyDescription?: string;
  showMediaGallery?: boolean;
  onShareFile?: (file: AttachmentItem) => void | Promise<void>;
  sharingFileId?: string | null;
}

const DEFAULT_EMPTY_DESCRIPTION_BY_ENTITY: Record<string, string> = {
  customer: "Upload GST certificates, machine quotes, purchase orders, or site photos.",
  product: "Upload technical datasheets, brochures, spec sheets, or product photos.",
  machine_instance: "Upload installation sign-off reports, machine stickers, or site photos.",
  service_ticket: "Upload nozzle test prints, error screenshots, field reports, or site photos.",
  task: "Upload supporting documents, checklists, or reference images.",
  lead: "Upload enquiry specifications, sample print photos, or reference quotes.",
  opportunity: "Upload commercial proposals, signed POs, or layout drawings.",
};

export function AttachmentsPanel({
  entityType,
  entityId,
  attachments,
  canUpload,
  canDelete = false,
  bucketName = "company-attachments",
  accept = STANDARD_ATTACHMENT_ACCEPT,
  multiple = false,
  title = "Documents & Attachments",
  description,
  emptyTitle = "No documents attached",
  emptyDescription,
  showMediaGallery = false,
  onShareFile,
  sharingFileId = null,
}: AttachmentsPanelProps) {
  const resolvedEmptyDescription =
    emptyDescription ??
    DEFAULT_EMPTY_DESCRIPTION_BY_ENTITY[entityType] ??
    "Upload relevant documents, PDFs, or reference images.";
  const router = useRouter();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = React.useState(false);
  const [uploadProgress, setUploadProgress] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<AttachmentItem | null>(
    null
  );
  const [deleting, setDeleting] = React.useState(false);

  const defaultDesc =
    bucketName === "knowledge-base"
      ? "Upload brochures (PDF), machine pictures, and videos up to 50 MB each."
      : "Stored securely in private company storage (max 25 MB per file).";

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;

    setError(null);
    setUploading(true);
    try {
      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        setUploadProgress(
          files.length > 1
            ? `Uploading ${i + 1} of ${files.length}: ${file.name}`
            : `Uploading ${file.name}...`
        );
        await uploadEntityAttachmentFile({
          entityType,
          entityId,
          file,
          bucketName,
        });
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
      setUploadProgress(null);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(
        `/api/attachments?id=${encodeURIComponent(deleteTarget.id)}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? "Failed to remove attachment.");
      }
      setDeleteTarget(null);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-text-primary">{title}</h3>
          <p className="text-xs text-text-secondary">
            {description ?? defaultDesc}
          </p>
        </div>
        {canUpload ? (
          <div>
            <input
              ref={inputRef}
              type="file"
              accept={accept}
              multiple={multiple}
              className="hidden"
              onChange={handleFileSelect}
            />
            <Button
              variant="secondary"
              size="sm"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5" />
              {uploading ? uploadProgress ?? "Uploading..." : multiple ? "Upload Files" : "Upload File"}
            </Button>
          </div>
        ) : null}
      </div>

      {error ? (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </div>
      ) : null}

      {attachments.length === 0 ? (
        <EmptyState
          icon={Paperclip}
          title={emptyTitle}
          description={resolvedEmptyDescription}
        />
      ) : showMediaGallery ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {attachments.map((file) => {
            const kind = classifyMediaMime(file.mime_type);
            const downloadHref = file.downloadUrl ?? file.signedUrl;
            const isSharing = sharingFileId === file.id;
            return (
              <div
                key={file.id}
                className="flex flex-col overflow-hidden rounded-lg border border-border-default bg-surface"
              >
                {kind === "image" && file.signedUrl ? (
                  <a
                    href={file.signedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block h-44 w-full overflow-hidden bg-canvas"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={file.signedUrl}
                      alt={file.file_name}
                      className="h-full w-full object-cover transition-transform hover:scale-[1.02]"
                    />
                  </a>
                ) : kind === "video" && file.signedUrl ? (
                  <div className="bg-black">
                    <video
                      src={file.signedUrl}
                      controls
                      preload="metadata"
                      className="h-44 w-full object-contain"
                    />
                  </div>
                ) : (
                  <div className="flex h-24 items-center gap-3 border-b border-border-default bg-canvas px-4">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-brand-accent/10 text-brand-accent">
                      {kind === "pdf" ? (
                        <FileText className="h-5 w-5" />
                      ) : kind === "image" ? (
                        <ImageIcon className="h-5 w-5" />
                      ) : (
                        <Film className="h-5 w-5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <span className="inline-block rounded bg-subtle px-1.5 py-0.5 text-[11px] font-medium text-text-secondary">
                        {kind === "pdf" ? "PDF / Brochure" : kind === "image" ? "Image" : "Video"}
                      </span>
                      <p className="mt-1 truncate text-xs font-medium text-text-primary">
                        {file.file_name}
                      </p>
                    </div>
                  </div>
                )}

                <div className="flex flex-1 flex-col justify-between gap-2.5 p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-text-primary">
                      {file.file_name}
                    </p>
                    <p className="text-[11px] text-text-muted">
                      {formatFileBytes(file.size_bytes)} · {formatDateTime(file.created_at)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {file.signedUrl ? (
                      <a
                        href={file.signedUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-9 items-center gap-1 rounded-md border border-border-default px-2.5 text-xs font-medium text-text-primary hover:bg-subtle"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        View
                      </a>
                    ) : null}
                    {downloadHref ? (
                      <a
                        href={downloadHref}
                        download={file.file_name}
                        className="inline-flex min-h-9 items-center gap-1 rounded-md border border-border-default px-2.5 text-xs font-medium text-text-primary hover:bg-subtle"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download
                      </a>
                    ) : null}
                    {onShareFile ? (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="min-h-9 text-xs text-emerald-700 dark:text-emerald-300"
                        disabled={isSharing}
                        onClick={() => onShareFile(file)}
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        {isSharing ? "Preparing..." : "WhatsApp"}
                      </Button>
                    ) : null}
                    {canDelete ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="ml-auto"
                        onClick={() => setDeleteTarget(file)}
                        aria-label={`Remove ${file.file_name}`}
                      >
                        <Trash2 className="h-4 w-4 text-red-600" />
                      </Button>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="divide-y divide-border-default rounded-lg border border-border-default bg-surface">
          {attachments.map((file) => {
            const downloadHref = file.downloadUrl ?? file.signedUrl;
            return (
              <div
                key={file.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-subtle text-text-secondary">
                    <FileText className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-text-primary">
                      {file.file_name}
                    </p>
                    <p className="text-xs text-text-muted">
                      {formatFileBytes(file.size_bytes)} · {formatDateTime(file.created_at)}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {file.signedUrl ? (
                    <a
                      href={file.signedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-8 items-center gap-1 rounded-md border border-border-default px-2.5 text-xs font-medium text-text-primary hover:bg-subtle"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open
                    </a>
                  ) : null}
                  {downloadHref ? (
                    <a
                      href={downloadHref}
                      download={file.file_name}
                      className="inline-flex h-8 items-center gap-1 rounded-md border border-border-default px-2.5 text-xs font-medium text-text-primary hover:bg-subtle"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </a>
                  ) : null}
                  {canDelete ? (
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setDeleteTarget(file)}
                      aria-label={`Remove ${file.file_name}`}
                    >
                      <Trash2 className="h-4 w-4 text-red-600" />
                    </Button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Remove attachment"
        description={`Remove "${deleteTarget?.file_name ?? ""}" from this record?`}
        confirmLabel="Remove"
        loading={deleting}
      />
    </div>
  );
}

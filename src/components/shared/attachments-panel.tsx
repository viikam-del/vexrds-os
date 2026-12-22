"use client";

import * as React from "react";
import { Download, FileText, Paperclip, Trash2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import type { AttachmentRow } from "@/core/db/types";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { formatDateTime } from "@/lib/utils";

interface AttachmentItem extends AttachmentRow {
  signedUrl: string | null;
}

interface AttachmentsPanelProps {
  entityType: string;
  entityId: string;
  attachments: AttachmentItem[];
  canUpload: boolean;
  canDelete?: boolean;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function AttachmentsPanel({
  entityType,
  entityId,
  attachments,
  canUpload,
  canDelete = false,
}: AttachmentsPanelProps) {
  const router = useRouter();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<AttachmentItem | null>(
    null
  );
  const [deleting, setDeleting] = React.useState(false);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setError(null);
    setUploading(true);
    try {
      const signRes = await fetch("/api/attachments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "sign",
          entityType,
          entityId,
          fileName: file.name,
          mimeType: file.type || "application/octet-stream",
          sizeBytes: file.size,
        }),
      });

      const signPayload = await signRes.json();
      if (!signRes.ok) {
        throw new Error(signPayload.error ?? "Failed to prepare upload.");
      }

      const uploadRes = await fetch(signPayload.signedUrl, {
        method: "PUT",
        headers: {
          "Content-Type": file.type || "application/octet-stream",
        },
        body: file,
      });

      if (!uploadRes.ok) {
        throw new Error("File transfer to storage failed.");
      }

      const regRes = await fetch("/api/attachments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "register",
          entityType,
          entityId,
          bucketName: signPayload.bucketName,
          storagePath: signPayload.storagePath,
          fileName: file.name,
          mimeType: file.type || "application/octet-stream",
          sizeBytes: file.size,
        }),
      });

      if (!regRes.ok) {
        const regPayload = await regRes.json();
        throw new Error(regPayload.error ?? "Failed to register attachment.");
      }

      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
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
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-text-primary">
            Documents & Attachments
          </h3>
          <p className="text-xs text-text-secondary">
            Stored securely in private company storage (max 25 MB per file).
          </p>
        </div>
        {canUpload ? (
          <div>
            <input
              ref={inputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf,text/plain,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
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
              {uploading ? "Uploading..." : "Upload File"}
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
          title="No documents attached"
          description="Upload GST certificates, machine quotes, purchase orders, or site photos."
        />
      ) : (
        <div className="divide-y divide-border-default rounded-lg border border-border-default bg-surface">
          {attachments.map((file) => (
            <div
              key={file.id}
              className="flex items-center justify-between gap-4 px-4 py-3"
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
                    {formatBytes(file.size_bytes)} · {formatDateTime(file.created_at)}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {file.signedUrl ? (
                  <a
                    href={file.signedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-border-default px-2.5 text-xs font-medium text-text-primary hover:bg-subtle"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Open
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
          ))}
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

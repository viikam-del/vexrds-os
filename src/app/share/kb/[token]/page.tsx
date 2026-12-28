import { notFound } from "next/navigation";
import {
  Download,
  ExternalLink,
  FileText,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Link2,
} from "lucide-react";
import { createAdminSupabaseClient } from "@/core/db/server";
import type { KbMediaLink } from "@/core/db/types";
import { classifyMediaMime, formatFileBytes } from "@/lib/attachment-upload";

interface SharedKbAttachment {
  id: string;
  bucket_name: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
}

interface SharedKbPayload {
  companyName: string;
  companyPhone: string | null;
  companyEmail: string | null;
  articleCode: string;
  title: string;
  articleType: string;
  brand: string | null;
  productName: string | null;
  productSku: string | null;
  summary: string | null;
  contentMarkdown: string | null;
  videoUrl: string | null;
  mediaLinks: KbMediaLink[];
  attachments: SharedKbAttachment[];
  expiresAt: string;
}

export default async function SharedKbDocumentPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const supabase = createAdminSupabaseClient();

  const { data } = await supabase.rpc("get_shared_kb_document", {
    p_token: token,
  });

  if (!data) {
    notFound();
  }

  const doc = data as unknown as SharedKbPayload;

  const signedAttachments = await Promise.all(
    (doc.attachments ?? []).map(async (att) => {
      const [{ data: view }, { data: dl }] = await Promise.all([
        supabase.storage
          .from(att.bucket_name)
          .createSignedUrl(att.storage_path, 3600),
        supabase.storage
          .from(att.bucket_name)
          .createSignedUrl(att.storage_path, 3600, { download: att.file_name }),
      ]);
      return {
        ...att,
        signedUrl: view?.signedUrl ?? null,
        downloadUrl: dl?.signedUrl ?? view?.signedUrl ?? null,
      };
    })
  );

  const photos = signedAttachments.filter(
    (a) => classifyMediaMime(a.mime_type) === "image"
  );
  const videos = signedAttachments.filter(
    (a) => classifyMediaMime(a.mime_type) === "video"
  );
  const pdfsAndDocs = signedAttachments.filter((a) => {
    const k = classifyMediaMime(a.mime_type);
    return k === "pdf" || k === "document";
  });

  const mediaLinks = doc.mediaLinks ?? [];

  return (
    <div className="min-h-screen bg-canvas px-4 py-6 text-text-primary sm:py-10">
      <div className="mx-auto max-w-3xl space-y-6 rounded-xl border border-border-default bg-surface p-5 shadow-sm sm:p-8">
        <div className="border-b border-border-default pb-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-brand-accent">
            {doc.companyName} · Product Media &amp; Brochures
          </p>
          <h1 className="mt-1 text-xl font-semibold text-text-primary sm:text-2xl">
            {doc.title}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-text-secondary">
            {doc.productName ? (
              <span className="rounded bg-subtle px-2 py-0.5 font-medium text-text-primary">
                {doc.productSku ? `${doc.productSku} · ` : ""}
                {doc.productName}
              </span>
            ) : null}
            {doc.brand ? (
              <span className="rounded bg-subtle px-2 py-0.5">{doc.brand}</span>
            ) : null}
            <span className="font-mono text-text-muted">{doc.articleCode}</span>
          </div>
          {(doc.companyPhone || doc.companyEmail) ? (
            <p className="mt-2 text-xs text-text-muted">
              Contact: {[doc.companyPhone, doc.companyEmail].filter(Boolean).join(" · ")}
            </p>
          ) : null}
        </div>

        {doc.summary ? (
          <div className="rounded-lg border border-border-default bg-canvas p-3.5 text-sm text-text-primary">
            {doc.summary}
          </div>
        ) : null}

        {pdfsAndDocs.length > 0 ? (
          <section className="space-y-2.5">
            <h2 className="text-sm font-semibold text-text-primary">
              Brochures &amp; Technical PDFs ({pdfsAndDocs.length})
            </h2>
            <div className="space-y-2">
              {pdfsAndDocs.map((file) => (
                <div
                  key={file.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-default bg-canvas p-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-accent/10 text-brand-accent">
                      <FileText className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-text-primary">
                        {file.file_name}
                      </p>
                      <p className="text-xs text-text-muted">
                        {formatFileBytes(file.size_bytes)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {file.signedUrl ? (
                      <a
                        href={file.signedUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-9 items-center gap-1 rounded-md border border-border-default bg-surface px-3 text-xs font-medium text-text-primary hover:bg-subtle"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        View
                      </a>
                    ) : null}
                    {file.downloadUrl ? (
                      <a
                        href={file.downloadUrl}
                        download={file.file_name}
                        className="inline-flex min-h-9 items-center gap-1 rounded-md bg-brand-accent px-3 text-xs font-medium text-white hover:opacity-90"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download
                      </a>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {photos.length > 0 ? (
          <section className="space-y-2.5">
            <h2 className="text-sm font-semibold text-text-primary">
              Machine Pictures ({photos.length})
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {photos.map((photo) => (
                <div
                  key={photo.id}
                  className="overflow-hidden rounded-lg border border-border-default bg-canvas"
                >
                  {photo.signedUrl ? (
                    <a
                      href={photo.signedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block h-48 w-full bg-surface"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={photo.signedUrl}
                        alt={photo.file_name}
                        className="h-full w-full object-cover"
                      />
                    </a>
                  ) : (
                    <div className="flex h-36 items-center justify-center">
                      <ImageIcon className="h-6 w-6 text-text-muted" />
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2 p-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-text-primary">
                        {photo.file_name}
                      </p>
                      <p className="text-[11px] text-text-muted">
                        {formatFileBytes(photo.size_bytes)}
                      </p>
                    </div>
                    {photo.downloadUrl ? (
                      <a
                        href={photo.downloadUrl}
                        download={photo.file_name}
                        className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-md bg-brand-accent px-2.5 text-xs font-medium text-white hover:opacity-90"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download
                      </a>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {videos.length > 0 ? (
          <section className="space-y-2.5">
            <h2 className="text-sm font-semibold text-text-primary">
              Machine Videos ({videos.length})
            </h2>
            <div className="space-y-3">
              {videos.map((vid) => (
                <div
                  key={vid.id}
                  className="overflow-hidden rounded-lg border border-border-default bg-canvas"
                >
                  {vid.signedUrl ? (
                    <video
                      src={vid.signedUrl}
                      controls
                      preload="metadata"
                      className="max-h-72 w-full bg-black object-contain"
                    />
                  ) : null}
                  <div className="flex flex-wrap items-center justify-between gap-2 p-3">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-text-primary">
                        {vid.file_name}
                      </p>
                      <p className="text-[11px] text-text-muted">
                        {formatFileBytes(vid.size_bytes)}
                      </p>
                    </div>
                    {vid.downloadUrl ? (
                      <a
                        href={vid.downloadUrl}
                        download={vid.file_name}
                        className="inline-flex min-h-8 items-center gap-1 rounded-md bg-brand-accent px-3 text-xs font-medium text-white hover:opacity-90"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download Video
                      </a>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {doc.videoUrl || mediaLinks.length > 0 ? (
          <section className="space-y-2.5">
            <h2 className="text-sm font-semibold text-text-primary">
              Google Drive &amp; External Media Links
            </h2>
            <div className="space-y-2">
              {doc.videoUrl ? (
                <a
                  href={doc.videoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between gap-3 rounded-lg border border-border-default bg-canvas p-3 text-xs font-medium text-brand-accent hover:bg-subtle"
                >
                  <span className="flex items-center gap-2">
                    <Film className="h-4 w-4 shrink-0" />
                    Watch Demo / Training Video
                  </span>
                  <ExternalLink className="h-4 w-4 shrink-0" />
                </a>
              ) : null}
              {mediaLinks.map((link, idx) => (
                <a
                  key={`${link.url}-${idx}`}
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between gap-3 rounded-lg border border-border-default bg-canvas p-3 text-xs font-medium text-brand-accent hover:bg-subtle"
                >
                  <span className="flex items-center gap-2">
                    {link.kind === "google_drive" ? (
                      <FolderOpen className="h-4 w-4 shrink-0 text-amber-600" />
                    ) : link.kind === "video" ? (
                      <Film className="h-4 w-4 shrink-0" />
                    ) : (
                      <Link2 className="h-4 w-4 shrink-0" />
                    )}
                    {link.label}
                  </span>
                  <ExternalLink className="h-4 w-4 shrink-0" />
                </a>
              ))}
            </div>
          </section>
        ) : null}

        {doc.contentMarkdown ? (
          <section className="space-y-2 border-t border-border-default pt-4">
            <h2 className="text-sm font-semibold text-text-primary">
              Specifications &amp; Notes
            </h2>
            <div className="whitespace-pre-wrap text-sm leading-relaxed text-text-secondary">
              {doc.contentMarkdown}
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}

import type { AllowedAttachmentBucket } from "@/core/files/storage-service";

export const KB_MEDIA_ACCEPT =
  "image/jpeg,image/png,image/webp,image/gif,application/pdf,video/mp4,video/quicktime,video/webm";

export const STANDARD_ATTACHMENT_ACCEPT =
  "image/jpeg,image/png,image/webp,application/pdf,text/plain,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export function formatFileBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function classifyMediaMime(
  mimeType: string
): "image" | "pdf" | "video" | "document" {
  const mime = mimeType.toLowerCase();
  if (mime.startsWith("image/")) return "image";
  if (mime === "application/pdf") return "pdf";
  if (mime.startsWith("video/")) return "video";
  return "document";
}

export async function uploadEntityAttachmentFile({
  entityType,
  entityId,
  file,
  bucketName = "company-attachments",
}: {
  entityType: string;
  entityId: string;
  file: File;
  bucketName?: AllowedAttachmentBucket;
}) {
  const contentType = file.type || "application/octet-stream";
  const signRes = await fetch("/api/attachments", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mode: "sign",
      entityType,
      entityId,
      fileName: file.name,
      mimeType: contentType,
      sizeBytes: file.size,
      bucketName,
    }),
  });

  const signPayload = await signRes.json();
  if (!signRes.ok) {
    throw new Error(signPayload.error ?? "Failed to prepare upload.");
  }

  const uploadRes = await fetch(signPayload.signedUrl, {
    method: "PUT",
    headers: { "Content-Type": contentType },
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
      mimeType: contentType,
      sizeBytes: file.size,
    }),
  });

  const regPayload = await regRes.json();
  if (!regRes.ok) {
    throw new Error(regPayload.error ?? "Failed to register attachment.");
  }

  return regPayload.attachment;
}

export function buildWhatsAppUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/**
 * Shares an actual media file via the device Share Sheet on supported mobile browsers
 * (allowing direct WhatsApp file attachment), and falls back cleanly to opening
 * WhatsApp with a customer-safe link on desktop or unsupported browsers.
 */
export async function shareMediaViaWhatsApp({
  fileName,
  signedUrl,
  mimeType,
  title,
  fallbackText,
}: {
  fileName: string;
  signedUrl: string;
  mimeType: string;
  title: string;
  fallbackText: string;
}): Promise<"native_file" | "whatsapp_link" | "cancelled"> {
  if (
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function"
  ) {
    try {
      const response = await fetch(signedUrl);
      if (response.ok) {
        const blob = await response.blob();
        const file = new File([blob], fileName, {
          type: mimeType || blob.type || "application/octet-stream",
        });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title,
            text: title,
          });
          return "native_file";
        }
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return "cancelled";
      }
      // Fall through to WhatsApp web/app URL link sharing
    }
  }

  window.open(buildWhatsAppUrl(fallbackText), "_blank", "noopener,noreferrer");
  return "whatsapp_link";
}

import { createServerSupabaseClient } from "@/core/db/server";
import type { AuthContext } from "@/core/auth/context";
import type { AttachmentRow } from "@/core/db/types";
import { ValidationError } from "@/core/errors/app-error";

const ALLOWED_ENTITY_TYPES = new Set([
  "customer",
  "lead",
  "opportunity",
  "service_ticket",
  "service_visit",
  "machine",
  "product",
  "kb_document",
  "task",
  "calendar_event",
]);

const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024; // 25 MB

export function sanitizeFileName(fileName: string): string {
  return fileName
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/_{2,}/g, "_")
    .slice(0, 120);
}

export async function listEntityAttachments(
  companyId: string,
  entityType: string,
  entityId: string
): Promise<Array<AttachmentRow & { signedUrl: string | null }>> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("attachments")
    .select("*")
    .eq("company_id", companyId)
    .eq("entity_type", entityType)
    .eq("entity_id", entityId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(`Failed to list attachments: ${error.message}`);
  }

  const rows = (data ?? []) as AttachmentRow[];
  const withUrls = await Promise.all(
    rows.map(async (row) => {
      const { data: signed } = await supabase.storage
        .from(row.bucket_name)
        .createSignedUrl(row.storage_path, 3600);
      return {
        ...row,
        signedUrl: signed?.signedUrl ?? null,
      };
    })
  );

  return withUrls;
}

export async function createSignedAttachmentUpload(
  ctx: AuthContext,
  input: {
    entityType: string;
    entityId: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    bucketName?: "company-attachments" | "knowledge-base" | "avatars";
  }
) {
  if (!ALLOWED_ENTITY_TYPES.has(input.entityType)) {
    throw new ValidationError("Unsupported entity type for attachment.");
  }
  if (input.sizeBytes <= 0 || input.sizeBytes > MAX_ATTACHMENT_BYTES) {
    throw new ValidationError("File size must be between 1 byte and 25 MB.");
  }

  const bucketName = input.bucketName ?? "company-attachments";
  const safeName = sanitizeFileName(input.fileName);
  const storagePath = `${ctx.company.id}/${input.entityType}/${input.entityId}/${crypto.randomUUID()}_${safeName}`;

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.storage
    .from(bucketName)
    .createSignedUploadUrl(storagePath);

  if (error || !data) {
    throw new Error(
      `Unable to create upload URL: ${error?.message ?? "Unknown error"}`
    );
  }

  return {
    bucketName,
    storagePath,
    signedUrl: data.signedUrl,
    token: data.token,
  };
}

export async function registerUploadedAttachment(
  ctx: AuthContext,
  input: {
    entityType: string;
    entityId: string;
    bucketName: string;
    storagePath: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
  }
): Promise<AttachmentRow> {
  if (!input.storagePath.startsWith(`${ctx.company.id}/`)) {
    throw new ValidationError("Invalid storage path prefix for workspace.");
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("attachments")
    .insert({
      company_id: ctx.company.id,
      entity_type: input.entityType,
      entity_id: input.entityId,
      bucket_name: input.bucketName,
      storage_path: input.storagePath,
      file_name: input.fileName,
      mime_type: input.mimeType,
      size_bytes: input.sizeBytes,
      uploaded_by: ctx.employee.id,
    })
    .select("*")
    .single<AttachmentRow>();

  if (error || !data) {
    throw new Error(
      `Failed to save attachment metadata: ${error?.message ?? "Unknown error"}`
    );
  }

  return data;
}

export async function softDeleteAttachment(
  ctx: AuthContext,
  attachmentId: string
): Promise<void> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("attachments")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", attachmentId)
    .eq("company_id", ctx.company.id);

  if (error) {
    throw new Error(`Failed to remove attachment: ${error.message}`);
  }
}

import { createServerSupabaseClient } from "@/core/db/server";
import type { AuthContext } from "@/core/auth/context";
import { hasPermission } from "@/core/auth/permissions";
import type { AttachmentRow } from "@/core/db/types";
import {
  NotFoundError,
  PermissionError,
  ValidationError,
} from "@/core/errors/app-error";

export const ALLOWED_ATTACHMENT_BUCKETS = new Set([
  "company-attachments",
  "knowledge-base",
  "avatars",
] as const);

export type AllowedAttachmentBucket =
  | "company-attachments"
  | "knowledge-base"
  | "avatars";

const ENTITY_TABLE_AND_PERMS: Record<
  string,
  {
    table: string;
    hasSoftDelete: boolean;
    checks: Array<{ module: string; action: string }>;
  }
> = {
  customer: {
    table: "customers",
    hasSoftDelete: true,
    checks: [
      { module: "customers", action: "edit" },
      { module: "customers", action: "create" },
    ],
  },
  lead: {
    table: "leads",
    hasSoftDelete: true,
    checks: [
      { module: "crm", action: "edit" },
      { module: "crm", action: "create" },
    ],
  },
  opportunity: {
    table: "sales_opportunities",
    hasSoftDelete: true,
    checks: [
      { module: "crm", action: "edit" },
      { module: "crm", action: "create" },
    ],
  },
  service_ticket: {
    table: "service_tickets",
    hasSoftDelete: true,
    checks: [
      { module: "service", action: "edit" },
      { module: "service", action: "create" },
    ],
  },
  service_visit: {
    table: "service_visits",
    hasSoftDelete: false,
    checks: [
      { module: "service", action: "edit" },
      { module: "service", action: "create" },
    ],
  },
  machine: {
    table: "machine_instances",
    hasSoftDelete: true,
    checks: [
      { module: "catalog", action: "edit" },
      { module: "catalog", action: "create" },
      { module: "service", action: "edit" },
    ],
  },
  product: {
    table: "products",
    hasSoftDelete: true,
    checks: [
      { module: "catalog", action: "edit" },
      { module: "catalog", action: "create" },
    ],
  },
  kb_document: {
    table: "kb_articles",
    hasSoftDelete: true,
    checks: [
      { module: "catalog", action: "edit" },
      { module: "catalog", action: "create" },
      { module: "service", action: "edit" },
    ],
  },
  task: {
    table: "tasks",
    hasSoftDelete: true,
    checks: [
      { module: "tasks", action: "edit" },
      { module: "tasks", action: "create" },
    ],
  },
  calendar_event: {
    table: "calendar_events",
    hasSoftDelete: true,
    checks: [
      { module: "calendar", action: "edit" },
      { module: "calendar", action: "create" },
    ],
  },
};

const BUCKET_MAX_BYTES: Record<AllowedAttachmentBucket, number> = {
  "company-attachments": 25 * 1024 * 1024, // 25 MB
  "knowledge-base": 50 * 1024 * 1024, // 50 MB (brochures, photos, MP4/MOV/WebM videos)
  avatars: 5 * 1024 * 1024, // 5 MB
};

export interface AttachmentCounts {
  total: number;
  images: number;
  pdfs: number;
  videos: number;
}

function requireAttachmentEntityAccess(ctx: AuthContext, entityType: string) {
  const cfg = ENTITY_TABLE_AND_PERMS[entityType];
  if (!cfg) {
    throw new ValidationError("Unsupported entity type for attachment.");
  }
  const permitted = cfg.checks.some((c) =>
    hasPermission(ctx.permissions, c.module, c.action)
  );
  if (!permitted) {
    throw new PermissionError(cfg.checks[0].module, cfg.checks[0].action);
  }
  return cfg;
}

async function assertEntityInCompany(
  ctx: AuthContext,
  entityType: string,
  entityId: string
): Promise<void> {
  const cfg = requireAttachmentEntityAccess(ctx, entityType);
  const supabase = await createServerSupabaseClient();
  let query = supabase
    .from(cfg.table)
    .select("id")
    .eq("id", entityId)
    .eq("company_id", ctx.company.id);

  if (cfg.hasSoftDelete) {
    query = query.is("deleted_at", null);
  }

  const { data } = await query.maybeSingle();
  if (!data) {
    throw new NotFoundError("Target record for attachment");
  }
}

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
): Promise<Array<AttachmentRow & { signedUrl: string | null; downloadUrl: string | null }>> {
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
      const [{ data: signed }, { data: download }] = await Promise.all([
        supabase.storage
          .from(row.bucket_name)
          .createSignedUrl(row.storage_path, 3600),
        supabase.storage
          .from(row.bucket_name)
          .createSignedUrl(row.storage_path, 3600, { download: row.file_name }),
      ]);
      return {
        ...row,
        signedUrl: signed?.signedUrl ?? null,
        downloadUrl: download?.signedUrl ?? signed?.signedUrl ?? null,
      };
    })
  );

  return withUrls;
}

export async function listEntityAttachmentCounts(
  companyId: string,
  entityType: string,
  entityIds: string[]
): Promise<Record<string, AttachmentCounts>> {
  const counts: Record<string, AttachmentCounts> = {};
  if (entityIds.length === 0) return counts;

  const supabase = await createServerSupabaseClient();
  const { data } = await supabase
    .from("attachments")
    .select("entity_id, mime_type")
    .eq("company_id", companyId)
    .eq("entity_type", entityType)
    .in("entity_id", entityIds)
    .is("deleted_at", null);

  for (const row of data ?? []) {
    const cur = counts[row.entity_id] ?? { total: 0, images: 0, pdfs: 0, videos: 0 };
    cur.total += 1;
    const mime = (row.mime_type ?? "").toLowerCase();
    if (mime.startsWith("image/")) cur.images += 1;
    else if (mime === "application/pdf") cur.pdfs += 1;
    else if (mime.startsWith("video/")) cur.videos += 1;
    counts[row.entity_id] = cur;
  }

  return counts;
}

export async function createSignedAttachmentUpload(
  ctx: AuthContext,
  input: {
    entityType: string;
    entityId: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    bucketName?: AllowedAttachmentBucket;
  }
) {
  await assertEntityInCompany(ctx, input.entityType, input.entityId);
  const bucketName = input.bucketName ?? "company-attachments";
  if (!ALLOWED_ATTACHMENT_BUCKETS.has(bucketName)) {
    throw new ValidationError("Unsupported attachment storage bucket.");
  }

  const maxBytes = BUCKET_MAX_BYTES[bucketName];
  if (input.sizeBytes <= 0 || input.sizeBytes > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    throw new ValidationError(`File size must be between 1 byte and ${maxMb} MB.`);
  }

  const safeName = sanitizeFileName(input.fileName) || "attachment";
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
  await assertEntityInCompany(ctx, input.entityType, input.entityId);
  if (
    !ALLOWED_ATTACHMENT_BUCKETS.has(
      input.bucketName as AllowedAttachmentBucket
    )
  ) {
    throw new ValidationError("Unsupported attachment storage bucket.");
  }
  const expectedPrefix = `${ctx.company.id}/${input.entityType}/${input.entityId}/`;
  if (!input.storagePath.startsWith(expectedPrefix)) {
    throw new ValidationError("Invalid storage path prefix for workspace entity.");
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
      file_name: sanitizeFileName(input.fileName) || "attachment",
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
  const { data: existing } = await supabase
    .from("attachments")
    .select("*")
    .eq("id", attachmentId)
    .eq("company_id", ctx.company.id)
    .is("deleted_at", null)
    .maybeSingle<AttachmentRow>();

  if (!existing) {
    throw new NotFoundError("Attachment");
  }

  const isUploader = existing.uploaded_by === ctx.employee.id;
  const isAdminDelete = hasPermission(ctx.permissions, "admin", "delete");
  if (!isUploader && !isAdminDelete) {
    throw new PermissionError("admin", "delete");
  }

  const { error } = await supabase
    .from("attachments")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", existing.id)
    .eq("company_id", ctx.company.id);

  if (error) {
    throw new Error(`Failed to remove attachment: ${error.message}`);
  }

  if (
    ALLOWED_ATTACHMENT_BUCKETS.has(
      existing.bucket_name as AllowedAttachmentBucket
    )
  ) {
    await supabase.storage
      .from(existing.bucket_name)
      .remove([existing.storage_path]);
  }
}

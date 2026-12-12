import { createServerSupabaseClient } from "@/core/db/server";
import type { AuthContext } from "@/core/auth/context";
import { logActivity } from "@/core/activity/activity-service";
import { ValidationError } from "@/core/errors/app-error";

export interface CommentWithAuthor {
  id: string;
  entity_type: string;
  entity_id: string;
  body: string;
  is_internal: boolean;
  created_at: string;
  author: {
    id: string;
    full_name: string;
    designation: string;
  } | null;
}

export async function listEntityComments(
  companyId: string,
  entityType: string,
  entityId: string
): Promise<CommentWithAuthor[]> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("record_comments")
    .select(
      `
      id, entity_type, entity_id, body, is_internal, created_at,
      author:employees!record_comments_author_id_fkey (id, full_name, designation)
    `
    )
    .eq("company_id", companyId)
    .eq("entity_type", entityType)
    .eq("entity_id", entityId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(`Failed to fetch comments: ${error.message}`);
  }
  return (data ?? []) as unknown as CommentWithAuthor[];
}

export async function addEntityComment(
  ctx: AuthContext,
  input: {
    entityType: string;
    entityId: string;
    body: string;
    isInternal?: boolean;
    customerId?: string | null;
  }
) {
  const trimmed = input.body.trim();
  if (!trimmed) {
    throw new ValidationError("Comment text cannot be empty.");
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("record_comments")
    .insert({
      company_id: ctx.company.id,
      entity_type: input.entityType,
      entity_id: input.entityId,
      author_id: ctx.employee.id,
      body: trimmed,
      is_internal: input.isInternal ?? true,
    })
    .select("id")
    .single();

  if (error || !data) {
    throw new Error(`Failed to add comment: ${error?.message ?? "Unknown error"}`);
  }

  await logActivity(ctx, {
    action: "comment.added",
    summary: `Added ${input.isInternal === false ? "note" : "internal note"}`,
    entityType: input.entityType,
    entityId: input.entityId,
    customerId: input.customerId ?? (input.entityType === "customer" ? input.entityId : null),
  });

  return data;
}

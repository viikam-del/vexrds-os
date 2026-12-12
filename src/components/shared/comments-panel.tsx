"use client";

import * as React from "react";
import { Lock, MessageSquare } from "lucide-react";
import { useRouter } from "next/navigation";
import type { CommentWithAuthor } from "@/core/comments/comments-service";
import { addCustomerCommentAction } from "@/modules/customers/actions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { formatDateTime, getInitials } from "@/lib/utils";

interface CommentsPanelProps {
  customerId: string;
  comments: CommentWithAuthor[];
}

export function CommentsPanel({ customerId, comments }: CommentsPanelProps) {
  const router = useRouter();
  const [body, setBody] = React.useState("");
  const [isInternal, setIsInternal] = React.useState(true);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setSubmitting(true);
    setError(null);
    const res = await addCustomerCommentAction({
      customerId,
      body,
      isInternal,
    });
    setSubmitting(false);

    if (!res.ok) {
      setError(res.error);
      return;
    }

    setBody("");
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleSubmit}
        className="rounded-lg border border-border-default bg-surface p-4"
      >
        <Textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Add an internal note, technical observation, or customer update..."
          rows={3}
        />
        {error ? <p className="mt-2 text-xs text-red-600">{error}</p> : null}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex items-center gap-2 text-xs text-text-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={isInternal}
              onChange={(e) => setIsInternal(e.target.checked)}
              className="rounded border-border-strong"
            />
            <Lock className="h-3.5 w-3.5 text-text-muted" />
            Internal team note only
          </label>
          <Button type="submit" size="sm" disabled={submitting || !body.trim()}>
            <MessageSquare className="h-3.5 w-3.5" />
            {submitting ? "Posting..." : "Post Note"}
          </Button>
        </div>
      </form>

      <div className="space-y-3">
        {comments.length === 0 ? (
          <p className="py-6 text-center text-xs text-text-muted">
            No notes posted yet.
          </p>
        ) : (
          comments.map((c) => (
            <div
              key={c.id}
              className="rounded-lg border border-border-default bg-surface p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-subtle text-[11px] font-semibold text-text-primary">
                    {getInitials(c.author?.full_name ?? "TM")}
                  </span>
                  <div>
                    <p className="text-xs font-semibold text-text-primary">
                      {c.author?.full_name ?? "Team Member"}
                    </p>
                    <p className="text-[11px] text-text-muted">
                      {c.author?.designation ?? "Staff"}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {c.is_internal ? (
                    <Badge tone="amber">Internal</Badge>
                  ) : (
                    <Badge tone="sky">General</Badge>
                  )}
                  <span className="text-[11px] text-text-muted">
                    {formatDateTime(c.created_at)}
                  </span>
                </div>
              </div>
              <p className="mt-2.5 whitespace-pre-wrap text-sm text-text-primary">
                {c.body}
              </p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

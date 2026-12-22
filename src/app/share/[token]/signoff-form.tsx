"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";

export function CustomerSignOffForm({ token }: { token: string }) {
  const { toast } = useToast();
  const router = useRouter();
  const [name, setName] = React.useState("");
  const [rating, setRating] = React.useState<number>(5);
  const [feedback, setFeedback] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [submitted, setSubmitted] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2) {
      setError("Please enter your name to confirm service acknowledgement.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/share/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          acknowledgedBy: name.trim(),
          rating,
          feedback: feedback.trim() || null,
        }),
      });
      const result = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !result.ok) {
        setError(result.error ?? "Could not record acknowledgement.");
        return;
      }
      setSubmitted(true);
      toast({
        tone: "success",
        title: "Service sign-off recorded",
        description: "Thank you for confirming this visit.",
      });
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not record acknowledgement."
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (submitted) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300">
        <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
        Thank you! Your sign-off and feedback have been shared with our engineering team.
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-3 rounded-lg border border-border-default bg-surface p-4 text-xs print:hidden"
    >
      <div>
        <h3 className="text-sm font-semibold text-text-primary">
          Confirm Service Completion &amp; Rate Visit
        </h3>
        <p className="mt-0.5 text-text-muted">
          Sign off on the work performed above and optionally leave feedback for our service lead.
        </p>
      </div>

      {error ? (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor="signoff-name"
            className="mb-1 block font-medium text-text-primary"
          >
            Your Name / Representative *
          </label>
          <Input
            id="signoff-name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Rajesh Mehta"
          />
        </div>
        <div>
          <label className="mb-1 block font-medium text-text-primary">
            Service Rating
          </label>
          <div className="flex h-10 items-center gap-1.5 sm:h-9">
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                onClick={() => setRating(star)}
                aria-label={`Rate ${star} stars`}
                className="rounded p-1.5 hover:bg-subtle cursor-pointer"
              >
                <Star
                  className={`h-5 w-5 ${
                    star <= rating
                      ? "fill-amber-400 text-amber-500"
                      : "text-slate-300"
                  }`}
                />
              </button>
            ))}
            <span className="ml-1 font-mono text-text-secondary">
              {rating}/5
            </span>
          </div>
        </div>
      </div>

      <div>
        <label
          htmlFor="signoff-feedback"
          className="mb-1 block font-medium text-text-primary"
        >
          Remarks / Feedback (Optional)
        </label>
        <Textarea
          id="signoff-feedback"
          rows={2}
          value={feedback}
          onChange={(e) => setFeedback(e.target.value)}
          placeholder="Machine print quality verified, nozzle check passed..."
        />
      </div>

      <div className="flex justify-end">
        <Button type="submit" size="sm" disabled={submitting}>
          {submitting ? "Submitting..." : "Confirm & Sign Off"}
        </Button>
      </div>
    </form>
  );
}

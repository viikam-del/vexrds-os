import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminSupabaseClient } from "@/core/db/server";

const feedbackSchema = z.object({
  token: z.string().trim().min(10).max(128),
  acknowledgedBy: z
    .string()
    .trim()
    .min(2, "Please enter your name to confirm service acknowledgement.")
    .max(120),
  rating: z.number().int().min(1).max(5).nullable().optional(),
  feedback: z.string().trim().max(2000).nullable().optional(),
});

export async function POST(request: Request) {
  try {
    const raw = await request.json();
    const parsed = feedbackSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Invalid feedback submission.",
        },
        { status: 400 }
      );
    }

    const admin = createAdminSupabaseClient();
    const { error } = await admin.rpc("submit_shared_service_feedback", {
      p_token: parsed.data.token,
      p_acknowledged_by: parsed.data.acknowledgedBy,
      p_rating: parsed.data.rating ?? null,
      p_feedback: parsed.data.feedback || null,
    });

    if (error) {
      const status = /expired|invalid|not found/i.test(error.message)
        ? 404
        : 400;
      return NextResponse.json({ error: error.message }, { status });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Could not record sign-off.",
      },
      { status: 500 }
    );
  }
}

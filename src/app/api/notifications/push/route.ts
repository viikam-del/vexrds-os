import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireActionAuthContext } from "@/core/auth/context";
import { toActionError } from "@/core/errors/app-error";
import {
  deletePushSubscription,
  dispatchWebPushForNotifications,
  getEmployeePushStatus,
  upsertPushSubscription,
} from "@/core/notifications/push-service";

const subscribeSchema = z.object({
  endpoint: z
    .string()
    .url()
    .max(2048)
    .refine((value) => value.startsWith("https://"), {
      message: "Push endpoint must use HTTPS.",
    }),
  keys: z.object({
    p256dh: z.string().min(16).max(512),
    auth: z.string().min(8).max(256),
  }),
  userAgent: z.string().max(300).optional(),
});

const deleteSchema = z.object({
  endpoint: z.string().url().max(2048),
});

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireActionAuthContext();
    const endpoint = request.nextUrl.searchParams.get("endpoint");
    const status = await getEmployeePushStatus(ctx, endpoint);
    return NextResponse.json(status);
  } catch (err) {
    const errRes = toActionError(err);
    return NextResponse.json(
      { error: errRes.error },
      { status: errRes.code === "UNAUTHORIZED" ? 401 : 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireActionAuthContext();
    const body = await request.json();
    const parsed = subscribeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid push subscription" },
        { status: 400 }
      );
    }

    await upsertPushSubscription(ctx, {
      endpoint: parsed.data.endpoint,
      keys: parsed.data.keys,
      userAgent:
        parsed.data.userAgent ?? request.headers.get("user-agent") ?? undefined,
    });
    const status = await getEmployeePushStatus(ctx, parsed.data.endpoint);
    return NextResponse.json({ ok: true, ...status });
  } catch (err) {
    const errRes = toActionError(err);
    return NextResponse.json(
      { error: errRes.error },
      { status: errRes.code === "UNAUTHORIZED" ? 401 : 500 }
    );
  }
}

export async function PATCH() {
  try {
    const ctx = await requireActionAuthContext();
    const result = await dispatchWebPushForNotifications([
      {
        companyId: ctx.company.id,
        recipientEmployeeId: ctx.employee.id,
        type: "push_test",
        title: `${ctx.company.name} Push Alerts Ready`,
        body: "Urgent tickets, leave decisions, and attendance reminders will appear here.",
        entityId: ctx.employee.id,
        actionUrl: "/",
      },
    ]);
    return NextResponse.json({ ok: result.sent > 0, ...result });
  } catch (err) {
    const errRes = toActionError(err);
    return NextResponse.json(
      { error: errRes.error },
      { status: errRes.code === "UNAUTHORIZED" ? 401 : 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const ctx = await requireActionAuthContext();
    const body = await request.json();
    const parsed = deleteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid endpoint" },
        { status: 400 }
      );
    }

    await deletePushSubscription(ctx, parsed.data.endpoint);
    const status = await getEmployeePushStatus(ctx);
    return NextResponse.json({ ok: true, ...status });
  } catch (err) {
    const errRes = toActionError(err);
    return NextResponse.json(
      { error: errRes.error },
      { status: errRes.code === "UNAUTHORIZED" ? 401 : 500 }
    );
  }
}

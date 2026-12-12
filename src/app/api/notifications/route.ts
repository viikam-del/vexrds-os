import { NextResponse, type NextRequest } from "next/server";
import { requireActionAuthContext } from "@/core/auth/context";
import { toActionError } from "@/core/errors/app-error";
import {
  listMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/core/notifications/notification-service";

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireActionAuthContext();
    const unreadOnly = request.nextUrl.searchParams.get("unread") === "true";
    const data = await listMyNotifications(ctx.employee.id, { unreadOnly });
    return NextResponse.json(data);
  } catch (err) {
    const errRes = toActionError(err);
    return NextResponse.json(
      { error: errRes.error },
      { status: errRes.code === "UNAUTHORIZED" ? 401 : 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const ctx = await requireActionAuthContext();
    const body = (await request.json()) as {
      action: "mark_read" | "mark_unread" | "mark_all_read";
      notificationId?: string;
    };

    if (body.action === "mark_all_read") {
      await markAllNotificationsRead(ctx.employee.id);
    } else if (body.notificationId) {
      await markNotificationRead(
        ctx.employee.id,
        body.notificationId,
        body.action === "mark_read"
      );
    }

    const updated = await listMyNotifications(ctx.employee.id);
    return NextResponse.json(updated);
  } catch (err) {
    const errRes = toActionError(err);
    return NextResponse.json(
      { error: errRes.error },
      { status: errRes.code === "UNAUTHORIZED" ? 401 : 500 }
    );
  }
}

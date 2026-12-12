import { NextResponse } from "next/server";
import { requireActionAuthContext } from "@/core/auth/context";
import { toActionError } from "@/core/errors/app-error";
import { getServiceTicketDetail } from "@/modules/service/service";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireActionAuthContext();
    const { id } = await params;
    const detail = await getServiceTicketDetail(ctx, id);
    return NextResponse.json(detail);
  } catch (err) {
    const errRes = toActionError(err);
    const status =
      errRes.code === "UNAUTHORIZED"
        ? 401
        : errRes.code === "FORBIDDEN"
          ? 403
          : errRes.code === "NOT_FOUND"
            ? 404
            : 500;
    return NextResponse.json({ error: errRes.error }, { status });
  }
}

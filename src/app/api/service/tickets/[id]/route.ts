import { NextResponse } from "next/server";
import { requireActionAuthContext } from "@/core/auth/context";
import { httpStatusForErrorCode, toActionError } from "@/core/errors/app-error";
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
    return NextResponse.json(
      { error: errRes.error },
      { status: httpStatusForErrorCode(errRes.code) }
    );
  }
}

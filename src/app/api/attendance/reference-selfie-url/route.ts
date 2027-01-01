import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentAuthContext } from "@/core/auth/context";
import { httpStatusForErrorCode, toActionError } from "@/core/errors/app-error";
import { getEmployeeReferenceSelfieUrl } from "@/modules/attendance/service";

export const dynamic = "force-dynamic";

const employeeIdSchema = z.string().uuid();

export async function GET(request: NextRequest) {
  try {
    const ctx = await getCurrentAuthContext();
    if (!ctx) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }

    const employeeIdParam =
      request.nextUrl.searchParams.get("employeeId") ?? "";
    const parsedId = employeeIdSchema.safeParse(employeeIdParam);
    if (!parsedId.success) {
      return NextResponse.json(
        { error: "Invalid employeeId parameter." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const url = await getEmployeeReferenceSelfieUrl(ctx, parsedId.data);
    if (!url) {
      return NextResponse.json(
        { error: "Reference photo not found." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      { url, expiresIn: 300 },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const errRes = toActionError(err);
    return NextResponse.json(
      { error: errRes.error },
      {
        status: httpStatusForErrorCode(errRes.code),
        headers: { "Cache-Control": "no-store" },
      }
    );
  }
}

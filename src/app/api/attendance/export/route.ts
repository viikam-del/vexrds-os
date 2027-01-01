import { NextResponse, type NextRequest } from "next/server";
import { getCurrentAuthContext } from "@/core/auth/context";
import { hasPermission } from "@/core/auth/permissions";
import { httpStatusForErrorCode, toActionError } from "@/core/errors/app-error";
import { buildMonthlyExportCsv } from "@/modules/attendance/service";

export const dynamic = "force-dynamic";

const MONTH_PARAM_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export async function GET(request: NextRequest) {
  try {
    const ctx = await getCurrentAuthContext();
    if (!ctx) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (!hasPermission(ctx.permissions, "attendance", "export")) {
      return NextResponse.json(
        { error: "Missing permission: attendance.export" },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      );
    }

    const monthParam = request.nextUrl.searchParams.get("month") ?? "";
    if (!MONTH_PARAM_RE.test(monthParam)) {
      return NextResponse.json(
        { error: "Invalid month parameter. Expected YYYY-MM." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const [yearStr, monthStr] = monthParam.split("-");
    const { csv } = await buildMonthlyExportCsv(ctx, {
      year: Number(yearStr),
      month: Number(monthStr),
    });

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="attendance-${monthParam}.csv"`,
        "Cache-Control": "no-store",
      },
    });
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

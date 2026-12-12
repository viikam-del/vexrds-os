import { NextResponse } from "next/server";
import { requireActionAuthContext } from "@/core/auth/context";
import { toActionError } from "@/core/errors/app-error";
import { generateAndArchiveServiceReport } from "@/modules/service/service";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ visitId: string }> }
) {
  try {
    const ctx = await requireActionAuthContext();
    const { visitId } = await params;
    const { searchParams } = new URL(request.url);
    const resolutionStatus =
      searchParams.get("status") ?? "Resolved";
    const recommendations = searchParams.get("recommendations") ?? "";

    const { report, pdfBytes } = await generateAndArchiveServiceReport(ctx, {
      visitId,
      resolutionStatus,
      recommendations,
    });

    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${report.report_number}.pdf"`,
      },
    });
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

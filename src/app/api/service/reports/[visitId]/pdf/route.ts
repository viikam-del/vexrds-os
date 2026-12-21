import { NextResponse } from "next/server";
import { requireActionAuthContext } from "@/core/auth/context";
import { httpStatusForErrorCode, toActionError } from "@/core/errors/app-error";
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
    return NextResponse.json(
      { error: errRes.error },
      { status: httpStatusForErrorCode(errRes.code) }
    );
  }
}

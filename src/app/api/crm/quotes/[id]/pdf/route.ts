import { NextResponse } from "next/server";
import { requireActionAuthContext } from "@/core/auth/context";
import { toActionError } from "@/core/errors/app-error";
import { buildSalesQuotePdf } from "@/modules/crm/quote-pdf";
import { getSalesQuoteDetail } from "@/modules/crm/quotes-service";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireActionAuthContext();
    const { id } = await params;
    const detail = await getSalesQuoteDetail(ctx, id);
    const pdfBytes = await buildSalesQuotePdf(detail);

    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${detail.quote.quote_number}.pdf"`,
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

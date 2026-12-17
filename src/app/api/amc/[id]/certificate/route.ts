import { NextResponse } from "next/server";
import { requireActionAuthContext } from "@/core/auth/context";
import { toActionError } from "@/core/errors/app-error";
import { buildAmcCertificatePdf } from "@/modules/amc/certificate-pdf";
import { getAmcCertificatePayload } from "@/modules/amc/service";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireActionAuthContext();
    const { id } = await params;
    const payload = await getAmcCertificatePayload(ctx, id);
    const pdfBytes = await buildAmcCertificatePdf(payload);

    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${payload.contractNumber}-certificate.pdf"`,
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

import { NextResponse, type NextRequest } from "next/server";
import { requireActionAuthContext, requirePermission } from "@/core/auth/context";
import { toActionError } from "@/core/errors/app-error";
import { listEntityAttachments } from "@/core/files/storage-service";
import { listSalesQuotesForOpportunity } from "@/modules/crm/quotes-service";
import { listInteractions } from "@/modules/crm/service";

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireActionAuthContext();
    requirePermission(ctx, "crm", "view");
    const entityType = request.nextUrl.searchParams.get("entityType");
    const entityId = request.nextUrl.searchParams.get("entityId");
    if (!entityType || !entityId) {
      return NextResponse.json(
        { error: "Missing entityType or entityId" },
        { status: 400 }
      );
    }

    const [interactions, attachments, quotes] = await Promise.all([
      listInteractions(
        ctx,
        entityType === "lead"
          ? { leadId: entityId }
          : entityType === "opportunity"
            ? { opportunityId: entityId }
            : { customerId: entityId }
      ),
      listEntityAttachments(ctx.company.id, entityType, entityId),
      entityType === "opportunity"
        ? listSalesQuotesForOpportunity(ctx, entityId)
        : Promise.resolve([]),
    ]);

    return NextResponse.json({ interactions, attachments, quotes });
  } catch (err) {
    const errRes = toActionError(err);
    return NextResponse.json(
      { error: errRes.error },
      { status: errRes.code === "UNAUTHORIZED" ? 401 : 500 }
    );
  }
}

import { NextResponse } from "next/server";
import { requireActionAuthContext, requirePermission } from "@/core/auth/context";
import { toActionError } from "@/core/errors/app-error";
import { listCustomers } from "@/modules/customers/service";

function escapeCsvCell(value: string | null | undefined): string {
  const s = (value ?? "").replace(/"/g, '""');
  return `"${s}"`;
}

export async function GET() {
  try {
    const ctx = await requireActionAuthContext();
    requirePermission(ctx, "customers", "export");
    const customers = await listCustomers(ctx);

    const header = [
      "Customer Code",
      "Business Name",
      "Category",
      "Status",
      "Primary Phone",
      "Primary Email",
      "Relationship Manager",
      "GST / Tax ID",
      "Created At",
    ].join(",");

    const rows = customers.map((c) =>
      [
        escapeCsvCell(c.customer_code),
        escapeCsvCell(c.business_name),
        escapeCsvCell(c.category),
        escapeCsvCell(c.status),
        escapeCsvCell(c.primary_phone),
        escapeCsvCell(c.primary_email),
        escapeCsvCell(c.relationship_manager?.full_name ?? ""),
        escapeCsvCell(c.gst_tax_id),
        escapeCsvCell(c.created_at),
      ].join(",")
    );

    const csv = [header, ...rows].join("\n");
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="company-os-customers.csv"`,
      },
    });
  } catch (err) {
    const errRes = toActionError(err);
    const status =
      errRes.code === "UNAUTHORIZED"
        ? 401
        : errRes.code === "FORBIDDEN"
          ? 403
          : 500;
    return NextResponse.json({ error: errRes.error }, { status });
  }
}

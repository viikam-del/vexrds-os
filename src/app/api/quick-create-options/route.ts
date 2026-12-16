import { NextResponse } from "next/server";
import { can, requireActionAuthContext } from "@/core/auth/context";
import { toActionError } from "@/core/errors/app-error";
import { listEmployees, listSystemConfigs } from "@/modules/admin/service";
import { listCustomers } from "@/modules/customers/service";

export async function GET() {
  try {
    const ctx = await requireActionAuthContext();
    const canViewCustomers = can(ctx, "customers", "view");

    const [employees, customers, leadSources, serviceCategories] =
      await Promise.all([
        listEmployees(ctx.company.id),
        canViewCustomers ? listCustomers(ctx) : Promise.resolve([]),
        listSystemConfigs(ctx.company.id, "lead_source"),
        listSystemConfigs(ctx.company.id, "service_category"),
      ]);

    return NextResponse.json({
      employees: employees.map((e) => ({
        id: e.id,
        full_name: e.full_name,
        designation: e.designation,
      })),
      customers: customers.map((c) => ({
        id: c.id,
        business_name: c.business_name,
        customer_code: c.customer_code,
      })),
      leadSources: leadSources.map((s) => ({ code: s.code, label: s.label })),
      serviceCategories: serviceCategories.map((c) => ({
        code: c.code,
        label: c.label,
      })),
    });
  } catch (err) {
    const errRes = toActionError(err);
    return NextResponse.json(
      { error: errRes.error },
      { status: errRes.code === "UNAUTHORIZED" ? 401 : 500 }
    );
  }
}

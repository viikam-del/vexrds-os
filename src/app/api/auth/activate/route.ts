import { NextResponse } from "next/server";
import {
  createAdminSupabaseClient,
  createServerSupabaseClient,
} from "@/core/db/server";

export async function POST() {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user) {
      return NextResponse.json(
        { error: "Authentication required" },
        { status: 401 }
      );
    }

    const admin = createAdminSupabaseClient();
    const { data: employee, error: empError } = await admin
      .from("employees")
      .select("id, company_id, status")
      .eq("auth_user_id", user.id)
      .is("deleted_at", null)
      .maybeSingle();

    if (empError || !employee) {
      return NextResponse.json(
        { error: "No matching invited employee record found." },
        { status: 404 }
      );
    }

    if (employee.status === "inactive") {
      return NextResponse.json(
        { error: "This employee account has been deactivated." },
        { status: 403 }
      );
    }

    if (employee.status === "invited") {
      await admin
        .from("employees")
        .update({ status: "active" })
        .eq("id", employee.id);
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Activation failed" },
      { status: 500 }
    );
  }
}

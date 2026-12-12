import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/core/db/server";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    app: "Company OS",
    supabaseConfigured: isSupabaseConfigured(),
    timestamp: new Date().toISOString(),
  });
}

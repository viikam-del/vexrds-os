import { NextResponse } from "next/server";
import { runAutomationRulesForAllCompanies } from "@/modules/intelligence/automation";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");

  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const summary = await runAutomationRulesForAllCompanies();
  return NextResponse.json(summary, { status: summary.ok ? 200 : 503 });
}

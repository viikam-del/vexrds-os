import type { SupabaseClient } from "@supabase/supabase-js";

export async function generateNextScopedCode(
  supabase: SupabaseClient,
  params: {
    table: string;
    column: string;
    companyId: string;
    prefix: string;
    padLength?: number;
  }
): Promise<string> {
  const padLength = params.padLength ?? 4;
  const { data } = await supabase
    .from(params.table)
    .select(params.column)
    .eq("company_id", params.companyId)
    .like(params.column, `${params.prefix}-%`)
    .order(params.column, { ascending: false })
    .limit(20);

  let maxNum = 0;
  for (const row of (data ?? []) as unknown as Array<Record<string, unknown>>) {
    const raw = row[params.column];
    if (typeof raw !== "string") continue;
    const suffix = raw.slice(params.prefix.length + 1);
    const parsed = Number.parseInt(suffix, 10);
    if (Number.isFinite(parsed) && parsed > maxNum) {
      maxNum = parsed;
    }
  }

  return `${params.prefix}-${String(maxNum + 1).padStart(padLength, "0")}`;
}

export function isUniqueCodeCollision(
  error: { code?: string; message?: string } | null | undefined,
  columnHint?: string
): boolean {
  if (!error || error.code !== "23505") return false;
  if (!columnHint) return true;
  return (error.message ?? "").includes(columnHint);
}

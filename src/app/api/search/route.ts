import { NextResponse, type NextRequest } from "next/server";
import { requireActionAuthContext } from "@/core/auth/context";
import { toActionError } from "@/core/errors/app-error";
import { universalSearch } from "@/core/search/search-service";

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireActionAuthContext();
    const q = request.nextUrl.searchParams.get("q") ?? "";
    const results = await universalSearch(ctx, q);
    return NextResponse.json({ results });
  } catch (err) {
    const errRes = toActionError(err);
    return NextResponse.json(
      { error: errRes.error, code: errRes.code },
      { status: errRes.code === "UNAUTHORIZED" ? 401 : 500 }
    );
  }
}

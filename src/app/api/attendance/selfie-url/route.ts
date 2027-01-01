import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentAuthContext } from "@/core/auth/context";
import { httpStatusForErrorCode, toActionError } from "@/core/errors/app-error";
import { getSignedSelfieUrl } from "@/modules/attendance/service";

export const dynamic = "force-dynamic";

const checkpointIdSchema = z.string().uuid();

export async function GET(request: NextRequest) {
  try {
    const ctx = await getCurrentAuthContext();
    if (!ctx) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }

    const checkpointIdParam =
      request.nextUrl.searchParams.get("checkpointId") ?? "";
    const parsedId = checkpointIdSchema.safeParse(checkpointIdParam);
    if (!parsedId.success) {
      return NextResponse.json(
        { error: "Invalid checkpointId parameter." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const url = await getSignedSelfieUrl(ctx, parsedId.data);
    if (!url) {
      return NextResponse.json(
        { error: "Selfie not found." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      { url, expiresIn: 300 },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const errRes = toActionError(err);
    return NextResponse.json(
      { error: errRes.error },
      {
        status: httpStatusForErrorCode(errRes.code),
        headers: { "Cache-Control": "no-store" },
      }
    );
  }
}

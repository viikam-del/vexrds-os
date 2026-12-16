import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireActionAuthContext } from "@/core/auth/context";
import { toActionError } from "@/core/errors/app-error";
import {
  createSignedAttachmentUpload,
  registerUploadedAttachment,
  softDeleteAttachment,
} from "@/core/files/storage-service";

const attachmentPayloadSchema = z.object({
  mode: z.enum(["sign", "register"]),
  entityType: z.string().trim().min(1).max(60),
  entityId: z.string().uuid(),
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.string().trim().min(1).max(160),
  sizeBytes: z.number().int().positive(),
  bucketName: z
    .enum(["company-attachments", "knowledge-base", "avatars"])
    .optional(),
  storagePath: z.string().trim().min(1).max(500).optional(),
});

function statusForErrorCode(code?: string): number {
  switch (code) {
    case "UNAUTHORIZED":
      return 401;
    case "FORBIDDEN":
      return 403;
    case "NOT_FOUND":
      return 404;
    case "VALIDATION_ERROR":
      return 400;
    default:
      return 500;
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireActionAuthContext();
    const body = attachmentPayloadSchema.parse(await request.json());

    if (body.mode === "sign") {
      const signed = await createSignedAttachmentUpload(ctx, body);
      return NextResponse.json(signed);
    }

    if (!body.storagePath || !body.bucketName) {
      return NextResponse.json(
        { error: "Missing storagePath or bucketName" },
        { status: 400 }
      );
    }

    const record = await registerUploadedAttachment(ctx, {
      entityType: body.entityType,
      entityId: body.entityId,
      bucketName: body.bucketName,
      storagePath: body.storagePath,
      fileName: body.fileName,
      mimeType: body.mimeType,
      sizeBytes: body.sizeBytes,
    });

    return NextResponse.json({ attachment: record });
  } catch (err) {
    const errRes = toActionError(err);
    return NextResponse.json(
      { error: errRes.error },
      { status: statusForErrorCode(errRes.code) }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const ctx = await requireActionAuthContext();
    const id = z
      .string()
      .uuid()
      .parse(request.nextUrl.searchParams.get("id"));
    await softDeleteAttachment(ctx, id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const errRes = toActionError(err);
    return NextResponse.json(
      { error: errRes.error },
      { status: statusForErrorCode(errRes.code) }
    );
  }
}

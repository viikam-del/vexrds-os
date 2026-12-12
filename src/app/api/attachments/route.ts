import { NextResponse, type NextRequest } from "next/server";
import { requireActionAuthContext } from "@/core/auth/context";
import { toActionError } from "@/core/errors/app-error";
import {
  createSignedAttachmentUpload,
  registerUploadedAttachment,
  softDeleteAttachment,
} from "@/core/files/storage-service";

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireActionAuthContext();
    const body = (await request.json()) as {
      mode: "sign" | "register";
      entityType: string;
      entityId: string;
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      bucketName?: "company-attachments" | "knowledge-base" | "avatars";
      storagePath?: string;
    };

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
    const status =
      errRes.code === "UNAUTHORIZED"
        ? 401
        : errRes.code === "VALIDATION_ERROR"
          ? 400
          : 500;
    return NextResponse.json({ error: errRes.error }, { status });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const ctx = await requireActionAuthContext();
    const id = request.nextUrl.searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Missing attachment id" }, { status: 400 });
    }
    await softDeleteAttachment(ctx, id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const errRes = toActionError(err);
    return NextResponse.json(
      { error: errRes.error },
      { status: errRes.code === "UNAUTHORIZED" ? 401 : 500 }
    );
  }
}

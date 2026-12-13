import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { requireSession } from "@/lib/auth";
import { createServerClient } from "@/lib/supabase";
import { UPLOAD_PREFIX, uploadUrlBodySchema } from "@/lib/schemas/content";

const BUCKET = "thumbnails";

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
  "image/gif": "gif",
};

/**
 * POST a one-time URL the browser can upload a photo to directly.
 *
 * A phone photo is routinely larger than a serverless function will accept as
 * a request body, and squashing it in the browser first would strip the EXIF
 * — the location and date the analysis reads. So the original goes straight
 * to Storage, under a path that names its owner, and POST /api/content is
 * handed the path.
 */
export async function POST(request: NextRequest) {
  const { session, errorResponse } = await requireSession(request);
  if (errorResponse) return errorResponse;

  const parsed = uploadUrlBodySchema.safeParse(
    await request.json().catch(() => null)
  );
  if (!parsed.success) {
    return NextResponse.json(
      { error: "That kind of file isn't a photo we can read" },
      { status: 400 }
    );
  }

  const path = `${UPLOAD_PREFIX}${session.userId}/${randomUUID()}.${
    EXTENSIONS[parsed.data.contentType]
  }`;
  const { data, error } = await createServerClient()
    .storage.from(BUCKET)
    .createSignedUploadUrl(path);
  if (error || !data) {
    console.error("Failed to create upload URL:", error);
    return NextResponse.json(
      { error: "Couldn't start the upload" },
      { status: 500 }
    );
  }
  return NextResponse.json({ success: true, path, token: data.token });
}

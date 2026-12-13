import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { getLinkPreview } from "@/lib/link-preview";

// GET a link's title, description and image — for showing a pasted link, or
// a web suggestion's site, as a card before anything is saved.
export async function GET(request: NextRequest) {
  const { errorResponse } = await requireSession(request);
  if (errorResponse) return errorResponse;

  const url = new URL(request.url).searchParams.get("url")?.trim() ?? "";
  if (!url || url.length > 2000) {
    return NextResponse.json({ error: "Missing url" }, { status: 400 });
  }

  const preview = await getLinkPreview(url);
  return NextResponse.json(
    { success: true, preview },
    { headers: { "Cache-Control": "private, max-age=86400" } }
  );
}

import { NextRequest, NextResponse } from "next/server";
import {
  getContentByUser,
  getContentByCategory,
  getContentWithTags,
  getUserTags,
  type ContentCategory,
} from "@/lib/supabase";
import { requireSession } from "@/lib/auth";
import { createProcessingContent } from "@/lib/supabase";
import { detectPlatform } from "@/lib/social-media";
import { processContent } from "@/lib/processing";
import { processWebSuggestion } from "@/lib/processing/social-processor";
import type { ProcessResult } from "@/lib/processing";
import { createContentBodySchema, UPLOAD_PREFIX } from "@/lib/schemas/content";
import { createServerClient } from "@/lib/supabase";
import { createImageSourceUrl } from "@/lib/content-source";
import { planSearchContext } from "@/lib/planner/search-context";

// Reading a video and researching it takes a while; the caller waits for the
// card so it can put it straight on the day.
export const maxDuration = 300;

export async function GET(request: NextRequest) {
  try {
    const { session, errorResponse } = await requireSession(request);
    if (errorResponse) return errorResponse;

    // Get category filter from query params
    const { searchParams } = new URL(request.url);
    const category = searchParams.get("category") as ContentCategory | null;
    const includeTags = searchParams.get("includeTags") === "true";

    // Fetch content (with or without tags)
    let content;
    if (includeTags) {
      // Get content with tags included
      content = await getContentWithTags(session.userId);
    } else if (
      category &&
      [
        "meal",
        "drink",
        "event",
        "date_idea",
        "gift_idea",
        "travel",
        "other",
      ].includes(category)
    ) {
      content = await getContentByCategory(session.userId, category);
    } else {
      content = await getContentByUser(session.userId);
    }

    // Get user's tags for filtering UI
    let tags: Awaited<ReturnType<typeof getUserTags>> = [];
    if (includeTags) {
      try {
        tags = await getUserTags(session.userId);
      } catch {
        // Tags table might not exist yet, continue without tags
      }
    }

    return NextResponse.json({
      success: true,
      content,
      tags,
    });
  } catch (error) {
    console.error("Error fetching content:", error);
    return NextResponse.json(
      { error: "Failed to fetch content" },
      { status: 500 }
    );
  }
}

// POST save a link, or a web suggestion, to the collection — and wait for the
// card, so the planner can put it on a day as soon as it exists.
export async function POST(request: NextRequest) {
  const { session, errorResponse } = await requireSession(request);
  if (errorResponse) return errorResponse;

  const parsed = createContentBodySchema.safeParse(
    await request.json().catch(() => null)
  );
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid request" },
      { status: 400 }
    );
  }
  const body = parsed.data;

  try {
    let result: ProcessResult;

    if ("url" in body) {
      const platform = detectPlatform(body.url);
      if (platform === "unknown") {
        return NextResponse.json(
          { error: "That link isn't one we can read" },
          { status: 400 }
        );
      }
      const row = await createProcessingContent(session.userId, body.url);
      result = await processContent({
        contentId: row.id,
        userId: session.userId,
        phoneNumber: session.phoneNumber,
        socialUrl: body.url,
        platform,
        silent: true,
      });
    } else if ("upload" in body) {
      const { path, contentType } = body.upload;
      // upload-url only ever mints paths under the caller's own id.
      if (!path.startsWith(`${UPLOAD_PREFIX}${session.userId}/`)) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      const storage = createServerClient().storage.from("thumbnails");
      const publicUrl = storage.getPublicUrl(path).data.publicUrl;
      const row = await createProcessingContent(
        session.userId,
        createImageSourceUrl()
      );
      result = await processContent({
        contentId: row.id,
        userId: session.userId,
        phoneNumber: session.phoneNumber,
        socialUrl: row.tiktok_url,
        platform: "image",
        mmsMedia: { urls: [publicUrl], types: [contentType] },
        messageText: body.note || undefined,
        silent: true,
      });
      // The processor keeps its own copy as the item's thumbnail; the
      // original upload has done its job.
      await storage.remove([path]).catch(() => null);
    } else {
      const { suggestion } = body;
      // A real link from the start, so the item's source is never blank even
      // if the research finds no website of its own.
      const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(
        [suggestion.title, suggestion.detail].filter(Boolean).join(" ")
      )}`;
      const row = await createProcessingContent(session.userId, searchUrl);
      result = await processWebSuggestion(
        row.id,
        session.userId,
        searchUrl,
        suggestion,
        await planSearchContext(session.userId, body.plannedFor ?? null)
      );
    }

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: 502 });
    }
    const contents = "multiItem" in result ? result.contents : [result.content];
    return NextResponse.json({ success: true, contents });
  } catch (error) {
    console.error("Error creating content:", error);
    return NextResponse.json(
      { error: "Failed to save it" },
      { status: 500 }
    );
  }
}

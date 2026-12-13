import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { cachedDiscover, cachedSearch } from "@/lib/web-suggestion-cache";
import { planSearchContext } from "@/lib/planner/search-context";

const MIN_QUERY = 3;
const MAX_QUERY = 120;

// GET what a few typed words most likely mean out in the world — for the add
// sheet, when the user's own collection has nothing for them. With
// `discover=1` and no query: what's on near the user that week.
export async function GET(request: NextRequest) {
  const { session, errorResponse } = await requireSession(request);
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(request.url);
  const discover = searchParams.get("discover") === "1";
  const query = (searchParams.get("q") || "").trim().slice(0, MAX_QUERY);
  if (!discover && query.length < MIN_QUERY) {
    return NextResponse.json({ success: true, suggestions: [] });
  }

  try {
    const { today, ...context } = await planSearchContext(
      session.userId,
      searchParams.get("date"),
      searchParams.get("today"),
    );
    const page = Math.min(
      20,
      Math.max(0, Math.floor(Number(searchParams.get("page")) || 0)),
    );
    // Shared across everyone in the region for that week — see
    // web-suggestion-cache — so most requests never wait on Gemini.
    const { suggestions, hit } = discover
      ? await cachedDiscover(context, today, page)
      : await cachedSearch(query, context, today);
    return NextResponse.json(
      {
        success: true,
        suggestions,
        // Discover is only as good as where it thinks you are; the sheet says
        // so, and points at Settings when it doesn't know.
        region: context.region ?? context.country ?? null,
      },
      // The same words on the same day give the same answer; a user who
      // backspaces and retypes shouldn't pay for a second search.
      {
        headers: {
          "Cache-Control": "private, max-age=600",
          "X-Suggestions-Cache": hit ? "hit" : "miss",
        },
      },
    );
  } catch (error) {
    console.error("Error getting web suggestions:", error);
    return NextResponse.json(
      { error: "Failed to search the web" },
      { status: 500 },
    );
  }
}

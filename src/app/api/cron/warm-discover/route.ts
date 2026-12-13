import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@/lib/supabase";
import { cachedDiscover } from "@/lib/web-suggestion-cache";
import { todayIn } from "@/lib/planner/search-context";
import { formatDateString, parseDateString } from "@/lib/utils";

export const dynamic = "force-dynamic";
// Every region's pages run in parallel, but each is a 10s search.
export const maxDuration = 300;

/** The feed's first screens: what loads before anyone scrolls. */
const PAGES_TO_WARM = [0, 1];

function isAuthorizedCronRequest(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return request.headers.get("authorization") === `Bearer ${secret}`;
}

/**
 * GET: compute Discover for every home region, this week and next, before
 * anyone opens it — so the first load of the day is a cache read rather than
 * a quarter-minute search. Refreshes rather than skips what's cached, so the
 * entries are always from today. Run daily by .github/workflows/warm-discover.yml.
 */
export async function GET(request: NextRequest) {
  if (!isAuthorizedCronRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data, error } = await createServerClient()
    .from("user_settings")
    .select("home_region, home_country, timezone")
    .or("home_region.not.is.null,home_country.not.is.null");
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // One run per place, using the first timezone seen there for "today".
  const regions = new Map<
    string,
    { region: string | null; country: string | null; timezone: string | null }
  >();
  for (const row of (data ?? []) as {
    home_region: string | null;
    home_country: string | null;
    timezone: string | null;
  }[]) {
    const key = [row.home_region, row.home_country]
      .filter(Boolean)
      .join("|")
      .toLowerCase();
    if (key && !regions.has(key)) {
      regions.set(key, {
        region: row.home_region,
        country: row.home_country,
        timezone: row.timezone,
      });
    }
  }

  const jobs = [...regions.values()].flatMap(
    ({ region, country, timezone }) => {
      const today = todayIn(timezone);
      const nextWeek = parseDateString(today);
      nextWeek.setDate(nextWeek.getDate() + 7);
      return [today, formatDateString(nextWeek)].flatMap((plannedFor) =>
        PAGES_TO_WARM.map(async (page) => {
          const started = Date.now();
          const { suggestions } = await cachedDiscover(
            { region, country, plannedFor },
            today,
            page,
            { refresh: true },
          );
          return {
            region: region ?? country,
            plannedFor,
            page,
            count: suggestions.length,
            ms: Date.now() - started,
          };
        }),
      );
    },
  );

  const results = await Promise.allSettled(jobs);
  const warmed = results.flatMap((r) =>
    r.status === "fulfilled" ? [r.value] : [],
  );
  const failed = results.filter((r) => r.status === "rejected").length;
  return NextResponse.json(
    { success: failed === 0, regions: regions.size, warmed, failed },
    { status: failed > 0 && warmed.length === 0 ? 500 : 200 },
  );
}

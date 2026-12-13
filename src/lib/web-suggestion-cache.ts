import { getCache } from "@vercel/functions";
import {
  discoverNearby,
  suggestPlansFromWeb,
  type PlanSearchContext,
  type WebPlanSuggestion,
} from "@/lib/gemini";
import { formatDateString, parseDateString } from "@/lib/utils";

/**
 * Shared, server-side cache for web suggestions.
 *
 * A grounded Gemini search takes 6–14 seconds, and nothing about Discover is
 * personal: everyone in Chicago planning the same week gets the same feed. So
 * an answer is computed once per region and week, kept in Vercel's Runtime
 * Cache, and served to everyone after — and the warm-discover job computes it
 * before anyone asks. Search-as-you-type is keyed the same way, so a second
 * person typing "zoolights" doesn't wait either.
 *
 * Bump CACHE_VERSION whenever the suggestion shape or prompts change, so old
 * entries aren't served in the new shape.
 */
const CACHE_VERSION = "v2";
// A little over a day: the warm-up job refreshes these daily, and an entry
// shouldn't lapse in the hour before it does.
const DISCOVER_TTL_SECONDS = 30 * 60 * 60;
const SEARCH_TTL_SECONDS = 24 * 60 * 60;

const cache = getCache({ namespace: "web-suggestions" });

/** The same request arriving twice on one instance shares one search. */
const inFlight = new Map<string, Promise<WebPlanSuggestion[]>>();

function regionKey(context: PlanSearchContext): string {
  return [context.region, context.country]
    .filter(Boolean)
    .join("|")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The 7-day window a Discover request is about, which is also its cache key.
 *
 * Windows roll forward from today in whole weeks: days 0–6 are "this week",
 * 7–13 "next week". A calendar week would show mostly-past events by Sunday,
 * and its "next week" would overlap this one by six days. So the feed, the
 * add sheet's Discover tab for any day this week, and the warm-up job all
 * land on the same entry.
 */
export function discoverWindowStart(dateKey: string, today: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || dateKey <= today) return today;
  const start = parseDateString(today);
  const days = Math.round(
    (parseDateString(dateKey).getTime() - start.getTime()) / 86_400_000,
  );
  start.setDate(start.getDate() + 7 * Math.floor(days / 7));
  return formatDateString(start);
}

async function cached(
  key: string,
  ttl: number,
  compute: () => Promise<WebPlanSuggestion[]>,
  { refresh = false }: { refresh?: boolean } = {},
): Promise<{ suggestions: WebPlanSuggestion[]; hit: boolean }> {
  if (!refresh)
    try {
      const hit = (await cache.get(key)) as WebPlanSuggestion[] | null;
      if (Array.isArray(hit)) return { suggestions: hit, hit: true };
    } catch (error) {
      // A cache that can't be read is a slow request, not a failed one.
      console.error("Web suggestion cache read failed:", error);
    }

  let pending = inFlight.get(key);
  if (!pending) {
    pending = compute().finally(() => inFlight.delete(key));
    inFlight.set(key, pending);
  }
  const suggestions = await pending;
  // An empty answer is usually a hiccup, not the truth about a city's week;
  // don't pin it for a day.
  if (suggestions.length > 0) {
    await cache
      .set(key, suggestions, { ttl, name: key.split(":")[1] })
      .catch((error) =>
        console.error("Web suggestion cache write failed:", error),
      );
  }
  return { suggestions, hit: false };
}

export function cachedDiscover(
  context: PlanSearchContext,
  today: string,
  page: number,
  options?: { refresh?: boolean },
): Promise<{ suggestions: WebPlanSuggestion[]; hit: boolean }> {
  const start = discoverWindowStart(context.plannedFor ?? today, today);
  return cached(
    `${CACHE_VERSION}:discover:${regionKey(context)}:${start}:${page}`,
    DISCOVER_TTL_SECONDS,
    () => discoverNearby({ ...context, plannedFor: start }, page),
    options,
  );
}

export function cachedSearch(
  query: string,
  context: PlanSearchContext,
  today: string,
): Promise<{ suggestions: WebPlanSuggestion[]; hit: boolean }> {
  const week = discoverWindowStart(context.plannedFor ?? today, today);
  const normalized = query.toLowerCase().replace(/\s+/g, " ").trim();
  return cached(
    `${CACHE_VERSION}:search:${regionKey(context)}:${week}:${normalized}`,
    SEARCH_TTL_SECONDS,
    // Searches are keyed by week too, so the day inside it is only a hint.
    () => suggestPlansFromWeb(query, context),
  );
}

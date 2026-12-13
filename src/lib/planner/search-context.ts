import { getUserSettings } from "@/lib/supabase";
import type { PlanSearchContext } from "@/lib/gemini";
import { resolveTimeZone } from "@/lib/timezone";

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** Today's date where the user is, YYYY-MM-DD. */
export function todayIn(timeZone: string | null | undefined): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: resolveTimeZone(timeZone),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/**
 * Where the user is and what day it is for them, for looking things up on
 * their behalf. Best-effort: a settings read that fails just means a search
 * without a location.
 *
 * `today` is the browser's own date when it sent one — it knows better than
 * the server what day it is for the person holding it.
 */
export async function planSearchContext(
  userId: string,
  plannedFor: string | null,
  today?: string | null,
): Promise<PlanSearchContext & { today: string }> {
  const date = plannedFor && DATE_KEY.test(plannedFor) ? plannedFor : null;
  try {
    const settings = await getUserSettings(userId);
    return {
      region: settings?.home_region ?? null,
      country: settings?.home_country ?? null,
      plannedFor: date,
      today:
        today && DATE_KEY.test(today) ? today : todayIn(settings?.timezone),
    };
  } catch {
    return {
      plannedFor: date,
      today: today && DATE_KEY.test(today) ? today : todayIn(null),
    };
  }
}

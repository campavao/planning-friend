import { getUserSettings } from "@/lib/supabase";
import type { PlanSearchContext } from "@/lib/gemini";

/**
 * Where the user is, for looking things up on their behalf. Best-effort: a
 * settings read that fails just means a search without a location.
 */
export async function planSearchContext(
  userId: string,
  plannedFor: string | null,
): Promise<PlanSearchContext> {
  const date =
    plannedFor && /^\d{4}-\d{2}-\d{2}$/.test(plannedFor) ? plannedFor : null;
  try {
    const settings = await getUserSettings(userId);
    return {
      region: settings?.home_region ?? null,
      country: settings?.home_country ?? null,
      plannedFor: date,
    };
  } catch {
    return { plannedFor: date };
  }
}

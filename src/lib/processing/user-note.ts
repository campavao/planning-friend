import { SOURCE_MESSAGE_KEY } from "@/lib/constants";
import { parseEventDate } from "@/lib/event-date";
import { parsePlannedFor, type MultiItemAnalysisResult } from "@/lib/gemini";
import {
  DEFAULT_PLAN_TIME,
  formatTimeLabel,
  plannedDateFor,
} from "@/lib/plan-time";
import { todayIn } from "@/lib/planner/search-context";
import {
  addPlanItem,
  getOrCreateWeeklyPlan,
  getUserSettings,
  getWeekStart,
} from "@/lib/supabase";
import { bustCacheForWeek } from "@/lib/db/suggestions";
import { parseDateString } from "@/lib/utils";
import { notifyContentReady } from "@/lib/push-notifications";
import type { ProcessResult } from "./types";

export interface PlannedFor {
  date: string;
  time: string | null;
}

/**
 * What the person wrote around the link, with the link taken out: "check this
 * out https://… dec 30 at 2pm" → "check this out dec 30 at 2pm". Null when
 * the message was only the link.
 */
export function noteFromMessage(
  messageText: string | undefined,
  url?: string,
): string | null {
  if (!messageText) return null;
  let text = messageText;
  if (url) text = text.split(url).join(" ");
  text = text
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text || null;
}

/**
 * Read the note for when they're going, against the user's own today. Best
 * effort: a settings or model failure means no date, never a failed save.
 */
export async function readNoteDate(
  userId: string,
  note: string | null,
): Promise<PlannedFor | null> {
  if (!note) return null;
  let timeZone: string | undefined;
  try {
    timeZone = (await getUserSettings(userId))?.timezone ?? undefined;
  } catch {
    // fall through with UTC
  }
  return parsePlannedFor(note, todayIn(timeZone));
}

/** Categories where a date on the card means "when it happens". */
const DATED_CATEGORIES = new Set(["event", "date_idea", "travel"]);

/**
 * Stamp the note onto what the analysis found: kept on the item so a later
 * regenerate reads it again, and — for something that happens on a day — the
 * date and time they said, over whatever the page listed. Only a single item
 * gets the date; "these 5 spots, sat" doesn't say which one.
 */
export function applyNote(
  result: MultiItemAnalysisResult,
  note: string | null,
  plannedFor: PlannedFor | null,
): void {
  if (!note) return;
  for (const item of result.items ?? []) {
    item.data = {
      ...(item.data as Record<string, unknown>),
      [SOURCE_MESSAGE_KEY]: note,
    };
  }
  const [only] = result.items ?? [];
  if (
    plannedFor &&
    result.items?.length === 1 &&
    DATED_CATEGORIES.has(only.category)
  ) {
    only.data = {
      ...(only.data as Record<string, unknown>),
      date: plannedFor.date,
      ...(plannedFor.time ? { time: formatTimeLabel(plannedFor.time) } : {}),
    };
  }
}

/**
 * The time to plan it for: what they said, else the time the item itself
 * gives ("Doors 7:30 PM"), else the planner's usual evening slot.
 */
export function planTimeFor(
  plannedFor: PlannedFor,
  itemData: Record<string, unknown> | null | undefined,
): string {
  if (plannedFor.time) return plannedFor.time;
  const itemTime = typeof itemData?.time === "string" ? itemData.time : null;
  const parsed = itemTime ? parseEventDate(plannedFor.date, itemTime) : null;
  if (parsed && (parsed.getHours() !== 0 || parsed.getMinutes() !== 0)) {
    return `${String(parsed.getHours()).padStart(2, "0")}:${String(
      parsed.getMinutes(),
    ).padStart(2, "0")}`;
  }
  return DEFAULT_PLAN_TIME;
}

/**
 * Put a freshly saved item on the day the note named. Returns a label for
 * the notification ("Wed, Dec 30 at 2:00 PM"), or null if it couldn't.
 */
export async function planFromNote(
  userId: string,
  content: { id: string; data?: unknown },
  plannedFor: PlannedFor,
): Promise<string | null> {
  const time = planTimeFor(
    plannedFor,
    content.data as Record<string, unknown> | null,
  );
  const plannedDate = plannedDateFor(plannedFor.date, time);
  if (!plannedDate) return null;
  try {
    const weekStart = getWeekStart(parseDateString(plannedFor.date));
    const plan = await getOrCreateWeeklyPlan(userId, weekStart);
    await addPlanItem(plan.id, { contentId: content.id, plannedDate });
    bustCacheForWeek(userId, weekStart).catch(() => {});
  } catch (error) {
    console.error("Failed to plan item from the texted note:", error);
    return null;
  }
  const day = parseDateString(plannedFor.date).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  return `${day} at ${formatTimeLabel(time)}`;
}

/**
 * The texted note named a day: put the item on it, then send the one push
 * that says both things. A link that turned into a list isn't planned — the
 * note doesn't say which of them it meant.
 */
export async function planAndNotify(
  userId: string,
  result: ProcessResult,
  plannedFor: { date: string; time: string | null },
  options?: { silent?: boolean },
): Promise<void> {
  if (!("success" in result) || !result.success) return;
  const content = "content" in result ? result.content : null;
  const label = content
    ? await planFromNote(userId, content, plannedFor)
    : null;
  const first = content ?? ("contents" in result ? result.contents[0] : null);
  if (options?.silent || !first) return;
  try {
    await notifyContentReady(
      userId,
      first.id,
      "contents" in result && result.contents.length > 1
        ? `${first.title} (+${result.contents.length - 1} more)`
        : first.title,
      first.category,
      label,
    );
  } catch {
    // ignore
  }
}

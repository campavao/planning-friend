"use client";

import { formatDateString, parseDateString } from "@/lib/date-utils";
import { cn } from "@/lib/utils";

/**
 * The desktop planner's quieter details, in the spirit of a Hobonichi planner
 * rethought for a screen rather than drawn as paper: light numerals, softened
 * blue Saturdays and red Sundays, the moon's phase on the days it turns, and a
 * memo column with the month at a glance and a line to end the week on.
 */

/**
 * The planner's own palette — quiet hairlines instead of ruled paper, ink
 * that isn't quite black, and the calendar's blue Saturdays and red Sundays,
 * softened. Set as custom properties on the planner page itself rather than
 * in globals.css: a production build once shipped a stale globals.css, and
 * these went missing while the classes that use them didn't.
 */
export const PLANNER_THEME = {
  "--hairline": "#EEE9E1",
  "--ink": "#34383B",
  "--ink-soft": "#8D9196",
  "--sunday": "#C9574F",
  "--saturday": "#4F79AE",
  "--highlight": "rgba(240, 168, 104, 0.16)",
} as React.CSSProperties;

/** Saturday blue, Sunday red, everything else in ink. */
export function weekdayInk(weekday: number): string {
  if (weekday === 0) return "text-[var(--sunday)]";
  if (weekday === 6) return "text-[var(--saturday)]";
  return "text-[var(--ink)]";
}

const SYNODIC_MONTH = 29.530588853;
/** A new moon to count from: 2000-01-06 18:14 UTC. */
const KNOWN_NEW_MOON = Date.UTC(2000, 0, 6, 18, 14);

export type MoonPhase = "new" | "first" | "full" | "last";

/**
 * The moon's phase on a day, if it turns that day: "new", "first", "full" or
 * "last" quarter. Counted from a known new moon by the mean synodic month —
 * within a few hours of the almanac, which is plenty to mark the right day.
 */
export function moonPhaseOn(dateKey: string): MoonPhase | null {
  const [y, m, d] = dateKey.split("-").map(Number);
  // Noon, so the day is judged by its middle rather than its edge.
  const age =
    ((((Date.UTC(y, m - 1, d, 12) - KNOWN_NEW_MOON) / 86400000) %
      SYNODIC_MONTH) +
      SYNODIC_MONTH) %
    SYNODIC_MONTH;
  const near = (target: number) => {
    const delta = Math.abs(age - target);
    return Math.min(delta, SYNODIC_MONTH - delta) < 0.5;
  };
  if (near(0)) return "new";
  if (near(SYNODIC_MONTH / 4)) return "first";
  if (near(SYNODIC_MONTH / 2)) return "full";
  if (near((SYNODIC_MONTH * 3) / 4)) return "last";
  return null;
}

const MOON_LABEL: Record<MoonPhase, string> = {
  new: "New moon",
  first: "First quarter",
  full: "Full moon",
  last: "Last quarter",
};

/** A small moon, drawn rather than an emoji so it sits in the ink colours. */
function Moon({ phase }: { phase: MoonPhase }) {
  return (
    <svg
      viewBox="0 0 12 12"
      className="size-2.5 shrink-0 text-[var(--ink-soft)]"
      role="img"
      aria-label={MOON_LABEL[phase]}
    >
      <title>{MOON_LABEL[phase]}</title>
      <circle
        cx="6"
        cy="6"
        r="5"
        fill={phase === "new" ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1"
      />
      {phase === "first" && (
        <path d="M6 1 A5 5 0 0 1 6 11 Z" fill="currentColor" />
      )}
      {phase === "last" && (
        <path d="M6 1 A5 5 0 0 0 6 11 Z" fill="currentColor" />
      )}
    </svg>
  );
}

/** The top of a day's column: the date, light and large, and what's special. */
export function DayHeader({
  dateKey,
  dayOfMonth,
  monthShort,
  weekday,
  showMonth,
  isToday,
  aside,
}: {
  dateKey: string;
  dayOfMonth: number;
  monthShort: string;
  /** 0 = Sunday … 6 = Saturday. */
  weekday: number;
  /** The month name sits beside the 1st, and the first day of each week. */
  showMonth: boolean;
  isToday: boolean;
  /** Right-hand slot: a travel destination, etc. */
  aside?: React.ReactNode;
}) {
  const moon = moonPhaseOn(dateKey);
  return (
    <div className="flex h-11 items-center justify-between gap-1 px-2.5 pt-1">
      <div className="flex min-w-0 items-center gap-1.5">
        <span
          className={cn(
            "inline-flex h-8 min-w-8 items-center justify-center leading-none tabular-nums tracking-tight",
            isToday
              ? "rounded-full bg-[var(--primary)] px-1.5 text-[16px] font-medium text-white"
              : cn("text-[22px] font-light", weekdayInk(weekday)),
          )}
        >
          {dayOfMonth}
        </span>
        {isToday && <span className="sr-only">Today</span>}
        {showMonth && (
          <span className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[var(--ink-soft)]">
            {monthShort}
          </span>
        )}
        {moon && <Moon phase={moon} />}
      </div>
      <div className="flex min-w-0 items-center">{aside}</div>
    </div>
  );
}

/** Public-domain lines for the foot of the memo column — one per week. */
const WORDS_OF_THE_WEEK = [
  ["Well begun is half done.", "Aristotle"],
  ["Little by little, one travels far.", "J.R.R. Tolkien"],
  ["The secret of getting ahead is getting started.", "Mark Twain"],
  ["Nothing is worth more than this day.", "Goethe"],
  ["Do what you can, with what you have, where you are.", "Theodore Roosevelt"],
  [
    "One cannot think well, love well, sleep well, if one has not dined well.",
    "Virginia Woolf",
  ],
  ["Laughter is brightest where food is best.", "Irish proverb"],
  ["Adopt the pace of nature: her secret is patience.", "Ralph Waldo Emerson"],
  ["Every day is a journey, and the journey itself is home.", "Matsuo Bashō"],
  ["Plans are nothing; planning is everything.", "Dwight D. Eisenhower"],
  ["Live in each season as it passes.", "Henry David Thoreau"],
  ["Not all those who wander are lost.", "J.R.R. Tolkien"],
] as const;

/** ISO week number, for the top of the memo column. */
export function isoWeek(date: Date): number {
  const d = new Date(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()),
  );
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

/**
 * The eighth column, the week's margin: its number, the month with this week
 * picked out, whatever the week says about itself (the plant score), and a
 * line to end on.
 */
export function MemoColumn({
  weekStart,
  weekDateKeys,
  todayKey,
  children,
}: {
  weekStart: string;
  /** The seven days of this week. */
  weekDateKeys: string[];
  todayKey: string;
  children?: React.ReactNode;
}) {
  const start = parseDateString(weekStart);
  // The month the week is mostly in.
  const middle = new Date(start);
  middle.setDate(middle.getDate() + 3);
  const week = isoWeek(middle);
  const [words, by] =
    WORDS_OF_THE_WEEK[(week + middle.getFullYear()) % WORDS_OF_THE_WEEK.length];

  const year = middle.getFullYear();
  const monthIndex = middle.getMonth();
  const weekStartDay = start.getDay();
  const lead = (new Date(year, monthIndex, 1).getDay() - weekStartDay + 7) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push(formatDateString(new Date(year, monthIndex, d)));
  }
  const headers = Array.from({ length: 7 }, (_, i) => {
    const weekday = (weekStartDay + i) % 7;
    return { weekday, label: ["S", "M", "T", "W", "T", "F", "S"][weekday] };
  });
  const inWeek = new Set(weekDateKeys);

  return (
    <div className="flex h-full min-h-[200px] flex-col px-3 pb-3">
      <div className="flex h-11 items-center justify-between pt-1">
        <span className="text-[9px] font-semibold uppercase tracking-[0.2em] text-[var(--ink-soft)]">
          Memo
        </span>
        <span className="text-[10px] tabular-nums text-[var(--ink-soft)]">
          Week {week}
        </span>
      </div>

      <div className="mt-1">
        <p className="mb-1 text-[10px] font-medium text-[var(--ink)]">
          {middle.toLocaleDateString("en-US", { month: "long" })}
        </p>
        <div className="grid grid-cols-7 text-center text-[9px] leading-[15px] tabular-nums">
          {headers.map(({ weekday, label }, i) => (
            <span
              key={i}
              className={cn("font-medium opacity-60", weekdayInk(weekday))}
            >
              {label}
            </span>
          ))}
          {cells.map((key, i) => {
            if (!key) return <span key={`blank-${i}`} />;
            const date = parseDateString(key);
            const thisWeek = inWeek.has(key);
            // This week is one band across its row, rounded at its ends
            // (or where the month starts or stops inside it).
            const bandStart =
              thisWeek && (key === weekDateKeys[0] || date.getDate() === 1);
            const bandEnd =
              thisWeek &&
              (key === weekDateKeys[6] || date.getDate() === daysInMonth);
            return (
              <span
                key={key}
                className={cn(
                  thisWeek
                    ? cn(
                        "bg-[var(--highlight)] font-semibold",
                        weekdayInk(date.getDay()),
                      )
                    : "text-[var(--ink-soft)]/70",
                  bandStart && "rounded-l-full",
                  bandEnd && "rounded-r-full",
                  key === todayKey && "font-bold text-[var(--primary)]",
                )}
              >
                {date.getDate()}
              </span>
            );
          })}
        </div>
      </div>

      {children && <div className="mt-4 space-y-2">{children}</div>}

      <figure className="mt-auto pt-5">
        <blockquote className="font-display text-[11px] italic leading-snug text-[var(--ink-soft)]">
          {words}
        </blockquote>
        <figcaption className="mt-1 text-[8.5px] uppercase tracking-[0.14em] text-[var(--ink-soft)]/80">
          {by}
        </figcaption>
      </figure>
    </div>
  );
}

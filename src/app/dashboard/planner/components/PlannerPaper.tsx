"use client";

import { SmartImage } from "@/components/ui/smart-image";
import { categoryUI } from "@/lib/categories";
import { formatDateString, parseDateString } from "@/lib/date-utils";
import { cn } from "@/lib/utils";

/**
 * The desktop planner as a notebook — the pieces that make a week read like
 * a two-page spread in a Hobonichi-style planner: light numerals, blue
 * Saturdays and red Sundays, a hand-drawn ring around today, photos taped in,
 * and a memo column with the month at a glance.
 */

/** Saturday blue, Sunday red, everything else in ink. */
export function weekdayInk(weekday: number): string {
  if (weekday === 0) return "text-[var(--sunday)]";
  if (weekday === 6) return "text-[var(--saturday)]";
  return "text-[var(--ink)]";
}

/**
 * A pen ring around today's date — drawn, not a perfect circle: it overshoots
 * where it closes, the way a ring drawn in one stroke does.
 */
export function HandCircle({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 60 44"
      className={cn(
        "pointer-events-none absolute -left-1.5 -top-1.5 h-[calc(100%+12px)] w-[calc(100%+14px)] overflow-visible text-[var(--primary)]",
        className,
      )}
      preserveAspectRatio="none"
    >
      <path
        d="M41 5 C 24 1, 6 8, 5 22 C 4 36, 24 42, 38 39 C 52 36, 57 24, 52 13 C 48 6, 38 3, 27 5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
        pathLength={1}
        className="hand-draw"
      />
    </svg>
  );
}

/** The top of a day's column: the date, large and light, and where you are. */
export function PaperDayHeader({
  dayOfMonth,
  monthShort,
  weekday,
  showMonth,
  isToday,
  aside,
}: {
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
  return (
    <div className="flex h-[42px] items-end justify-between gap-1 border-b border-[var(--paper-rule)] px-3 pb-1">
      <div className="flex items-baseline gap-1.5">
        <span
          className={cn(
            "relative text-[26px] font-light leading-none tabular-nums tracking-tight",
            weekdayInk(weekday),
          )}
        >
          {dayOfMonth}
          {isToday && <HandCircle />}
        </span>
        {showMonth && (
          <span
            className={cn(
              "text-[9px] font-semibold uppercase tracking-[0.16em] text-[var(--ink-soft)]",
              // Clear of the ring's right edge.
              isToday && "ml-1",
            )}
          >
            {monthShort}
          </span>
        )}
        {isToday && <span className="sr-only">Today</span>}
      </div>
      <div className="flex min-w-0 items-center">{aside}</div>
    </div>
  );
}

/**
 * A photo taped into the column: a white-bordered print, tilted a little one
 * way or the other, with a strip of the category's washi tape across the top.
 */
export function TapedPhoto({
  src,
  category,
  index,
}: {
  src: string;
  category: string | null | undefined;
  index: number;
}) {
  const ui = categoryUI(category ?? "other");
  const tilt = index % 2 === 0 ? "-rotate-[1.5deg]" : "rotate-[1.25deg]";
  const tapeTilt = index % 2 === 0 ? "rotate-[-5deg]" : "rotate-[4deg]";
  return (
    <div
      className={cn(
        "pointer-events-none relative mx-auto mb-1 mt-2.5 w-[88%] bg-white p-[3px] shadow-[0_1px_3px_rgba(60,50,40,0.18)] transition-transform duration-300 group-hover:rotate-0",
        tilt,
      )}
    >
      <SmartImage
        src={src}
        category={category}
        className="aspect-[4/3] w-full"
      />
      <span
        aria-hidden
        className={cn(
          "washi-tape absolute -top-2 left-1/2 h-3.5 w-12 -translate-x-1/2",
          ui.bg,
          tapeTilt,
        )}
      />
    </div>
  );
}

/** Public-domain lines for the foot of the memo page — one per week. */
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
  ["The way to get started is to quit talking and begin doing.", "Walt Disney"],
  ["Live in each season as it passes.", "Henry David Thoreau"],
] as const;

/** ISO week number, for the corner of the memo page. */
function isoWeek(date: Date): number {
  const d = new Date(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()),
  );
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

/**
 * The eighth column: the page's own margin. Week number, the month with this
 * week marked in it, whatever the week says about itself (the plant score),
 * and a line to end on.
 */
export function MemoColumn({
  weekStart,
  weekDateKeys,
  todayKey,
  children,
}: {
  weekStart: string;
  /** The seven days on this spread. */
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

  const month = (() => {
    const first = new Date(middle.getFullYear(), middle.getMonth(), 1);
    const weekStartDay = start.getDay();
    const lead = (first.getDay() - weekStartDay + 7) % 7;
    const daysInMonth = new Date(
      middle.getFullYear(),
      middle.getMonth() + 1,
      0,
    ).getDate();
    const cells: (string | null)[] = Array.from({ length: lead }, () => null);
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push(
        formatDateString(new Date(middle.getFullYear(), middle.getMonth(), d)),
      );
    }
    const headers = Array.from({ length: 7 }, (_, i) => {
      const weekday = (weekStartDay + i) % 7;
      return {
        weekday,
        label: ["S", "M", "T", "W", "T", "F", "S"][weekday],
      };
    });
    return {
      name: middle.toLocaleDateString("en-US", { month: "long" }),
      cells,
      headers,
    };
  })();

  const inWeek = new Set(weekDateKeys);

  return (
    <div className="flex h-full min-h-[224px] flex-col px-2 pb-2">
      <div className="flex h-[42px] items-end justify-between border-b border-[var(--paper-rule)] pb-1.5">
        <span className="text-[9px] font-semibold uppercase tracking-[0.2em] text-[var(--ink-soft)]">
          Memo
        </span>
        <span className="text-[11px] font-medium tabular-nums text-[var(--ink-soft)]">
          W{week}
        </span>
      </div>

      {/* The month, with this week's row picked out like a highlighter. */}
      <div className="mt-2">
        <p className="mb-1 text-[10px] font-semibold text-[var(--ink)]">
          {month.name}
        </p>
        <div className="grid grid-cols-7 text-center text-[8.5px] leading-[13px] tabular-nums">
          {month.headers.map(({ weekday, label }, i) => (
            <span
              key={i}
              className={cn("font-semibold", weekdayInk(weekday), "opacity-70")}
            >
              {label}
            </span>
          ))}
          {month.cells.map((key, i) => {
            if (!key) return <span key={`blank-${i}`} />;
            const date = parseDateString(key);
            const thisWeek = inWeek.has(key);
            return (
              <span
                key={key}
                className={cn(
                  weekdayInk(date.getDay()),
                  thisWeek && "bg-[var(--highlighter)]",
                  key === todayKey &&
                    "rounded-full font-bold text-[var(--primary)] ring-1 ring-[var(--primary)]",
                )}
              >
                {date.getDate()}
              </span>
            );
          })}
        </div>
      </div>

      {children && <div className="mt-3 space-y-2">{children}</div>}

      <figure className="mt-auto pt-4">
        <blockquote className="font-display text-[11px] italic leading-snug text-[var(--ink)]/80">
          &ldquo;{words}&rdquo;
        </blockquote>
        <figcaption className="mt-0.5 text-[9px] uppercase tracking-[0.12em] text-[var(--ink-soft)]">
          {by}
        </figcaption>
      </figure>
    </div>
  );
}

"use client";

import { Badge } from "@/components/ui/badge";
import { SmartImage } from "@/components/ui/smart-image";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  usePlanner,
  type PlanItemWithSharing,
} from "@/hooks/usePlanner";
import type { Content, SharedPlanItem, Tag } from "@/lib/supabase";
import { formatDateString, parseDateString } from "@/lib/date-utils";
import {
  ArrowRight,
  ChevronDown,
  Hand,
  Pencil,
  PenLine,
  Plus,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { type ElementType, useMemo, useState } from "react";
import { categoryUI } from "@/lib/categories";
import { TypeChip } from "@/components/type-chip";
import { SlideOpen } from "@/components/slide-open";
import { planItemMeta } from "@/lib/plan-item-details";
import { PlanItemDetails } from "./PlanItemDetails";
import { SuggestionStrip } from "./SuggestionStrip";
import { WeekPlantScore } from "./WeekPlantScore";
import { DayHeader, MemoColumn } from "./PlannerPaper";
import {
  formatItemTime,
  getItemDateKey,
  shouldShowSuggestions,
} from "@/lib/plan-dates";
import { summarizeWeekPlants } from "@/lib/week-plants";
import { travelDestination } from "@/lib/attributes";
import { Plane } from "lucide-react";

type ContentWithTags = Content & { tags?: Tag[] };

type DisplayItem = (PlanItemWithSharing | SharedPlanItem) & {
  isSharedWithMe?: boolean;
};

export interface WeekSectionProps {
  weekStart: string;
  enabled: boolean;
  days: string[];
  daysFull: string[];
  contentById: Map<string, ContentWithTags>;
  highlightDate: string | null;
  /** Dismissed suggestion keys, `${weekStart}:${dayIndex}:${contentId}` */
  dismissedSuggestions: Set<string>;
  /** User turned suggestions off for the whole planner (PLA-42). */
  suggestionsHidden?: boolean;
  /** `${weekStart}:${dayIndex}` of the day whose suggestions are refreshing */
  refreshingKey: string | null;
  registerDayElement: (dateKey: string, el: HTMLElement | null) => void;
  onOpenAdd: (dateKey: string) => void;
  onOpenEdit: (item: PlanItemWithSharing, dateKey: string) => void;
  onOpenShare: (item: PlanItemWithSharing) => void;
  onLeaveShared: (itemId: string, weekStart: string) => void;
  onShareAutoEvent: (item: PlanItemWithSharing, weekStart: string) => void;
  onAddSuggestion: (
    contentId: string,
    dayIndex: number,
    weekStart: string,
  ) => void;
  onDismissSuggestion: (
    contentId: string,
    dayIndex: number,
    weekStart: string,
  ) => void;
  onRefreshSuggestions: (dayIndex: number, weekStart: string) => void;
}

function getHiddenAutoEvents(weekStart: string): Set<string> {
  try {
    const stored = localStorage.getItem(`hidden-auto-events-${weekStart}`);
    return stored ? new Set(JSON.parse(stored)) : new Set();
  } catch {
    return new Set();
  }
}

/**
 * Makes a card's summary expand on tap, the way CardLink makes a content card
 * navigate: a button stretched over the region rather than wrapped around it,
 * because the card's Share/Edit buttons sit inside the same box and a button
 * can't contain buttons. Those lift above it with z-10.
 */
function ExpandToggle({
  expanded,
  label,
  onToggle,
  hidden = false,
}: {
  expanded: boolean;
  label: string;
  onToggle: () => void;
  /**
   * A second tap target for the same card — the row the chevron sits in.
   * Kept out of the accessibility tree and the tab order so a screen reader
   * meets one toggle per card, not two.
   */
  hidden?: boolean;
}) {
  return (
    <button
      type="button"
      aria-expanded={expanded}
      aria-label={`${expanded ? "Collapse" : "Expand"} ${label}`}
      aria-hidden={hidden || undefined}
      tabIndex={hidden ? -1 : undefined}
      onClick={onToggle}
      className="absolute inset-0 rounded-[inherit] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
    />
  );
}

/** One of a card's own buttons — Share, Edit, Leave, Hide. */
interface CardAction {
  key: string;
  icon: ElementType;
  title: string;
  /** Shown beside the icon; icon-only buttons are named by `title`. */
  label?: string;
  /** A count in a small bubble on the button — how many people it's shared with. */
  badge?: number;
  onClick: () => void;
}

/**
 * The row at the foot of a mobile card: the one fact worth knowing without
 * opening it (cook time, venue — see planItemMeta) on the left, then its own
 * buttons — raised, and lifted above the stretched toggle — and the chevron
 * that says the card opens. `expanded` is null for a card with nothing to open.
 */
function CardActionRow({
  meta,
  actions,
  expanded,
}: {
  meta?: string;
  actions: CardAction[];
  expanded: boolean | null;
}) {
  return (
    <div className="mt-2.5 flex items-center gap-2">
      <span className="flex-1 min-w-0 truncate text-xs text-muted-foreground">
        {meta}
      </span>
      <span className="relative z-10 flex items-center gap-1.5">
        {actions.map((action) => (
          <button
            key={action.key}
            type="button"
            onClick={action.onClick}
            title={action.title}
            aria-label={action.label ? undefined : action.title}
            className={`surface-raised relative flex h-7 items-center gap-1 rounded-full text-[11px] font-semibold transition-transform active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${
              action.label ? "px-2.5" : "w-7 justify-center"
            }`}
          >
            <action.icon className="size-3.5" />
            {action.label}
            {!!action.badge && (
              <span
                aria-hidden
                className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--primary)] px-1 text-[9px] font-bold text-white"
              >
                {action.badge}
              </span>
            )}
          </button>
        ))}
      </span>
      {expanded !== null && <ExpandChevron expanded={expanded} />}
    </div>
  );
}

function ExpandChevron({
  expanded,
  className = "w-4 h-4",
}: {
  expanded: boolean;
  className?: string;
}) {
  return (
    <ChevronDown
      aria-hidden
      className={`${className} mt-0.5 shrink-0 text-muted-foreground transition-transform ${
        expanded ? "rotate-180" : ""
      }`}
    />
  );
}

export function WeekSection({
  weekStart,
  enabled,
  days,
  daysFull,
  contentById,
  highlightDate,
  dismissedSuggestions,
  suggestionsHidden = false,
  refreshingKey,
  registerDayElement,
  onOpenAdd,
  onOpenEdit,
  onOpenShare,
  onLeaveShared,
  onShareAutoEvent,
  onAddSuggestion,
  onDismissSuggestion,
  onRefreshSuggestions,
}: WeekSectionProps) {
  const { data } = usePlanner(weekStart, { enabled });

  // Lazy init is enough: WeekSection is keyed by weekStart, so a week
  // change always remounts with a fresh read from localStorage.
  const [hiddenAutoEvents, setHiddenAutoEvents] = useState<Set<string>>(() =>
    typeof window === "undefined" ? new Set() : getHiddenAutoEvents(weekStart),
  );

  const hideAutoEvent = (contentId: string) => {
    setHiddenAutoEvents((prev) => {
      const next = new Set(prev);
      next.add(contentId);
      try {
        localStorage.setItem(
          `hidden-auto-events-${weekStart}`,
          JSON.stringify([...next]),
        );
      } catch {}
      return next;
    });
  };

  // Item ids, not per-layout: only one of the mobile and desktop trees is
  // ever visible, and a card opened on one should stay open across a resize.
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const toggleExpanded = (itemId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  };

  const todayKey = formatDateString(new Date());
  const tomorrowKey = (() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return formatDateString(d);
  })();

  const dayInfos = useMemo(() => {
    const start = parseDateString(weekStart);
    return days.map((_, dayIndex) => {
      const date = new Date(start);
      date.setDate(date.getDate() + dayIndex);
      return {
        dayIndex,
        dateKey: formatDateString(date),
        dayOfMonth: date.getDate(),
        weekday: date.getDay(),
        monthShort: date.toLocaleDateString("en-US", { month: "short" }),
      };
    });
  }, [weekStart, days]);

  const isCurrentWeek = dayInfos.some((d) => d.dateKey === todayKey);

  const weekRangeLabel = useMemo(() => {
    const start = parseDateString(weekStart);
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    const fmt = (d: Date) =>
      d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    const yearSuffix =
      end.getFullYear() !== new Date().getFullYear()
        ? `, ${end.getFullYear()}`
        : "";
    return `${fmt(start)} - ${fmt(end)}${yearSuffix}`;
  }, [weekStart]);

  const suggestions = data?.suggestions ?? {};
  const suggestionsMeta = data?.suggestionsMeta ?? {
    enabled: false,
    emptyPool: false,
    poolSize: 0,
  };

  const filterPicksForDay = (dayIndex: number) => {
    const list = suggestions[dayIndex] ?? [];
    return list.filter(
      (p) =>
        !dismissedSuggestions.has(`${weekStart}:${dayIndex}:${p.contentId}`),
    );
  };

  const itemsByDay = useMemo(() => {
    const planItems: PlanItemWithSharing[] = (data?.plan?.items || []).filter(
      (item) =>
        !item.is_auto_event || !hiddenAutoEvents.has(item.content_id || ""),
    );
    const sharedItemsList: SharedPlanItem[] = data?.sharedItems || [];
    const byDay: Record<number, DisplayItem[]> = {};
    for (const { dayIndex, dateKey } of dayInfos) {
      const ownItems: DisplayItem[] = planItems
        .filter((item) => getItemDateKey(item) === dateKey)
        .map((item) => ({ ...item, isSharedWithMe: false }));
      const sharedItems: DisplayItem[] = sharedItemsList
        .filter((item) => getItemDateKey(item) === dateKey)
        .map((item) => ({ ...item, isSharedWithMe: true }));
      byDay[dayIndex] = [...ownItems, ...sharedItems];
    }
    return byDay;
  }, [data?.plan?.items, data?.sharedItems, hiddenAutoEvents, dayInfos]);

  // Where each day is, when a travel item says so. First one wins: two trips
  // on one day is a connection, and naming the origin would be wrong.
  const destinationByDay = useMemo(() => {
    const out: Record<number, string> = {};
    for (const { dayIndex } of dayInfos) {
      for (const item of itemsByDay[dayIndex] ?? []) {
        if (item.content?.category !== "travel") continue;
        const place = travelDestination(
          item.content.data as Record<string, unknown>,
        );
        if (place) {
          out[dayIndex] = place;
          break;
        }
      }
    }
    return out;
  }, [dayInfos, itemsByDay]);

  const sharedCount = data?.sharedItems?.length ?? 0;
  const loading = !data;

  // Day order matters: summarizeWeekPlants credits each plant to the first
  // meal that brought it, so it has to see the week the way the calendar
  // reads it rather than the order the two queries happened to return.
  const plantSummary = useMemo(
    () =>
      summarizeWeekPlants(
        dayInfos.flatMap(({ dayIndex }) => itemsByDay[dayIndex] ?? []),
      ),
    [dayInfos, itemsByDay],
  );
  // A week with no meals in it has nothing to score, and a zero would read as
  // a bad week rather than an empty one.
  const showPlantScore =
    !loading && (plantSummary.count > 0 || plantSummary.unscoredMeals > 0);

  return (
    <section className="mb-8 md:mb-4" data-week={weekStart}>
      {/* Week label (mobile only — desktop reads as a continuous calendar) */}
      <div className="mb-2 flex md:hidden items-center gap-2 flex-wrap">
        <h2 className="text-base font-semibold text-muted-foreground">
          {weekRangeLabel}
        </h2>
        {isCurrentWeek && (
          <Badge className="bg-[var(--accent-light)] text-[var(--accent-foreground)] text-xs px-2 py-0.5">
            This Week
          </Badge>
        )}
        {sharedCount > 0 && (
          <Badge variant="date" className="text-xs px-2 py-0.5">
            <Users className="w-3 h-3" />
            {sharedCount} shared
          </Badge>
        )}
        {showPlantScore && (
          <WeekPlantScore
            summary={plantSummary}
            weekRangeLabel={weekRangeLabel}
          />
        )}
      </div>

      {/* Mobile reads like a calendar's day view: rows split by hairlines,
          not a stack of floating cards. Desktop is one quiet sheet per week:
          seven days split by hairlines, and the week's memo in the eighth. */}
      <div className="relative grid grid-cols-1 md:grid-cols-8 md:overflow-hidden md:rounded-2xl md:border md:border-[var(--hairline)] md:bg-[var(--card)] md:shadow-[0_1px_2px_rgba(45,52,54,0.03)]">
        {dayInfos.map(({ dayIndex, dateKey, dayOfMonth, weekday, monthShort }) => {
          const isToday = dateKey === todayKey;
          const isHighlighted = highlightDate === dateKey;
          const dayRefreshing = refreshingKey === `${weekStart}:${dayIndex}`;
          const dayPicks = filterPicksForDay(dayIndex);
          const showSuggestions = shouldShowSuggestions(
            suggestionsHidden,
            itemsByDay[dayIndex].length,
          );

          return (
            <Card
              key={dateKey}
              id={`day-${dateKey}`}
              ref={(el: HTMLDivElement | null) =>
                registerDayElement(dateKey, el)
              }
              className={`max-md:rounded-none max-md:bg-transparent max-md:shadow-none md:min-w-0 md:rounded-none md:border-r md:border-[var(--hairline)] md:bg-transparent md:shadow-none ${
                isHighlighted
                  ? "md:bg-[var(--highlight)] max-md:bg-[var(--accent-light)]/40"
                  : ""
              }`}
            >
              {/* Mobile Layout: like the hour labels in a calendar's day
                  view — a small, light date at the start of the hairline that
                  opens the day, with the day's cards full width beneath it. */}
              <div className="md:hidden">
                <div className="flex items-center gap-2 pt-2">
                  <span
                    className={`text-[11px] leading-none whitespace-nowrap ${
                      isToday
                        ? "font-semibold text-[var(--primary)]"
                        : "text-muted-foreground"
                    }`}
                    aria-label={
                      isToday
                        ? `${daysFull[dayIndex]} ${dayOfMonth}, today`
                        : `${daysFull[dayIndex]} ${dayOfMonth}`
                    }
                  >
                    {isToday
                      ? "Today · "
                      : dateKey === tomorrowKey
                        ? "Tomorrow · "
                        : ""}
                    {days[dayIndex]} {dayOfMonth}
                  </span>
                  <span
                    aria-hidden
                    className={`h-px flex-1 ${
                      isToday ? "bg-[var(--primary)]/50" : "bg-[var(--border)]"
                    }`}
                  />
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="-mr-1 size-7 rounded-full text-muted-foreground/70 hover:bg-[var(--muted)]"
                    onClick={() => onOpenAdd(dateKey)}
                    title={`Add to ${daysFull[dayIndex]}`}
                    aria-label={`Add to ${daysFull[dayIndex]}`}
                  >
                    <Plus className="size-3.5" />
                  </Button>
                </div>
                {/* A little room on the right and top for each card's
                    thumbnail, which overhangs its corner. */}
                <div
                  className={`pr-2 ${
                    itemsByDay[dayIndex].length > 0 ? "pt-5 pb-4" : "pt-1 pb-3"
                  }`}
                >
                  {destinationByDay[dayIndex] && (
                    <Badge
                      variant="travel"
                      className="mb-3 text-[10px] px-1.5 py-0.5 max-w-full"
                    >
                      <Plane className="w-2.5 h-2.5 shrink-0" />
                      <span className="truncate">
                        {destinationByDay[dayIndex]}
                      </span>
                    </Badge>
                  )}

                  {loading ? (
                    <div className="space-y-2">
                      <Skeleton className="h-16 rounded-xl" />
                    </div>
                  ) : (
                    // Roomier than desktop: each card's thumbnail pops out
                    // past its top edge, into the gap above.
                    <div className="space-y-4">
                      {itemsByDay[dayIndex].map((item, itemIndex) => {
                        const isShared = item.isSharedWithMe;
                        const isAutoEvent =
                          !isShared &&
                          (item as PlanItemWithSharing).is_auto_event;
                        const sharedItem = isShared
                          ? (item as SharedPlanItem)
                          : null;
                        const ownItem = !isShared
                          ? (item as PlanItemWithSharing)
                          : null;
                        const isQuickNote = !item.content_id && item.note_title;
                        const plannedTimeLabel = formatItemTime(item);
                        const isExpanded = expandedIds.has(item.id);

                        // The card's own buttons, raised in the row at its
                        // foot. Icon-only: the row also carries the card's
                        // meta line, and labels would crowd it out.
                        const cardActions: CardAction[] = isAutoEvent
                          ? [
                              {
                                key: "share",
                                icon: Users,
                                title: "Share",
                                onClick: () =>
                                  onShareAutoEvent(ownItem!, weekStart),
                              },
                              {
                                key: "hide",
                                icon: X,
                                title: "Hide from plan",
                                onClick: () => hideAutoEvent(item.content_id!),
                              },
                            ]
                          : isShared
                            ? [
                                {
                                  key: "leave",
                                  icon: Hand,
                                  title: "Leave",
                                  onClick: () =>
                                    onLeaveShared(item.id, weekStart),
                                },
                              ]
                            : [
                                {
                                  key: "share",
                                  icon: Users,
                                  badge: ownItem?.shared_with?.length,
                                  title: ownItem?.shared_with?.length
                                    ? `Shared with ${ownItem.shared_with.length}`
                                    : "Share",
                                  onClick: () => onOpenShare(ownItem!),
                                },
                                {
                                  key: "edit",
                                  icon: Pencil,
                                  title: "Edit",
                                  onClick: () => onOpenEdit(ownItem!, dateKey),
                                },
                              ];

                        const topRow = (
                          <div className="flex items-center gap-1.5 flex-wrap mb-2">
                            <TypeChip
                              category={
                                isQuickNote
                                  ? "note"
                                  : item.content?.category || "other"
                              }
                              time={plannedTimeLabel}
                              className="h-7 px-2.5 text-[11px]"
                            />
                            {isShared && (
                              <span className="surface-inset rounded-full px-2.5 py-1 text-[10px] font-medium">
                                from {sharedItem?.owner_name}
                              </span>
                            )}
                          </div>
                        );

                        // Mobile cards share one header, open or closed: the
                        // top of the item page — serif title beside a square
                        // thumbnail, on the category's tint. Opening only
                        // slides the details in underneath, so the card grows
                        // rather than changing shape.
                        if (isQuickNote) {
                          // A note with no body has nothing to expand into.
                          const canExpand = !!item.notes?.trim();
                          return (
                            <div
                              key={item.id}
                              className="group bg-[var(--accent-light)] rounded-xl overflow-hidden border border-[var(--border)]"
                            >
                              <div className="relative px-4 pt-4 pb-3">
                                {canExpand && (
                                  <ExpandToggle
                                    expanded={isExpanded}
                                    label={item.note_title!}
                                    onToggle={() => toggleExpanded(item.id)}
                                  />
                                )}
                                {topRow}
                                <h3 className="font-display text-[17px] font-semibold leading-snug">
                                  {item.note_title}
                                </h3>
                                <CardActionRow
                                  actions={cardActions}
                                  expanded={canExpand ? isExpanded : null}
                                />
                              </div>
                              {canExpand && (
                                <SlideOpen open={isExpanded} className="bg-white">
                                  <div className="px-4 py-3">
                                    <PlanItemDetails
                                      item={item}
                                      weekStart={weekStart}
                                    />
                                  </div>
                                </SlideOpen>
                              )}
                            </div>
                          );
                        }

                        const title = item.content?.title ?? "item";

                        // Content item display (mobile)
                        return (
                          <div
                            key={item.id}
                            // The tint is the header's: the details slide in
                            // on white below it.
                            className={`group rounded-xl border border-[var(--border)] ${
                              categoryUI(item.content?.category || "other").bg
                            }`}
                          >
                            <div className="relative flex gap-3.5 px-4 pt-4 items-start">
                              <ExpandToggle
                                expanded={isExpanded}
                                label={title}
                                onToggle={() => toggleExpanded(item.id)}
                              />
                              <div className="flex-1 min-w-0">
                                {topRow}
                                {/* Item-page serif, a size down: a planner card
                                    is a row in a list, and at the page's size
                                    most titles took two lines. */}
                                <h3
                                  className={`font-display text-[17px] font-semibold leading-snug ${
                                    isExpanded ? "" : "line-clamp-2"
                                  }`}
                                >
                                  {title}
                                </h3>
                              </div>
                              {item.content?.thumbnail_url && (
                                // Pops out past the card's corner, tilted like
                                // a photo tucked into it — alternating so a
                                // day's stack doesn't lean one way. Taps pass
                                // through to the toggle underneath.
                                <SmartImage
                                  src={item.content.thumbnail_url}
                                  category={item.content.category}
                                  className={`pointer-events-none w-30 h-30 -mt-7 -mr-6 rounded-2xl border-[3px] border-white shadow-[var(--shadow-lg)] transition-transform duration-300 ease-out motion-reduce:transition-none ${
                                    itemIndex % 2 === 0
                                      ? "rotate-[5deg] group-hover:rotate-[8deg]"
                                      : "-rotate-[4deg] group-hover:-rotate-[7deg]"
                                  }`}
                                />
                              )}
                            </div>
                            <div className="relative px-4 pb-3">
                              <ExpandToggle
                                expanded={isExpanded}
                                label={title}
                                onToggle={() => toggleExpanded(item.id)}
                                hidden
                              />
                              <CardActionRow
                                meta={planItemMeta(item)}
                                actions={cardActions}
                                expanded={isExpanded}
                              />
                            </div>
                            <SlideOpen
                              open={isExpanded}
                              // The card's own corner (rounded-xl) less its
                              // 1px border, so the white sits inside the curve.
                              // The card can't clip it: its thumbnail overhangs.
                              className="bg-white rounded-b-[calc(var(--radius-xl)-1px)]"
                            >
                              <PlanItemDetails item={item} weekStart={weekStart} />
                              <div className="px-4 pb-4 pt-1">
                                <Button
                                  asChild
                                  variant="ghost"
                                  size="sm"
                                  className="surface-raised rounded-full px-3.5 text-[var(--primary)] hover:bg-[var(--card)] hover:text-[var(--primary)] active:translate-y-px"
                                >
                                  <Link
                                    href={`/dashboard/${item.content_id}?from=planner&week=${weekStart}`}
                                  >
                                    Open
                                    <ArrowRight className="size-3.5" />
                                  </Link>
                                </Button>
                              </div>
                            </SlideOpen>
                          </div>
                        );
                      })}

                      {/* An empty day says so, quietly, rather than leaving a
                          bare line — and the line is the way to fill it. */}
                      {itemsByDay[dayIndex].length === 0 &&
                        !(showSuggestions && suggestionsMeta.enabled) && (
                        <button
                          type="button"
                          onClick={() => onOpenAdd(dateKey)}
                          className="text-xs text-muted-foreground/80 hover:text-[var(--primary)] transition-colors"
                        >
                          Nothing planned
                        </button>
                      )}

                      {/* With suggestions off the strip only says the day is
                          empty, which the line above already does quietly. */}
                      {showSuggestions && suggestionsMeta.enabled && (
                        <SuggestionStrip
                          dayIndex={dayIndex}
                          picks={dayPicks}
                          contentById={contentById}
                          weekStart={weekStart}
                          onAdd={(contentId, di) =>
                            onAddSuggestion(contentId, di, weekStart)
                          }
                          onDismiss={(contentId, di) =>
                            onDismissSuggestion(contentId, di, weekStart)
                          }
                          onRefresh={(di) =>
                            onRefreshSuggestions(di, weekStart)
                          }
                          isRefreshing={dayRefreshing}
                          emptyPool={suggestionsMeta.emptyPool}
                          featureEnabled={suggestionsMeta.enabled}
                          loading={loading}
                          layout="mobile"
                        />
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Desktop Layout */}
              <div className="hidden md:block">
                <DayHeader
                  dateKey={dateKey}
                  dayOfMonth={dayOfMonth}
                  monthShort={monthShort}
                  weekday={weekday}
                  showMonth={dayOfMonth === 1 || dayIndex === 0}
                  isToday={isToday}
                  aside={
                    destinationByDay[dayIndex] ? (
                      <span
                        className="inline-flex min-w-0 items-center gap-0.5 text-[10px] font-medium text-[var(--travel)]"
                        title={destinationByDay[dayIndex]}
                      >
                        <Plane className="size-2.5 shrink-0" />
                        <span className="truncate">
                          {destinationByDay[dayIndex]}
                        </span>
                      </span>
                    ) : null
                  }
                />

                <CardContent className="min-h-[168px] space-y-1 px-1.5 pb-2 pt-1">
                  {loading ? (
                    <div className="space-y-2 pt-1">
                      <Skeleton className="h-16 rounded-lg" />
                      <Skeleton className="h-8 rounded-lg" />
                    </div>
                  ) : (
                    <>
                      {itemsByDay[dayIndex].map((item) => {
                        const isShared = item.isSharedWithMe;
                        const isAutoEvent =
                          !isShared &&
                          (item as PlanItemWithSharing).is_auto_event;
                        const sharedItem = isShared
                          ? (item as SharedPlanItem)
                          : null;
                        const ownItem = !isShared
                          ? (item as PlanItemWithSharing)
                          : null;
                        const isQuickNote = !item.content_id && item.note_title;
                        const plannedTimeLabel = formatItemTime(item);
                        const isExpanded = expandedIds.has(item.id);

                        // Hover actions, shared by notes and saved items.
                        // Stop the click reaching the row's expand toggle.
                        const stop =
                          (fn: () => void) => (e: React.MouseEvent) => {
                            e.preventDefault();
                            e.stopPropagation();
                            fn();
                          };
                        const actionClass =
                          "inline-flex h-5 items-center gap-0.5 rounded-md bg-[var(--card)] px-1 text-[9px] font-semibold text-[var(--ink-soft)] shadow-[0_0_0_1px_var(--hairline),0_1px_2px_rgba(45,52,54,0.06)] hover:text-[var(--ink)]";
                        const actions = (
                          <div className="absolute right-0.5 top-0.5 z-10 flex gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                            {isAutoEvent ? (
                              <>
                                <button
                                  type="button"
                                  onClick={stop(() =>
                                    onShareAutoEvent(ownItem!, weekStart),
                                  )}
                                  className={actionClass}
                                  title="Share"
                                >
                                  <Users className="size-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={stop(() =>
                                    hideAutoEvent(item.content_id!),
                                  )}
                                  className={actionClass}
                                  title="Hide from plan"
                                >
                                  <X className="size-3" />
                                </button>
                              </>
                            ) : isShared ? (
                              <button
                                type="button"
                                onClick={stop(() =>
                                  onLeaveShared(item.id, weekStart),
                                )}
                                className={actionClass}
                                title="Leave"
                              >
                                <Hand className="size-3" />
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={stop(() => onOpenShare(ownItem!))}
                                  className={actionClass}
                                  title={
                                    ownItem?.shared_with?.length
                                      ? `Shared with ${ownItem.shared_with.length}`
                                      : "Share"
                                  }
                                >
                                  <Users className="size-3" />
                                  {!!ownItem?.shared_with?.length &&
                                    ownItem.shared_with.length}
                                </button>
                                <button
                                  type="button"
                                  onClick={stop(() =>
                                    onOpenEdit(ownItem!, dateKey),
                                  )}
                                  className={actionClass}
                                  title="Edit"
                                >
                                  <Pencil className="size-3" />
                                </button>
                              </>
                            )}
                          </div>
                        );

                        // A line in the planner: the time in the margin, a
                        // dot in the category's colour, then the entry.
                        const ui = categoryUI(
                          isQuickNote ? "other" : item.content?.category || "other",
                        );
                        const title = isQuickNote
                          ? item.note_title!
                          : item.content?.title;
                        const canExpand = isQuickNote
                          ? !!item.notes?.trim()
                          : true;

                        return (
                          <div
                            key={item.id}
                            className="group relative rounded-lg px-1.5 py-1.5 transition-colors hover:bg-[var(--background)]"
                          >
                            {canExpand && (
                              <ExpandToggle
                                expanded={isExpanded}
                                label={title ?? "item"}
                                onToggle={() => toggleExpanded(item.id)}
                              />
                            )}
                            {(plannedTimeLabel || isShared) && (
                              <p className="mb-0.5 flex min-w-0 items-center gap-1 text-[10px] leading-[14px] tabular-nums text-[var(--ink-soft)]">
                                {plannedTimeLabel && (
                                  <span className="shrink-0 whitespace-nowrap">
                                    {plannedTimeLabel}
                                  </span>
                                )}
                                {isShared && (
                                  <span className="min-w-0 truncate">
                                    {plannedTimeLabel ? "· " : ""}from{" "}
                                    {sharedItem?.owner_name}
                                  </span>
                                )}
                              </p>
                            )}
                            <p className="flex items-start gap-2 text-[12.5px] leading-[17px] text-[var(--ink)]">
                              {isQuickNote ? (
                                <PenLine
                                  aria-label="Note"
                                  className="mt-[3px] size-2.5 shrink-0 text-[var(--accent)]"
                                />
                              ) : (
                                <>
                                  {/* A small photo stands in for the dot
                                      where the columns are wide enough: it
                                      says what the thing is without
                                      shouting. */}
                                  {item.content?.thumbnail_url && (
                                    <SmartImage
                                      src={item.content.thumbnail_url}
                                      category={item.content.category}
                                      className="mt-px hidden size-7 rounded-md xl:block"
                                      iconClassName="size-3"
                                    />
                                  )}
                                  <span
                                    aria-label={ui.label}
                                    className={`mt-[5px] size-[7px] shrink-0 rounded-full bg-current ${ui.text} ${
                                      item.content?.thumbnail_url ? "xl:hidden" : ""
                                    }`}
                                  />
                                </>
                              )}
                              <span
                                lang="en"
                                className={`min-w-0 flex-1 break-words hyphens-auto ${
                                  isExpanded ? "" : "line-clamp-3"
                                } ${isQuickNote ? "" : "font-medium"}`}
                              >
                                {title}
                              </span>
                            </p>
                            {canExpand && (
                              // Above the stretched toggle, so the Maps and
                              // Open links inside take their own taps.
                              <SlideOpen open={isExpanded}>
                                <div className="relative z-10 mt-1.5 border-t border-[var(--hairline)] pt-1.5">
                                  <PlanItemDetails
                                    item={item}
                                    weekStart={weekStart}
                                    compact
                                  />
                                </div>
                              </SlideOpen>
                            )}
                            {actions}
                          </div>
                        );
                      })}

                      {showSuggestions && (
                        <SuggestionStrip
                          dayIndex={dayIndex}
                          picks={dayPicks}
                          contentById={contentById}
                          weekStart={weekStart}
                          onAdd={(contentId, di) =>
                            onAddSuggestion(contentId, di, weekStart)
                          }
                          onDismiss={(contentId, di) =>
                            onDismissSuggestion(contentId, di, weekStart)
                          }
                          onRefresh={(di) =>
                            onRefreshSuggestions(di, weekStart)
                          }
                          isRefreshing={dayRefreshing}
                          emptyPool={suggestionsMeta.emptyPool}
                          featureEnabled={suggestionsMeta.enabled}
                          loading={loading}
                          layout="desktop"
                        />
                      )}

                      {/* A blank line waiting to be written on. */}
                      <button
                        type="button"
                        onClick={() => onOpenAdd(dateKey)}
                        aria-label={`Add to ${daysFull[dayIndex]}`}
                        className="group/add flex h-[14px] w-full items-center gap-1 rounded-sm px-1 text-[10px] text-[var(--ink-soft)]/60 transition-colors hover:text-[var(--primary)] focus-visible:text-[var(--primary)] focus-visible:outline-none"
                      >
                        <Plus className="size-3" />
                        <span className="opacity-0 transition-opacity group-hover/add:opacity-100 group-focus-visible/add:opacity-100">
                          add
                        </span>
                      </button>
                    </>
                  )}
                </CardContent>
              </div>
            </Card>
          );
        })}
        <div className="hidden bg-[var(--background)]/60 md:block">
          <MemoColumn
            weekStart={weekStart}
            weekDateKeys={dayInfos.map((d) => d.dateKey)}
            todayKey={todayKey}
          >
            {showPlantScore && (
              <WeekPlantScore
                summary={plantSummary}
                weekRangeLabel={weekRangeLabel}
              />
            )}
            {sharedCount > 0 && (
              <p className="flex items-center gap-1 text-[10px] text-[var(--ink-soft)]">
                <Users className="size-3" />
                {sharedCount} shared with you
              </p>
            )}
          </MemoColumn>
        </div>
      </div>
    </section>
  );
}

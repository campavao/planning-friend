"use client";

import { TimeChips } from "@/components/time-chips";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { SmartImage } from "@/components/ui/smart-image";
import { WeekStrip } from "@/components/week-strip";
import {
  describeSuggestion,
  useDiscoverFeed,
  useLinkPreview,
  webSuggestionKey,
  type WebSuggestion,
} from "@/hooks/useWebSuggestions";
import { PLANNER_LIBRARY_KEY } from "@/hooks/usePlanner";
import { categoryUI } from "@/lib/categories";
import type { Content } from "@/lib/supabase";
import {
  formatDateString,
  getWeekStartDay,
  parseDateString,
} from "@/lib/date-utils";
import {
  DEFAULT_PLAN_TIME,
  describeTime,
  plannedDateFor,
  shortDayLabel,
} from "@/lib/plan-time";
import { cn } from "@/lib/utils";
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  CalendarCheck,
  CalendarClock,
  CalendarPlus,
  ChevronDown,
  ExternalLink,
  Loader2,
  MapPin,
  RefreshCw,
  Share2,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useSWRConfig } from "swr";

/** What has happened to a suggestion on this visit. */
interface SlideState {
  status: "idle" | "saving" | "saved" | "planning" | "planned" | "error";
  contentId?: string;
  plannedFor?: string;
  error?: string;
}

function addDays(dateKey: string, days: number): string {
  const date = parseDateString(dateKey);
  date.setDate(date.getDate() + days);
  return formatDateString(date);
}

/** Turn a suggestion into a saved card — the research happens server-side. */
async function saveSuggestion(
  suggestion: WebSuggestion,
  plannedFor: string,
): Promise<Content> {
  const res = await fetch("/api/content", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      suggestion: {
        title: suggestion.title,
        detail: describeSuggestion(suggestion) || undefined,
        url: suggestion.url,
        image: suggestion.image,
      },
      plannedFor,
    }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    contents?: Content[];
    error?: string;
  };
  if (!res.ok || !body.contents?.[0]) {
    throw new Error(body.error || "Couldn’t save it");
  }
  return body.contents[0];
}

async function planContent(contentId: string, plannedDate: string) {
  const res = await fetch("/api/planner", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contentId, plannedDate }),
  });
  if (!res.ok) throw new Error("Saved, but couldn’t add it to the day");
}

function DiscoverFeed() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const todayKey = useMemo(() => formatDateString(new Date()), []);
  const requested = searchParams.get("date");
  const startDate =
    requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) && requested >= todayKey
      ? requested
      : todayKey;
  const [week, setWeek] = useState<"this" | "next">("this");
  const dateKey = week === "this" ? startDate : addDays(startDate, 7);
  const weekStartDay = useMemo(() => getWeekStartDay(), []);

  const feed = useDiscoverFeed(dateKey);
  const [states, setStates] = useState<Record<string, SlideState>>({});
  const [planning, setPlanning] = useState<WebSuggestion | null>(null);
  const [planDay, setPlanDay] = useState(dateKey);
  const [planTime, setPlanTime] = useState(DEFAULT_PLAN_TIME);
  const { mutate } = useSWRConfig();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  // Two slides from the end, ask for the next page.
  const { loadMore, exhausted, loadingMore } = feed;
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || exhausted) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !loadingMore) loadMore();
      },
      { root: scrollerRef.current, rootMargin: "200% 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [exhausted, loadingMore, loadMore, feed.suggestions.length]);

  const setState = (key: string, next: SlideState) =>
    setStates((prev) => ({ ...prev, [key]: next }));

  const refreshPlanner = () =>
    mutate(
      (key) =>
        typeof key === "string" &&
        (key === PLANNER_LIBRARY_KEY || key.startsWith("/api/planner?")),
    );

  const save = async (suggestion: WebSuggestion) => {
    const key = webSuggestionKey(suggestion);
    const current = states[key];
    if (current?.contentId) return current.contentId;
    setState(key, { status: "saving" });
    try {
      const content = await saveSuggestion(suggestion, dateKey);
      setState(key, { status: "saved", contentId: content.id });
      refreshPlanner();
      return content.id;
    } catch (error) {
      setState(key, {
        status: "error",
        error: error instanceof Error ? error.message : "Couldn’t save it",
      });
      return null;
    }
  };

  const plan = async (suggestion: WebSuggestion, day: string, time: string) => {
    const key = webSuggestionKey(suggestion);
    const existing = states[key]?.contentId;
    setState(key, { status: "planning", contentId: existing });
    try {
      const contentId = existing ?? (await saveSuggestion(suggestion, day)).id;
      const plannedDate = plannedDateFor(day, time);
      if (!plannedDate) throw new Error("Pick a day");
      await planContent(contentId, plannedDate);
      setState(key, { status: "planned", contentId, plannedFor: day });
      refreshPlanner();
    } catch (error) {
      setState(key, {
        status: "error",
        contentId: existing,
        error: error instanceof Error ? error.message : "Couldn’t plan it",
      });
    }
  };

  const openPlan = (suggestion: WebSuggestion) => {
    setPlanDay(dateKey);
    setPlanTime(DEFAULT_PLAN_TIME);
    setPlanning(suggestion);
  };

  return (
    <main className="fixed inset-0 bg-black text-white">
      {/* Over the feed, like TikTok's: back, where, which week. */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 bg-gradient-to-b from-black/60 to-transparent pb-10 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="pointer-events-auto mx-auto flex max-w-lg items-center gap-2 px-3">
          <button
            type="button"
            onClick={() =>
              window.history.length > 1
                ? router.back()
                : router.push("/dashboard")
            }
            aria-label="Back"
            className="inline-flex size-10 items-center justify-center rounded-full bg-white/10 backdrop-blur-md"
          >
            <ArrowLeft className="size-5" />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-xl font-semibold leading-tight">
              Discover
            </h1>
            {feed.region && (
              <p className="flex items-center gap-1 truncate text-xs text-white/70">
                <MapPin className="size-3" />
                Near {feed.region}
              </p>
            )}
          </div>
          <div
            role="tablist"
            aria-label="Week"
            className="flex rounded-full bg-white/10 p-1 text-[13px] font-medium backdrop-blur-md"
          >
            {(["this", "next"] as const).map((w) => (
              <button
                key={w}
                type="button"
                role="tab"
                aria-selected={week === w}
                onClick={() => {
                  setWeek(w);
                  scrollerRef.current?.scrollTo({ top: 0 });
                }}
                className={cn(
                  "rounded-full px-3 py-1 transition-colors",
                  week === w ? "bg-white text-black" : "text-white/80",
                )}
              >
                {w === "this" ? "This week" : "Next week"}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div
        ref={scrollerRef}
        className="hide-scrollbar h-full snap-y snap-mandatory overflow-y-scroll overscroll-contain"
      >
        {feed.loading ? (
          <LoadingSlide />
        ) : !feed.region && !feed.error ? (
          <MessageSlide
            title="Where should we look?"
            body="Add your city in Settings to see what’s on near you."
            action={
              <Link href="/dashboard/settings">
                <Button>Open Settings</Button>
              </Link>
            }
          />
        ) : feed.error && feed.suggestions.length === 0 ? (
          <MessageSlide
            title="Couldn’t search right now"
            body="Give it another go in a moment."
            action={
              <Button onClick={feed.refresh}>
                <RefreshCw className="size-4" />
                Try again
              </Button>
            }
          />
        ) : (
          <>
            {feed.suggestions.map((suggestion, index) => {
              const key = webSuggestionKey(suggestion);
              return (
                <Slide
                  key={key}
                  suggestion={suggestion}
                  state={states[key] ?? { status: "idle" }}
                  onSave={() => save(suggestion)}
                  onPlan={() => openPlan(suggestion)}
                  first={index === 0}
                />
              );
            })}
            <div ref={sentinelRef} aria-hidden />
            {exhausted ? (
              <MessageSlide
                title="That’s everything for now"
                body="Check back later in the week, or look at next week."
                action={
                  week === "this" ? (
                    <Button
                      onClick={() => {
                        setWeek("next");
                        scrollerRef.current?.scrollTo({ top: 0 });
                      }}
                    >
                      See next week
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <LoadingSlide more />
            )}
          </>
        )}
      </div>

      {planning && (
        <Sheet
          open
          onOpenChange={(open) => !open && setPlanning(null)}
          title={`Plan ${planning.title}`}
          subtitle={
            [planning.when, planning.where].filter(Boolean).join(" · ") ||
            planning.detail
          }
          top={
            <>
              <WeekStrip
                value={planDay}
                onChange={setPlanDay}
                weekStartDay={weekStartDay}
                minDate={todayKey}
              />
              <TimeChips value={planTime} onChange={setPlanTime} />
            </>
          }
          footer={
            <Button
              className="w-full"
              onClick={() => {
                plan(planning, planDay, planTime);
                setPlanning(null);
              }}
            >
              <CalendarPlus className="size-4" />
              Add to {shortDayLabel(planDay)} · {describeTime(planTime)}
            </Button>
          }
        />
      )}
    </main>
  );
}

/** One thing to do, filling the screen. */
function Slide({
  suggestion,
  state,
  onSave,
  onPlan,
  first,
}: {
  suggestion: WebSuggestion;
  state: SlideState;
  onSave: () => void;
  onPlan: () => void;
  first: boolean;
}) {
  const { preview, loading } = useLinkPreview(suggestion.url);
  const image = preview?.image ?? suggestion.image;
  const ui = categoryUI(suggestion.category);
  const description = suggestion.description ?? preview?.description;
  const busy = state.status === "saving" || state.status === "planning";
  const saved =
    state.status === "saved" ||
    state.status === "planned" ||
    (state.status === "planning" && !!state.contentId);

  const share = async () => {
    const text = [suggestion.title, suggestion.detail]
      .filter(Boolean)
      .join(" — ");
    try {
      if (navigator.share) {
        await navigator.share({
          title: suggestion.title,
          text,
          url: suggestion.url,
        });
      } else {
        await navigator.clipboard.writeText(
          suggestion.url ? `${text}\n${suggestion.url}` : text,
        );
      }
    } catch {
      // Dismissed the share sheet; nothing to do.
    }
  };

  return (
    <section
      className="relative h-[100dvh] w-full snap-start snap-always overflow-hidden"
      aria-label={suggestion.title}
    >
      {/* The picture, full-bleed; its own blurred copy fills the edges a
          landscape photo leaves on a tall screen. */}
      {loading && !suggestion.image ? (
        <span className="absolute inset-0 animate-pulse bg-white/5" />
      ) : (
        <>
          <SmartImage
            src={image}
            category={suggestion.category}
            className="absolute inset-0 scale-110 opacity-60 blur-2xl"
            fallback={
              <span
                className={cn(
                  "absolute inset-0 bg-gradient-to-br from-[var(--primary)] to-black",
                )}
              />
            }
          />
          <SmartImage
            src={image}
            alt={suggestion.title}
            category={suggestion.category}
            className="absolute inset-x-0 top-0 mx-auto h-[72%] max-w-lg [mask-image:linear-gradient(to_bottom,black_65%,transparent)]"
            fallback={
              <span className="absolute inset-0 flex items-center justify-center">
                <ui.icon className="size-24 text-white/25" strokeWidth={1.25} />
              </span>
            }
          />
        </>
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent" />

      <div className="absolute inset-x-0 bottom-0 mx-auto flex max-w-lg items-end gap-4 px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div className="min-w-0 flex-1 space-y-2 pb-1">
          {/* When first, and loudest: it's what decides whether this is
              something to do this week at all. */}
          <div className="flex flex-wrap items-center gap-2">
            {suggestion.when && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-sm font-bold text-black shadow-lg">
                <CalendarClock className="size-4 text-[var(--primary)]" />
                {suggestion.when}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide backdrop-blur-md">
              <ui.icon className="size-3.5" />
              {ui.label}
            </span>
          </div>
          <h2 className="font-display text-[28px] font-semibold leading-[1.1] drop-shadow">
            {suggestion.title}
          </h2>
          {(suggestion.where || suggestion.detail) && (
            <p className="flex flex-wrap items-center gap-x-1.5 text-sm font-medium text-white/90">
              {suggestion.where && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="size-3.5" />
                  {suggestion.where}
                </span>
              )}
              {suggestion.where && suggestion.detail && (
                <span aria-hidden className="text-white/50">
                  ·
                </span>
              )}
              {suggestion.detail && <span>{suggestion.detail}</span>}
            </p>
          )}
          {description && (
            <p className="line-clamp-3 text-sm leading-snug text-white/75">
              {description}
            </p>
          )}
          {state.status !== "idle" && <StatusPill state={state} />}
          {first && state.status === "idle" && (
            <p className="flex items-center gap-1 pt-1 text-xs text-white/50">
              <ChevronDown className="size-3.5 animate-bounce" />
              Swipe for more
            </p>
          )}
        </div>

        {/* The actions, stacked down the right like TikTok's. */}
        <div className="flex shrink-0 flex-col items-center gap-4 pb-1">
          <SlideAction
            label={state.status === "planned" ? "Planned" : "Plan"}
            onClick={onPlan}
            disabled={busy}
            active={state.status === "planned"}
            icon={
              state.status === "planning" ? (
                <Loader2 className="size-6 animate-spin" />
              ) : state.status === "planned" ? (
                <CalendarCheck className="size-6" />
              ) : (
                <CalendarPlus className="size-6" />
              )
            }
          />
          <SlideAction
            label={saved ? "Saved" : "Save"}
            onClick={onSave}
            disabled={busy || saved}
            active={saved}
            icon={
              state.status === "saving" ? (
                <Loader2 className="size-6 animate-spin" />
              ) : saved ? (
                <BookmarkCheck className="size-6" />
              ) : (
                <Bookmark className="size-6" />
              )
            }
          />
          {suggestion.url && (
            <SlideAction
              label="Website"
              href={suggestion.url}
              icon={<ExternalLink className="size-6" />}
            />
          )}
          <SlideAction
            label="Share"
            onClick={share}
            icon={<Share2 className="size-6" />}
          />
        </div>
      </div>
    </section>
  );
}

function StatusPill({ state }: { state: SlideState }) {
  const text =
    state.status === "saving"
      ? "Looking it up and making a card…"
      : state.status === "planning"
        ? "Making a card and adding it to your plan…"
        : state.status === "error"
          ? state.error
          : null;
  if (state.status === "planned" && state.plannedFor) {
    return (
      <Link
        href={`/dashboard/planner?date=${state.plannedFor}`}
        className="inline-flex items-center gap-1.5 rounded-full bg-[var(--secondary-dark)] px-3 py-1.5 text-xs font-semibold"
      >
        <CalendarCheck className="size-3.5" />
        On your plan for {shortDayLabel(state.plannedFor)} · View
      </Link>
    );
  }
  if (state.status === "saved" && state.contentId) {
    return (
      <Link
        href={`/dashboard/${state.contentId}`}
        className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold backdrop-blur-md"
      >
        <BookmarkCheck className="size-3.5" />
        Saved to your collection · View
      </Link>
    );
  }
  if (!text) return null;
  return (
    <p
      role={state.status === "error" ? "alert" : "status"}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium backdrop-blur-md",
        state.status === "error" ? "bg-red-500/80" : "bg-white/15",
      )}
    >
      {state.status !== "error" && (
        <Loader2 className="size-3.5 animate-spin" />
      )}
      {text}
    </p>
  );
}

function SlideAction({
  label,
  icon,
  onClick,
  href,
  disabled,
  active,
}: {
  label: string;
  icon: React.ReactNode;
  onClick?: () => void;
  href?: string;
  disabled?: boolean;
  active?: boolean;
}) {
  const circle = cn(
    "flex size-12 items-center justify-center rounded-full backdrop-blur-md transition-transform active:scale-90",
    active ? "bg-[var(--primary)]" : "bg-white/15",
  );
  const body = (
    <>
      <span className={circle}>{icon}</span>
      <span className="text-[11px] font-semibold drop-shadow">{label}</span>
    </>
  );
  const className =
    "flex flex-col items-center gap-1 disabled:opacity-60 focus-visible:outline-none";
  return href ? (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
    >
      {body}
    </a>
  ) : (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={className}
    >
      {body}
    </button>
  );
}

function LoadingSlide({ more = false }: { more?: boolean }) {
  return (
    <section className="relative flex h-[100dvh] snap-start flex-col items-center justify-center gap-3 overflow-hidden">
      <span className="absolute inset-0 animate-pulse bg-white/5" />
      <Loader2 className="relative size-8 animate-spin text-white/70" />
      <p className="relative text-sm text-white/70">
        {more ? "Finding more…" : "Searching what’s on near you…"}
      </p>
    </section>
  );
}

function MessageSlide({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: React.ReactNode;
}) {
  return (
    <section className="flex h-[100dvh] snap-start flex-col items-center justify-center gap-3 px-8 text-center">
      <h2 className="font-display text-2xl font-semibold">{title}</h2>
      <p className="text-sm text-white/70">{body}</p>
      {action}
    </section>
  );
}

export default function DiscoverPage() {
  return (
    <Suspense fallback={<main className="fixed inset-0 bg-black" />}>
      <DiscoverFeed />
    </Suspense>
  );
}

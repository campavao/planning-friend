"use client";

import { AddToggle } from "@/components/add-toggle";
import { SheetSection } from "@/components/ui/sheet";
import { categoryUI } from "@/lib/categories";
import type { ContentCategory } from "@/lib/supabase";
import { fetcher } from "@/lib/swr-config";
import { Globe, Link2, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import useSWR from "swr";

export interface WebSuggestion {
  title: string;
  detail: string;
  category: ContentCategory;
}

interface WebSuggestionsResponse {
  suggestions: WebSuggestion[];
  region: string | null;
}

/** Wait for the typing to stop before asking the web: each ask is a search. */
const DEBOUNCE_MS = 600;
const MIN_QUERY = 3;

/** The first http(s) link in what was typed or pasted, if there is one. */
export function findLink(text: string): string | null {
  const match = text.match(/https?:\/\/[^\s<>"']+/i);
  return match ? match[0] : null;
}

/** Stable key for a suggestion's row state (pending, added). */
export function webSuggestionKey(suggestion: WebSuggestion): string {
  return `web:${suggestion.title}`;
}

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

/** Real places and events matching what was typed, for the planning day. */
export function useWebSuggestions(
  query: string,
  dateKey: string | null,
  enabled: boolean,
) {
  const debounced = useDebounced(query.trim(), DEBOUNCE_MS);
  // Typing ahead of the debounce counts as loading, so the section doesn't
  // flash the previous word's answers as if they were for this one.
  const settled = debounced === query.trim();
  const active =
    enabled &&
    !!dateKey &&
    debounced.length >= MIN_QUERY &&
    !findLink(debounced);
  const { data, error, isLoading } = useSWR<WebSuggestionsResponse>(
    active
      ? `/api/planner/web-suggestions?q=${encodeURIComponent(
          debounced,
        )}&date=${dateKey}`
      : null,
    fetcher,
    { revalidateOnFocus: false, dedupingInterval: 60_000 },
  );
  return {
    active: enabled && query.trim().length >= MIN_QUERY && !findLink(query),
    loading: !settled || isLoading,
    suggestions: settled ? (data?.suggestions ?? []) : [],
    error: !!error,
  };
}

/** What's on near the user around the planning day — the Discover tab. */
export function useDiscover(dateKey: string | null, enabled: boolean) {
  const { data, error, isLoading, isValidating, mutate } =
    useSWR<WebSuggestionsResponse>(
      enabled && dateKey
        ? `/api/planner/web-suggestions?discover=1&date=${dateKey}`
        : null,
      fetcher,
      { revalidateOnFocus: false, dedupingInterval: 10 * 60_000 },
    );
  return {
    loading: isLoading,
    refreshing: isValidating && !isLoading,
    suggestions: data?.suggestions ?? [],
    region: data?.region ?? null,
    error: !!error,
    refresh: () => mutate(),
  };
}

function SkeletonRows({ count }: { count: number }) {
  return (
    <ul aria-hidden className="divide-y divide-[var(--border)]">
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className="flex items-center gap-3 px-4 py-2.5">
          <span className="size-11 shrink-0 animate-pulse rounded-xl bg-[var(--muted)]" />
          <span className="flex-1 space-y-1.5">
            <span className="block h-3.5 w-2/5 animate-pulse rounded bg-[var(--muted)]" />
            <span className="block h-3 w-3/5 animate-pulse rounded bg-[var(--muted)]" />
          </span>
        </li>
      ))}
    </ul>
  );
}

/** One suggestion: the category's icon, name, the one-line detail, and +. */
function WebRow({
  suggestion,
  added,
  pending,
  error,
  onToggle,
  index,
}: {
  suggestion: WebSuggestion;
  added: boolean;
  pending: boolean;
  error: string | null;
  onToggle: () => void;
  index: number;
}) {
  const ui = categoryUI(suggestion.category);
  const Icon = ui.icon;
  return (
    <li
      className={`sheet-row-in flex items-center gap-3 px-4 py-2.5 transition-colors duration-300 ${
        added ? "bg-[var(--meal-bg)]/60" : ""
      }`}
      style={{ "--i": index } as React.CSSProperties}
    >
      <span
        className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${ui.bg}`}
      >
        <Icon className={`size-5 ${ui.text}`} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="line-clamp-1 text-[15px] font-medium">
          {suggestion.title}
        </p>
        <p
          className={`line-clamp-2 text-xs ${
            error ? "text-destructive" : "text-muted-foreground"
          }`}
        >
          {error ??
            (pending
              ? "Looking it up and making a card…"
              : suggestion.detail || ui.label)}
        </p>
      </div>
      <AddToggle
        added={added}
        pending={pending}
        label={suggestion.title}
        onToggle={onToggle}
      />
    </li>
  );
}

interface RowState {
  isAdded: (key: string) => boolean;
  pendingKey: string | null;
  errors: Record<string, string>;
  onToggle: (key: string, suggestion: WebSuggestion) => void;
}

/** Search results from the web, under the collection's own results. */
export function WebResults({
  query,
  dateKey,
  enabled,
  rows,
}: {
  query: string;
  dateKey: string | null;
  enabled: boolean;
  rows: RowState;
}) {
  const web = useWebSuggestions(query, dateKey, enabled);
  if (!web.active) return null;
  if (!web.loading && (web.error || web.suggestions.length === 0)) return null;

  return (
    <SheetSection
      label={
        <span className="inline-flex items-center gap-1.5">
          <Globe className="size-3.5" />
          From the web
        </span>
      }
    >
      {web.loading ? (
        <SkeletonRows count={2} />
      ) : (
        <ul className="divide-y divide-[var(--border)]">
          {web.suggestions.map((suggestion, index) => {
            const key = webSuggestionKey(suggestion);
            return (
              <WebRow
                key={key}
                index={index}
                suggestion={suggestion}
                added={rows.isAdded(key)}
                pending={rows.pendingKey === key}
                error={rows.errors[key] ?? null}
                onToggle={() => rows.onToggle(key, suggestion)}
              />
            );
          })}
        </ul>
      )}
    </SheetSection>
  );
}

/** The Discover tab: what's on near the user, ready to put on the day. */
export function DiscoverList({
  dateKey,
  dayLabel,
  rows,
}: {
  dateKey: string;
  dayLabel: string;
  rows: RowState;
}) {
  const discover = useDiscover(dateKey, true);

  if (!discover.loading && !discover.error && !discover.region) {
    return (
      <div className="px-6 py-10 text-center text-sm text-muted-foreground">
        <p className="font-medium text-foreground">Where should we look?</p>
        <p className="mt-1">
          Add your city in{" "}
          <Link
            href="/dashboard/settings"
            className="text-[var(--primary)] underline"
          >
            Settings
          </Link>{" "}
          to see what&rsquo;s on near you.
        </p>
      </div>
    );
  }

  return (
    <SheetSection
      label={
        discover.region
          ? `Around ${dayLabel} near ${discover.region}`
          : `Around ${dayLabel}`
      }
      action={
        <button
          type="button"
          onClick={discover.refresh}
          disabled={discover.loading || discover.refreshing}
          className="inline-flex items-center gap-1 text-[13px] font-semibold text-[var(--primary)] disabled:opacity-50"
        >
          <RefreshCw
            className={`size-3.5 ${discover.refreshing ? "animate-spin" : ""}`}
          />
          Refresh
        </button>
      }
    >
      {discover.loading ? (
        <>
          <p className="px-4 pb-1 text-xs text-muted-foreground">
            Searching what&rsquo;s on…
          </p>
          <SkeletonRows count={5} />
        </>
      ) : discover.error || discover.suggestions.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted-foreground">
          {discover.error
            ? "Couldn’t search right now."
            : "Nothing turned up for this week."}
        </p>
      ) : (
        <ul className="divide-y divide-[var(--border)]">
          {discover.suggestions.map((suggestion, index) => {
            const key = webSuggestionKey(suggestion);
            return (
              <WebRow
                key={key}
                index={index}
                suggestion={suggestion}
                added={rows.isAdded(key)}
                pending={rows.pendingKey === key}
                error={rows.errors[key] ?? null}
                onToggle={() => rows.onToggle(key, suggestion)}
              />
            );
          })}
        </ul>
      )}
      <div className="h-4" />
    </SheetSection>
  );
}

/** A pasted link: save it to the collection and put it on the day. */
export function LinkRow({
  url,
  added,
  pending,
  error,
  dayLabel,
  onSave,
}: {
  url: string;
  added: boolean;
  pending: boolean;
  error: string | null;
  dayLabel: string;
  onSave: () => void;
}) {
  let host = url;
  try {
    host = new URL(url).hostname.replace(/^www\./, "");
  } catch {}
  return (
    <SheetSection label="Link">
      <div
        className={`flex items-center gap-3 px-4 py-2.5 ${
          added ? "bg-[var(--meal-bg)]/60" : ""
        }`}
      >
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-light)]">
          <Link2 className="size-5 text-[var(--primary)]" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="line-clamp-1 text-[15px] font-medium">
            {added
              ? `Saved and added to ${dayLabel}`
              : `Make a card from ${host}`}
          </p>
          <p
            className={`line-clamp-2 text-xs ${
              error ? "text-destructive" : "text-muted-foreground"
            }`}
          >
            {error ??
              (pending
                ? "Reading the link — this can take a little while…"
                : added
                  ? "It’s in your collection too"
                  : `Saves it to your collection and adds it to ${dayLabel}`)}
          </p>
        </div>
        <AddToggle
          added={added}
          pending={pending}
          label={`link from ${host}`}
          onToggle={onSave}
        />
      </div>
    </SheetSection>
  );
}

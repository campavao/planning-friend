"use client";

import { formatDateString } from "@/lib/date-utils";
import type { ContentCategory } from "@/lib/supabase";
import { fetcher } from "@/lib/swr-config";
import { useEffect, useState } from "react";
import useSWR from "swr";
import useSWRInfinite from "swr/infinite";

/** Something real, found on the web, that could go on a day. */
export interface WebSuggestion {
  title: string;
  detail: string;
  category: ContentCategory;
  /** When it's on, at a glance: "Thru Dec 24", "Sat 7:30pm". */
  when?: string;
  /** Venue or neighborhood. */
  where?: string;
  description?: string;
  url?: string;
  image?: string;
}

interface WebSuggestionsResponse {
  suggestions: WebSuggestion[];
  region: string | null;
}

export interface LinkPreview {
  url: string;
  title?: string;
  description?: string;
  image?: string;
  siteName?: string;
}

/** Wait for the typing to stop before asking the web: each ask is a search. */
const DEBOUNCE_MS = 600;
const MIN_QUERY = 3;

/** The first http(s) link in what was typed or pasted, if there is one. */
export function findLink(text: string): string | null {
  const match = text.match(/https?:\/\/[^\s<>"']+/i);
  return match ? match[0] : null;
}

/**
 * The browser's own date. The server keys Discover's shared cache on the
 * week as the user sees it, and only the browser knows what day that is.
 */
function today(): string {
  return formatDateString(new Date());
}

/** The URL for one page of Discover — shared by the feed and the prefetch. */
export function discoverPageKey(dateKey: string, page: number): string {
  return `/api/planner/web-suggestions?discover=1&date=${dateKey}&page=${page}&today=${today()}`;
}

/**
 * Start the first page of Discover loading before it's opened. The response
 * is browser-cacheable for ten minutes, so when the feed asks for the same
 * URL it's already there — and if the server had to search, that wait
 * happened while the user was still on the home screen.
 */
export function prefetchDiscover(): void {
  const key = discoverPageKey(today(), 0);
  fetch(key, { priority: "low" } as RequestInit).catch(() => {});
}

/** A suggestion's one-line context for research: what, when and where. */
export function describeSuggestion(suggestion: WebSuggestion): string {
  return [suggestion.detail, suggestion.when, suggestion.where]
    .filter(Boolean)
    .join(" · ");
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
        )}&date=${dateKey}&today=${today()}`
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
      enabled && dateKey ? discoverPageKey(dateKey, 0) : null,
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

/**
 * The Discover feed: pages of things on near the user, each page asking for
 * ones the earlier pages didn't already show.
 */
export function useDiscoverFeed(dateKey: string) {
  const { data, error, isLoading, isValidating, size, setSize, mutate } =
    useSWRInfinite<WebSuggestionsResponse>(
      (index, previous) => {
        if (previous && previous.suggestions.length === 0) return null;
        return discoverPageKey(dateKey, index);
      },
      fetcher,
      { revalidateOnFocus: false, revalidateFirstPage: false },
    );
  const seen = new Set<string>();
  const suggestions: WebSuggestion[] = [];
  for (const page of data ?? []) {
    for (const s of page.suggestions) {
      const key = s.title.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      suggestions.push(s);
    }
  }
  const lastPage = data?.[data.length - 1];
  return {
    suggestions,
    region: data?.[0]?.region ?? null,
    loading: isLoading,
    loadingMore: isValidating && size > (data?.length ?? 0),
    exhausted: !!lastPage && lastPage.suggestions.length === 0,
    error: !!error,
    loadMore: () => setSize(size + 1),
    refresh: () => mutate(),
  };
}

/** A link's title, description and image, before anything is saved. */
export function useLinkPreview(url: string | null | undefined) {
  const { data, isLoading } = useSWR<{ preview: LinkPreview }>(
    url ? `/api/link-preview?url=${encodeURIComponent(url)}` : null,
    fetcher,
    { revalidateOnFocus: false, dedupingInterval: 60 * 60_000 },
  );
  return { preview: data?.preview ?? null, loading: isLoading };
}

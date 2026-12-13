"use client";

import { SheetSection } from "@/components/ui/sheet";
import {
  LinkCard,
  ResultCard,
  SuggestionCard,
} from "@/components/web-result-card";
import {
  useDiscover,
  useWebSuggestions,
  webSuggestionKey,
  type WebSuggestion,
} from "@/hooks/useWebSuggestions";
import { Compass, Globe, RefreshCw } from "lucide-react";
import Link from "next/link";

export { findLink } from "@/hooks/useWebSuggestions";
export type { WebSuggestion } from "@/hooks/useWebSuggestions";

function SkeletonCards({ count }: { count: number }) {
  return (
    <ul aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className="flex items-center gap-3 px-5 py-3.5">
          <span className="size-16 shrink-0 animate-pulse rounded-xl bg-[var(--muted)]" />
          <span className="flex-1 space-y-1.5">
            <span className="block h-3.5 w-2/5 animate-pulse rounded bg-[var(--muted)]" />
            <span className="block h-3 w-3/5 animate-pulse rounded bg-[var(--muted)]" />
            <span className="block h-3 w-4/5 animate-pulse rounded bg-[var(--muted)]" />
          </span>
        </li>
      ))}
    </ul>
  );
}

export interface WebRowState {
  isAdded: (key: string) => boolean;
  pendingKey: string | null;
  errors: Record<string, string>;
  onToggle: (key: string, suggestion: WebSuggestion) => void;
}

function SuggestionList({
  suggestions,
  rows,
}: {
  suggestions: WebSuggestion[];
  rows: WebRowState;
}) {
  return (
    <ul>
      {suggestions.map((suggestion, index) => {
        const key = webSuggestionKey(suggestion);
        return (
          <SuggestionCard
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
  );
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
  rows: WebRowState;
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
        <SkeletonCards count={2} />
      ) : (
        <SuggestionList suggestions={web.suggestions} rows={rows} />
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
  rows: WebRowState;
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
          <SkeletonCards count={4} />
        </>
      ) : discover.error || discover.suggestions.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted-foreground">
          {discover.error
            ? "Couldn’t search right now."
            : "Nothing turned up for this week."}
        </p>
      ) : (
        <SuggestionList suggestions={discover.suggestions} rows={rows} />
      )}
      <Link
        href={`/dashboard/discover?date=${dateKey}`}
        className="mx-4 mb-4 mt-2 flex items-center justify-center gap-1.5 rounded-full py-2 text-[13px] font-semibold text-[var(--primary)] surface-raised"
      >
        <Compass className="size-4" />
        Open the Discover feed
      </Link>
    </SheetSection>
  );
}

/** A pasted link: save it to the collection and put it on the day. */
export function LinkSection(props: {
  url: string;
  dayLabel: string;
  added: boolean;
  pending: boolean;
  error: string | null;
  onToggle: () => void;
}) {
  return (
    <SheetSection label="Link">
      <ul>
        <LinkCard {...props} />
      </ul>
    </SheetSection>
  );
}

/** A photo picked in the sheet, while it's read into a card. */
export function PhotoSection({
  previewUrl,
  dayLabel,
  added,
  pending,
  error,
  onToggle,
}: {
  previewUrl: string;
  dayLabel: string;
  added: boolean;
  pending: boolean;
  error: string | null;
  onToggle: () => void;
}) {
  return (
    <SheetSection label="Photo">
      <ul>
        <ResultCard
          image={previewUrl}
          title={added ? `Added to ${dayLabel}` : "Your photo"}
          detail={
            added
              ? "It’s in your collection too"
              : error
                ? "Tap to try again"
                : `Making a card for ${dayLabel}`
          }
          added={added}
          pending={pending}
          pendingText="Reading your photo — what it is, where, and when…"
          error={error}
          onToggle={onToggle}
        />
      </ul>
    </SheetSection>
  );
}

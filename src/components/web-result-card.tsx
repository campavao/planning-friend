"use client";

import { SmartImage } from "@/components/ui/smart-image";
import { useLinkPreview } from "@/hooks/useWebSuggestions";
import { categoryUI } from "@/lib/categories";
import { cn } from "@/lib/utils";
import { Check, Loader2, Plus } from "lucide-react";

/**
 * A card for something not saved yet — a web suggestion, a pasted link, a
 * photo — with its picture, name and a line or two about it.
 *
 * The whole card is the button: tapping it adds it to the day, and tapping
 * again takes it back off. The round + / ✓ on the right is only the sign of
 * which way the next tap goes.
 */
export function ResultCard({
  image,
  imageLoading = false,
  category,
  title,
  detail,
  description,
  added,
  pending,
  pendingText,
  error,
  onToggle,
  index = 0,
}: {
  image?: string | null;
  /** The image URL isn't known yet (a preview is still on its way). */
  imageLoading?: boolean;
  category?: string | null;
  title: string;
  detail?: string | null;
  description?: string | null;
  added: boolean;
  pending: boolean;
  pendingText: string;
  error?: string | null;
  onToggle: () => void;
  index?: number;
}) {
  return (
    <li
      className="sheet-row-in px-3 py-1.5"
      style={{ "--i": index } as React.CSSProperties}
    >
      <button
        type="button"
        onClick={onToggle}
        disabled={pending}
        aria-pressed={added}
        aria-label={`${added ? "Remove" : "Add"} ${title}`}
        className={cn(
          "flex w-full items-center gap-3 rounded-2xl p-2 text-left transition-[background-color,transform] duration-200 active:scale-[0.99]",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]",
          added
            ? "bg-[var(--meal-bg)]/70"
            : "hover:bg-[var(--background)] disabled:hover:bg-transparent",
        )}
      >
        {imageLoading ? (
          <span className="size-16 shrink-0 animate-pulse rounded-xl bg-[var(--muted)]" />
        ) : (
          <SmartImage
            src={image}
            category={category}
            className="size-16 rounded-xl"
            iconClassName="size-6"
          />
        )}
        <span className="min-w-0 flex-1">
          <span className="line-clamp-1 text-[15px] font-medium">{title}</span>
          {detail && (
            <span className="line-clamp-1 text-xs text-muted-foreground">
              {detail}
            </span>
          )}
          <span
            className={cn(
              "mt-0.5 line-clamp-2 text-xs leading-snug",
              error ? "text-destructive" : "text-muted-foreground/80",
            )}
          >
            {error ?? (pending ? pendingText : description)}
          </span>
        </span>
        <span
          aria-hidden
          className={cn(
            "inline-flex size-8 shrink-0 items-center justify-center rounded-full transition-colors duration-200",
            added
              ? "bg-[var(--secondary-dark)] text-white"
              : "surface-raised text-[var(--primary)]",
          )}
        >
          {pending ? (
            <Loader2 className="size-4 animate-spin" />
          ) : added ? (
            <Check className="size-4 check-draw" strokeWidth={3} />
          ) : (
            <Plus className="size-4" strokeWidth={2.5} />
          )}
        </span>
      </button>
    </li>
  );
}

/** A web suggestion as a card, its photo taken from its own site if we can. */
export function SuggestionCard({
  suggestion,
  ...state
}: {
  suggestion: {
    title: string;
    detail: string;
    category: string;
    description?: string;
    url?: string;
    image?: string;
  };
  added: boolean;
  pending: boolean;
  error?: string | null;
  onToggle: () => void;
  index?: number;
}) {
  const { preview, loading } = useLinkPreview(suggestion.url);
  // The site's own og:image is a real picture of it; the model's is a guess.
  const image = preview?.image ?? suggestion.image;
  return (
    <ResultCard
      {...state}
      image={image}
      imageLoading={loading && !suggestion.image}
      category={suggestion.category}
      title={suggestion.title}
      detail={suggestion.detail || categoryUI(suggestion.category).label}
      description={suggestion.description ?? preview?.description}
      pendingText="Looking it up and making a card…"
    />
  );
}

/** A pasted link as a card — what it is, before it's read properly. */
export function LinkCard({
  url,
  dayLabel,
  ...state
}: {
  url: string;
  dayLabel: string;
  added: boolean;
  pending: boolean;
  error?: string | null;
  onToggle: () => void;
}) {
  const { preview, loading } = useLinkPreview(url);
  let host = url;
  try {
    host = new URL(url).hostname.replace(/^www\./, "");
  } catch {}
  return (
    <ResultCard
      {...state}
      image={preview?.image}
      imageLoading={loading}
      category="other"
      title={preview?.title || host}
      detail={
        state.added
          ? `Saved and added to ${dayLabel}`
          : `${preview?.siteName || host} · tap to make a card for ${dayLabel}`
      }
      description={preview?.description}
      pendingText="Reading the link and making a card — this can take a little while…"
    />
  );
}

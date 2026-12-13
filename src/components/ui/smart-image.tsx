"use client";

import { categoryUI } from "@/lib/categories";
import { cn } from "@/lib/utils";
import { useCallback, useState } from "react";

type Status = "loading" | "loaded" | "error";

/**
 * A remote photo that knows when it hasn't arrived.
 *
 * Saved items keep whatever thumbnail URL they were made with, and some of
 * those die: TikTok's CDN links are signed and expire, and a page's og:image
 * can be anything. A bare <img> shows the browser's broken-image icon for
 * those, and a blank box while a good one is still on its way.
 *
 * This shimmers while loading, fades the photo in once it's decoded, and
 * shows `fallback` — by default the category's icon on its tint, the same
 * thing a card with no photo shows — when there's no src or it fails.
 *
 * `className` sizes and shapes the frame (size, rounding, border, rotation);
 * the image fills it.
 */
export function SmartImage({
  src,
  alt = "",
  className,
  imgClassName,
  category,
  fallback,
  iconClassName,
}: {
  src: string | null | undefined;
  alt?: string;
  className?: string;
  imgClassName?: string;
  /** Picks the default fallback's icon and tint. */
  category?: string | null;
  /** Replaces the default fallback. */
  fallback?: React.ReactNode;
  /** Sizes the default fallback's icon. */
  iconClassName?: string;
}) {
  const [status, setStatus] = useState<Status>(src ? "loading" : "error");
  const [prevSrc, setPrevSrc] = useState(src);

  // A new src starts over (React's pattern for resetting state on a prop
  // change, without an effect's extra render of the old state).
  if (src !== prevSrc) {
    setPrevSrc(src);
    setStatus(src ? "loading" : "error");
  }

  // An image can finish — or fail — before hydration attaches onLoad and
  // onError, which would leave it shimmering forever. Read where it got to
  // as the element mounts.
  const imgRef = useCallback((img: HTMLImageElement | null) => {
    if (img?.complete) setStatus(img.naturalWidth > 0 ? "loaded" : "error");
  }, []);

  const ui = categoryUI(category ?? "other");

  return (
    <span
      className={cn(
        "relative block shrink-0 overflow-hidden",
        status === "loading" && "animate-pulse bg-[var(--muted)]",
        status === "error" && !fallback && ui.bg,
        className,
      )}
    >
      {status === "error" ? (
        (fallback ?? (
          <span
            aria-hidden
            className="absolute inset-0 flex items-center justify-center"
          >
            <ui.icon
              className={cn("size-1/3 max-h-8 max-w-8", ui.text, iconClassName)}
            />
          </span>
        ))
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- remote URLs from anywhere; next/image would need every host allow-listed
        <img
          ref={imgRef}
          src={src!}
          alt={alt}
          decoding="async"
          onLoad={() => setStatus("loaded")}
          onError={() => setStatus("error")}
          className={cn(
            "absolute inset-0 size-full object-cover transition-opacity duration-300",
            status === "loaded" ? "opacity-100" : "opacity-0",
            imgClassName,
          )}
        />
      )}
    </span>
  );
}

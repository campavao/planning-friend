"use client";

import { useEffect } from "react";

/**
 * Hide any image that fails to load, app-wide.
 *
 * Saved items keep the thumbnail URL they were made with, and some of those
 * were never copied to our own storage: TikTok's CDN links are signed and
 * expire, so an older card's photo eventually 403s and the browser draws its
 * broken-image icon in the middle of the card. Taking the <img> out of the
 * layout lets the card fall back to how it looks with no photo at all.
 *
 * `error` doesn't bubble, so this listens in the capture phase; images that
 * already failed before hydration are caught by the sweep on mount. A later
 * successful load (React reusing the element for a different src) puts it
 * back.
 */
export function BrokenImageGuard() {
  useEffect(() => {
    const hide = (img: HTMLImageElement) => {
      img.dataset.broken = "";
      img.style.display = "none";
    };
    for (const img of Array.from(document.images)) {
      if (img.complete && img.naturalWidth === 0 && img.currentSrc) hide(img);
    }
    const onError = (event: Event) => {
      if (event.target instanceof HTMLImageElement) hide(event.target);
    };
    const onLoad = (event: Event) => {
      const img = event.target;
      if (img instanceof HTMLImageElement && "broken" in img.dataset) {
        delete img.dataset.broken;
        img.style.display = "";
      }
    };
    document.addEventListener("error", onError, true);
    document.addEventListener("load", onLoad, true);
    return () => {
      document.removeEventListener("error", onError, true);
      document.removeEventListener("load", onLoad, true);
    };
  }, []);
  return null;
}

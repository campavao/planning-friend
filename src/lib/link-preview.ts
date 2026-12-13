import { isTikTokUrl } from "@/lib/social-media";
import { isInstagramUrl } from "@/lib/instagram";
import { extractGoogleMapsPlaceName, extractMetaTags } from "@/lib/website";

/** What a link looks like before anything is saved: enough for a card. */
export interface LinkPreview {
  url: string;
  title?: string;
  description?: string;
  image?: string;
  siteName?: string;
}

const TIMEOUT_MS = 4000;
/** og tags live in <head>; there's no reason to read a whole page for them. */
const MAX_HTML_BYTES = 512 * 1024;

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
// Instagram serves its og tags to link-preview crawlers and a login wall to
// everyone else.
const CRAWLER_UA =
  "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)";

/**
 * Only fetch what looks like a public website. The URL comes from a user (or
 * from the model), and this runs inside our infrastructure, so a link to
 * localhost or a private address must not become a way to reach it.
 */
export function isFetchablePublicUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return false;
  if (url.username || url.password) return false;
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    !host.includes(".") ||
    host.includes(":") // IPv6 literals
  ) {
    return false;
  }
  const v4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      a >= 224
    ) {
      return false;
    }
  }
  return true;
}

async function fetchWithTimeout(url: string, init: RequestInit) {
  return fetch(url, {
    ...init,
    redirect: "follow",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

/** Read the start of a page, enough for its <head>. */
async function readHead(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (total < MAX_HTML_BYTES) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    chunks.push(value);
    total += value.length;
    // The tags we want are all before </head>.
    if (new TextDecoder().decode(value).includes("</head>")) break;
  }
  reader.cancel().catch(() => {});
  return new TextDecoder().decode(
    Buffer.concat(chunks.map((c) => Buffer.from(c))),
  );
}

async function tiktokPreview(url: string): Promise<LinkPreview | null> {
  // oEmbed resolves short links itself and is free; the full scraper is not.
  const res = await fetchWithTimeout(
    `https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`,
    { headers: { Accept: "application/json", "User-Agent": BROWSER_UA } },
  );
  if (!res.ok) return null;
  const data = (await res.json()) as {
    title?: string;
    author_name?: string;
    thumbnail_url?: string;
  };
  if (!data.title && !data.thumbnail_url) return null;
  return {
    url,
    // A TikTok's "title" is its caption: the first line reads as a title, the
    // rest as the description.
    title: data.title?.split("\n")[0]?.slice(0, 120) || undefined,
    description: data.title || undefined,
    image: data.thumbnail_url,
    siteName: data.author_name ? `@${data.author_name} on TikTok` : "TikTok",
  };
}

/**
 * What the URL alone says, for when the page won't: TikTok and Instagram
 * hand anonymous fetches nothing useful, and plenty of sites block bots.
 */
export function previewFromUrl(raw: string): LinkPreview {
  try {
    const url = new URL(raw);
    const host = url.hostname.replace(/^www\./, "");
    const handle = url.pathname.match(/^\/@([\w.-]+)/)?.[1];
    if (/(^|\.)tiktok\.com$/.test(host)) {
      return {
        url: raw,
        title: handle ? `TikTok from @${handle}` : "TikTok video",
        siteName: "TikTok",
      };
    }
    if (/(^|\.)instagram\.com$|^instagr\.am$/.test(host)) {
      const kind = /\/reels?\//.test(url.pathname) ? "reel" : "post";
      return { url: raw, title: `Instagram ${kind}`, siteName: "Instagram" };
    }
    const place = extractGoogleMapsPlaceName(raw);
    if (place) return { url: raw, title: place, siteName: "Google Maps" };
    // A shared pin lands on /maps?q=Name, Street, City.
    const query =
      /(^|\.)google\.[a-z.]+$/.test(host) && url.pathname.startsWith("/maps")
        ? url.searchParams.get("q")
        : null;
    if (query) {
      const [name, ...address] = query.split(",").map((part) => part.trim());
      return {
        url: raw,
        title: name,
        description: address.join(", ") || undefined,
        siteName: "Google Maps",
      };
    }
    return { url: raw, title: host, siteName: host };
  } catch {
    return { url: raw };
  }
}

/** Generic page titles that say nothing about what was shared. */
const GENERIC_TITLES =
  /^(instagram|tiktok( - make your day)?|google maps|login.*|just a moment\.*)$/i;

/**
 * Title, description and image for a link, without saving or analyzing it —
 * what a card can show while the real one is being made. Best-effort: anything
 * that fails comes back as just the URL.
 */
export async function getLinkPreview(url: string): Promise<LinkPreview> {
  const fallback = previewFromUrl(url);
  if (!isFetchablePublicUrl(url)) return { url };
  try {
    if (isTikTokUrl(url)) {
      const preview = await tiktokPreview(url);
      if (preview) return preview;
    }
    const res = await fetchWithTimeout(url, {
      headers: {
        "User-Agent": isInstagramUrl(url) ? CRAWLER_UA : BROWSER_UA,
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9",
      },
    });
    const finalUrl = res.url || url;
    if (!res.ok || !isFetchablePublicUrl(finalUrl)) return fallback;
    // A short link (maps.app.goo.gl) names the place in where it lands.
    const resolved = previewFromUrl(finalUrl);
    const type = res.headers.get("content-type") ?? "";
    if (type.startsWith("image/")) return { ...fallback, image: url };
    if (!type.includes("html")) return fallback;
    const meta = extractMetaTags(await readHead(res));
    const image =
      meta.image && /^https?:\/\//.test(meta.image)
        ? meta.image
        : meta.image && meta.image.startsWith("/")
          ? new URL(meta.image, finalUrl).toString()
          : undefined;
    const genericPage = !meta.title || GENERIC_TITLES.test(meta.title.trim());
    return {
      url,
      title: genericPage ? (resolved.title ?? fallback.title) : meta.title,
      description: genericPage ? resolved.description : meta.description,
      image,
      siteName: meta.siteName ?? resolved.siteName ?? fallback.siteName,
    };
  } catch {
    return fallback;
  }
}

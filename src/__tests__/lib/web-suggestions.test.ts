import { parseWebSuggestions } from "@/lib/gemini";
import { isGoogleStaticMap } from "@/lib/website";
import { createContentBodySchema } from "@/lib/schemas/content";
import { findLink } from "@/hooks/useWebSuggestions";
import { discoverWindowStart } from "@/lib/web-suggestion-cache";

describe("parseWebSuggestions", () => {
  it("reads suggestions out of surrounding prose", () => {
    const text = `Here you go:
{"suggestions": [{"title": "Christkindlmarket Chicago", "detail": "Holiday market · Daley Plaza", "category": "event"}]}
Enjoy!`;
    expect(parseWebSuggestions(text, 3)).toEqual([
      {
        title: "Christkindlmarket Chicago",
        detail: "Holiday market · Daley Plaza",
        category: "event",
      },
    ]);
  });

  it("returns nothing for text with no JSON, or broken JSON", () => {
    expect(parseWebSuggestions("I couldn't find anything.", 3)).toEqual([]);
    expect(parseWebSuggestions('{"suggestions": [', 3)).toEqual([]);
    expect(parseWebSuggestions('{"other": []}', 3)).toEqual([]);
  });

  it("drops untitled and duplicate entries and caps the count", () => {
    const text = JSON.stringify({
      suggestions: [
        { title: "  ", detail: "x", category: "event" },
        { title: "ZooLights", detail: "Lights", category: "date_idea" },
        { title: "zoolights", detail: "Again", category: "date_idea" },
        { title: "Nutcracker", category: "event" },
        { title: "Skating", category: "date_idea" },
      ],
    });
    expect(parseWebSuggestions(text, 2).map((s) => s.title)).toEqual([
      "ZooLights",
      "Nutcracker",
    ]);
  });

  it("falls back to 'other' for an unknown category and '' for no detail", () => {
    const [s] = parseWebSuggestions(
      JSON.stringify({ suggestions: [{ title: "Thing", category: "party" }] }),
      3
    );
    expect(s).toEqual({ title: "Thing", detail: "", category: "other" });
  });
});

describe("isGoogleStaticMap", () => {
  it("flags the static map a Google Maps share link uses as its og:image", () => {
    expect(
      isGoogleStaticMap(
        "https://maps.google.com/maps/api/staticmap?center=39.02%2C-77.84&zoom=7"
      )
    ).toBe(true);
    expect(
      isGoogleStaticMap("https://maps.googleapis.com/maps/api/staticmap?x=1")
    ).toBe(true);
  });

  it("leaves real photos alone", () => {
    expect(isGoogleStaticMap("https://lh3.googleusercontent.com/p/abc")).toBe(
      false
    );
    expect(isGoogleStaticMap("https://example.com/staticmap.png")).toBe(false);
  });
});

describe("findLink", () => {
  it("finds a link on its own or inside pasted text", () => {
    expect(findLink("https://www.tiktok.com/t/ZT123/")).toBe(
      "https://www.tiktok.com/t/ZT123/"
    );
    expect(findLink("look at this https://maps.app.goo.gl/abc?g_st=i ok")).toBe(
      "https://maps.app.goo.gl/abc?g_st=i"
    );
  });

  it("ignores plain words", () => {
    expect(findLink("Christkindlmarket")).toBeNull();
    expect(findLink("www.example.com")).toBeNull();
  });
});

describe("createContentBodySchema", () => {
  it("accepts a link", () => {
    expect(
      createContentBodySchema.safeParse({ url: "https://example.com/a" }).success
    ).toBe(true);
  });

  it("accepts a suggestion with a planning date", () => {
    expect(
      createContentBodySchema.safeParse({
        suggestion: { title: "ZooLights", detail: "Lights" },
        plannedFor: "2026-12-18",
      }).success
    ).toBe(true);
  });

  it("rejects a non-link, an empty title, and a malformed date", () => {
    expect(createContentBodySchema.safeParse({ url: "not a link" }).success).toBe(
      false
    );
    expect(
      createContentBodySchema.safeParse({ suggestion: { title: "" } }).success
    ).toBe(false);
    expect(
      createContentBodySchema.safeParse({
        suggestion: { title: "x" },
        plannedFor: "Dec 18",
      }).success
    ).toBe(false);
  });
});

describe("parseWebSuggestions — when and where", () => {
  it("keeps the at-a-glance time and place", () => {
    const [s] = parseWebSuggestions(
      JSON.stringify({
        suggestions: [
          {
            title: "ZooLights",
            when: " Thru Jan 4 ",
            where: "Lincoln Park Zoo",
            detail: "Holiday lights",
            category: "event",
          },
        ],
      }),
      3
    );
    expect(s.when).toBe("Thru Jan 4");
    expect(s.where).toBe("Lincoln Park Zoo");
  });

  it("leaves them out when blank or not text", () => {
    const [s] = parseWebSuggestions(
      JSON.stringify({ suggestions: [{ title: "X", when: "", where: 5 }] }),
      3
    );
    expect(s).not.toHaveProperty("when");
    expect(s).not.toHaveProperty("where");
  });
});

describe("discoverWindowStart", () => {
  const today = "2026-12-13"; // a Sunday

  it("this week is the seven days from today", () => {
    expect(discoverWindowStart("2026-12-13", today)).toBe(today);
    expect(discoverWindowStart("2026-12-19", today)).toBe(today);
    expect(discoverWindowStart("2026-12-10", today)).toBe(today); // past
  });

  it("next week is the seven after that, with no overlap", () => {
    expect(discoverWindowStart("2026-12-20", today)).toBe("2026-12-20");
    expect(discoverWindowStart("2026-12-26", today)).toBe("2026-12-20");
    expect(discoverWindowStart("2026-12-27", today)).toBe("2026-12-27");
  });

  it("crosses months and years", () => {
    expect(discoverWindowStart("2027-01-05", "2026-12-30")).toBe("2026-12-30");
    expect(discoverWindowStart("2027-01-06", "2026-12-30")).toBe("2027-01-06");
  });

  it("falls back to today for a malformed date", () => {
    expect(discoverWindowStart("soon", today)).toBe(today);
  });
});

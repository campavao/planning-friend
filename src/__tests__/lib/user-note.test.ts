import { mightMentionDate, readPlannedFor } from "@/lib/gemini";
import {
  applyNote,
  noteFromMessage,
  planTimeFor,
} from "@/lib/processing/user-note";
import { SOURCE_MESSAGE_KEY } from "@/lib/constants";
import type { MultiItemAnalysisResult } from "@/lib/gemini";

describe("noteFromMessage", () => {
  it("takes the link out and keeps the words", () => {
    expect(
      noteFromMessage(
        "https://www.tiktok.com/t/ZT123/ dec 30 at 2pm",
        "https://www.tiktok.com/t/ZT123/",
      ),
    ).toBe("dec 30 at 2pm");
    expect(
      noteFromMessage("going w sam https://example.com/show sat 7:30"),
    ).toBe("going w sam sat 7:30");
  });

  it("is null for a bare link or nothing", () => {
    expect(
      noteFromMessage("https://example.com/x", "https://example.com/x"),
    ).toBeNull();
    expect(noteFromMessage("   ")).toBeNull();
    expect(noteFromMessage(undefined)).toBeNull();
  });
});

describe("mightMentionDate", () => {
  it.each([
    "dec 30 at 2pm",
    "sat 7:30pm",
    "tomorrow night",
    "12/30",
    "the 30th",
    "Friday dinner",
    "next weekend",
  ])("spots %p", (note) => expect(mightMentionDate(note)).toBe(true));

  it.each(["so good!!", "try the dumplings", "for mom"])("skips %p", (note) =>
    expect(mightMentionDate(note)).toBe(false),
  );
});

describe("readPlannedFor", () => {
  const today = "2026-12-13";

  it("accepts a date and 24-hour time", () => {
    expect(
      readPlannedFor('{"date":"2026-12-30","time":"14:00"}', today),
    ).toEqual({
      date: "2026-12-30",
      time: "14:00",
    });
  });

  it("keeps a date with no time", () => {
    expect(readPlannedFor('{"date":"2026-12-30","time":null}', today)).toEqual({
      date: "2026-12-30",
      time: null,
    });
  });

  it("drops a bad time but keeps the date", () => {
    expect(readPlannedFor('{"date":"2026-12-30","time":"2pm"}', today)).toEqual(
      {
        date: "2026-12-30",
        time: null,
      },
    );
  });

  it("refuses null, junk, impossible dates and the past", () => {
    expect(readPlannedFor("null", today)).toBeNull();
    expect(readPlannedFor("not json", today)).toBeNull();
    expect(
      readPlannedFor('{"date":"2026-02-30","time":null}', today),
    ).toBeNull();
    expect(
      readPlannedFor('{"date":"2026-12-01","time":null}', today),
    ).toBeNull();
  });
});

describe("applyNote", () => {
  const single = (category: string): MultiItemAnalysisResult => ({
    isMultiItem: false,
    items: [
      { category: category as never, title: "Show", data: { time: "8 PM" } },
    ],
  });

  it("stamps the note and dates a single event to the day they said", () => {
    const result = single("event");
    applyNote(result, "dec 30 at 2pm", { date: "2026-12-30", time: "14:00" });
    expect(result.items[0].data).toMatchObject({
      [SOURCE_MESSAGE_KEY]: "dec 30 at 2pm",
      date: "2026-12-30",
      time: "2:00 PM",
    });
  });

  it("keeps the item's own time when the note only gives a day", () => {
    const result = single("event");
    applyNote(result, "dec 30", { date: "2026-12-30", time: null });
    expect(result.items[0].data).toMatchObject({
      date: "2026-12-30",
      time: "8 PM",
    });
  });

  it("doesn't put a date on a recipe", () => {
    const result = single("meal");
    applyNote(result, "making this sat", { date: "2026-12-19", time: null });
    expect(result.items[0].data).not.toHaveProperty("date");
    expect(result.items[0].data).toHaveProperty(SOURCE_MESSAGE_KEY);
  });

  it("doesn't date any item of a list", () => {
    const result: MultiItemAnalysisResult = {
      isMultiItem: true,
      items: [
        { category: "event", title: "A", data: {} },
        { category: "event", title: "B", data: {} },
      ],
    };
    applyNote(result, "sat", { date: "2026-12-19", time: null });
    expect(result.items.every((i) => !("date" in (i.data as object)))).toBe(
      true,
    );
  });
});

describe("planTimeFor", () => {
  it("prefers the time they said", () => {
    expect(
      planTimeFor({ date: "2026-12-30", time: "14:00" }, { time: "8 PM" }),
    ).toBe("14:00");
  });

  it("falls back to the item's own time, then the evening default", () => {
    expect(
      planTimeFor({ date: "2026-12-30", time: null }, { time: "7:30 PM" }),
    ).toBe("19:30");
    expect(planTimeFor({ date: "2026-12-30", time: null }, {})).toBe("19:00");
  });
});

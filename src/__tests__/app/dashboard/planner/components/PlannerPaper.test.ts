import {
  isoWeek,
  moonPhaseOn,
} from "@/app/dashboard/planner/components/PlannerPaper";

function daysOf(year: number): string[] {
  const out: string[] = [];
  for (
    let d = new Date(Date.UTC(year, 0, 1));
    d.getUTCFullYear() === year;
    d.setUTCDate(d.getUTCDate() + 1)
  ) {
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

describe("moonPhaseOn", () => {
  it("marks one day per full moon, about a lunar month apart", () => {
    const fulls = daysOf(2026).filter((day) => moonPhaseOn(day) === "full");
    expect(fulls.length).toBeGreaterThanOrEqual(12);
    expect(fulls.length).toBeLessThanOrEqual(13);
    for (let i = 1; i < fulls.length; i++) {
      const gap = (Date.parse(fulls[i]) - Date.parse(fulls[i - 1])) / 86400000;
      expect(gap).toBeGreaterThanOrEqual(29);
      expect(gap).toBeLessThanOrEqual(30);
    }
  });

  it("lands within a day of known full and new moons", () => {
    // Full moon 2025-10-07 03:47 UTC; new moon 2025-11-20 06:47 UTC.
    const near = (day: string, phase: string) =>
      ["-1", "0", "1"].some((offset) => {
        const d = new Date(`${day}T00:00:00Z`);
        d.setUTCDate(d.getUTCDate() + Number(offset));
        return moonPhaseOn(d.toISOString().slice(0, 10)) === phase;
      });
    expect(near("2025-10-07", "full")).toBe(true);
    expect(near("2025-11-20", "new")).toBe(true);
  });

  it("is null on an ordinary day", () => {
    const marked = daysOf(2026).filter((day) => moonPhaseOn(day) !== null);
    // Four phases a month, one day each.
    expect(marked.length).toBeLessThan(55);
  });
});

describe("isoWeek", () => {
  it("numbers weeks the ISO way", () => {
    expect(isoWeek(new Date(2026, 11, 16))).toBe(51);
    expect(isoWeek(new Date(2026, 11, 31))).toBe(53);
    expect(isoWeek(new Date(2027, 0, 4))).toBe(1);
  });
});

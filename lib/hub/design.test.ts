import { describe, expect, it } from "vitest";
import { bandColor, categoryTone, monogram, openState, pageDesign, summarizeHours } from "./design";

describe("pageDesign", () => {
  it("maps the three stored template keys to the new designs", () => {
    expect(pageDesign("trades")).toBe("bold");
    expect(pageDesign("professional")).toBe("professional");
    expect(pageDesign("food_retail")).toBe("showcase");
  });
  it("falls back to Classic for an unknown or missing key", () => {
    expect(pageDesign("something_old")).toBe("classic");
    expect(pageDesign(null)).toBe("classic");
    expect(pageDesign(undefined)).toBe("classic");
  });
  it("gives every design a band colour", () => {
    for (const d of ["classic", "bold", "showcase", "professional"] as const) expect(bandColor(d)).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe("monogram", () => {
  it("uses the first letters of the first two words", () => {
    expect(monogram("Harbor Line Plumbing")).toBe("HL");
    expect(monogram("Heating & Cooling")).toBe("HC");
    expect(monogram("Contractors & Remodeling")).toBe("CR");
  });
  it("handles one word, punctuation and empty names", () => {
    expect(monogram("Sunrise")).toBe("SU");
    expect(monogram("  --  ")).toBe("?");
    expect(monogram("")).toBe("?");
  });
});

describe("categoryTone", () => {
  it("alternates blue and peach", () => {
    expect(categoryTone(0).tint).not.toBe(categoryTone(1).tint);
    expect(categoryTone(2)).toEqual(categoryTone(0));
  });
});

describe("summarizeHours", () => {
  it("groups consecutive days with the same hours", () => {
    const h = { mon: [["07:00", "18:00"]], tue: [["07:00", "18:00"]], wed: [["07:00", "18:00"]], sat: [["08:00", "14:00"]] } as never;
    expect(summarizeHours(h)).toBe("Mon–Wed 7am–6pm · Sat 8am–2pm");
  });
  it("is empty with no hours and keeps minutes", () => {
    expect(summarizeHours({})).toBe("");
    expect(summarizeHours({ fri: [["09:30", "17:00"]] })).toBe("Fri 9:30am–5pm");
  });
});

describe("openState", () => {
  // 2026-12-18 is a Friday. 15:00 UTC = 10:00 AM in New York (EST).
  const friday10am = new Date("2026-12-18T15:00:00Z");
  const hours = { fri: [["08:00", "17:00"]], sat: [] } as never;
  it("is open inside a range", () => {
    expect(openState(hours, friday10am, "America/New_York")).toMatchObject({ state: "open", detail: "until 5:00 PM" });
  });
  it("is opening later before the first range", () => {
    expect(openState(hours, new Date("2026-12-18T11:00:00Z"), "America/New_York")).toMatchObject({ state: "later", detail: "at 8:00 AM" });
  });
  it("is closed after the last range", () => {
    expect(openState(hours, new Date("2026-12-18T23:00:00Z"), "America/New_York")?.state).toBe("closed");
  });
  it("is closed on a day without hours", () => {
    expect(openState(hours, new Date("2026-12-19T17:00:00Z"), "America/New_York")?.state).toBe("closed_today");
  });
  it("uses the time zone, not the server clock", () => {
    // 15:00 UTC is 7:00 AM in Los Angeles: before opening.
    expect(openState(hours, friday10am, "America/Los_Angeles")?.state).toBe("later");
  });
  it("returns null when there are no hours", () => {
    expect(openState({}, friday10am, "America/New_York")).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { addDays, slotTime, stepFocus, viewDays, weekStart } from "./calendarViews";

describe("calendarViews", () => {
  it("week starts on Sunday", () => {
    const wed = new Date(2026, 11, 9); // Wed Dec 9 2026
    expect(weekStart(wed)).toEqual(new Date(2026, 11, 6));
    expect(viewDays("week", wed).map((d) => d.getDate())).toEqual([6, 7, 8, 9, 10, 11, 12]);
  });
  it("day view is one day", () => {
    expect(viewDays("day", new Date(2026, 11, 9, 15, 30))).toEqual([new Date(2026, 11, 9)]);
  });
  it("steps by a week or a day, across month ends", () => {
    expect(stepFocus("week", new Date(2026, 11, 30), 1)).toEqual(new Date(2027, 0, 6));
    expect(stepFocus("day", new Date(2026, 11, 1), -1)).toEqual(new Date(2026, 10, 30));
    expect(addDays(new Date(2026, 0, 31), 1)).toEqual(new Date(2026, 1, 1));
  });
  it("drops onto a slot keeping minutes", () => {
    expect(slotTime(new Date(2026, 11, 9), 14, 25)).toEqual(new Date(2026, 11, 9, 14, 25));
  });
});

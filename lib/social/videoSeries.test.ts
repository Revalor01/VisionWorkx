import { describe, expect, it } from "vitest";
import { approvedSeries, labelSeriesPost, partLabel, SERIES_USD } from "./videoSeries";

describe("labelSeriesPost", () => {
  it("tags the hook and teases Part 2", () => {
    const p1 = labelSeriesPost({ hook: "Stop chasing leads", caption: "Here is how." }, 1);
    expect(p1.hook).toBe("Stop chasing leads (1/2)");
    expect(p1.caption).toBe("Here is how.\n\nPart 2 drops tomorrow.");
  });
  it("labels Part 2 and keeps the hook within 80 characters", () => {
    const p2 = labelSeriesPost({ hook: "x".repeat(80), caption: "The payoff." }, 2);
    expect(p2.hook.length).toBeLessThanOrEqual(80);
    expect(p2.hook.endsWith("(2/2)")).toBe(true);
    expect(p2.caption).toBe("Part 2 of 2 — The payoff.");
  });
  it("copes with a missing hook", () => {
    expect(labelSeriesPost({ hook: null, caption: "c" }, 1).hook).toBe("(1/2)");
  });
});

describe("approvedSeries", () => {
  const a = (id: string, series_id: string | null, series_part: 1 | 2 | null, over: object = {}) => ({ id, series_id, series_part, status: "ready", approved_at: "2026-12-01T00:00:00Z", ...over });
  it("maps part 1 to part 2 for complete approved pairs only", () => {
    const m = approvedSeries([a("a1", "s", 1), a("a2", "s", 2), a("b1", "t", 1), a("c1", "u", 1), a("c2", "u", 2, { approved_at: null }), a("solo", null, null)]);
    expect(m).toEqual({ a1: "a2" });
  });
  it("needs both parts ready", () => {
    expect(approvedSeries([a("a1", "s", 1), a("a2", "s", 2, { status: "generating" })])).toEqual({});
  });
});

describe("cost", () => {
  it("two 15-second parts at the content-video rate", () => expect(SERIES_USD).toBeCloseTo(10.08, 2));
  it("labels", () => expect(partLabel(1)).toBe("Part 1 of 2"));
});

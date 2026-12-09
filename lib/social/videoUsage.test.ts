import { describe, expect, it } from "vitest";
import { canAutoUse, fallbackVideos, hiddenApproved, orderVideos, restsUntil, usageByVideo } from "./videoUsage";

describe("usageByVideo", () => {
  it("counts uses and keeps the latest, and credits Part 2's posts to Part 1", () => {
    const u = usageByVideo([{ videoId: "a", at: "2026-11-01T00:00:00Z" }, { videoId: "a", at: "2026-11-09T00:00:00Z" }, { videoId: "p2", at: "2026-11-20T00:00:00Z" }], { p1: "p2" });
    expect(u.a).toEqual({ lastUsedAt: "2026-11-09T00:00:00Z", uses: 2 });
    expect(u.p1).toEqual({ lastUsedAt: "2026-11-20T00:00:00Z", uses: 1 });
    expect(u.p2).toBeUndefined();
  });
});

describe("canAutoUse", () => {
  it("is free when never used or last used 30+ days before the slot", () => {
    expect(canAutoUse(null, new Date("2026-12-10T00:00:00Z"))).toBe(true);
    expect(canAutoUse("2026-11-10T00:00:00Z", new Date("2026-12-10T00:00:00Z"))).toBe(true);
    expect(canAutoUse("2026-11-11T00:00:00Z", new Date("2026-12-10T00:00:00Z"))).toBe(false);
  });
  it("restsUntil", () => {
    expect(restsUntil("2026-11-11T08:00:00Z")).toBe("2026-12-11");
    expect(restsUntil(null)).toBeNull();
  });
});

describe("ordering", () => {
  const v = [
    { id: "old-fresh", createdAt: "2026-01-01", lastUsedAt: null },
    { id: "new-used", createdAt: "2026-12-01", lastUsedAt: "2026-11-01" },
    { id: "new-fresh", createdAt: "2026-11-15", lastUsedAt: null },
    { id: "old-used", createdAt: "2026-02-01", lastUsedAt: "2026-10-01" },
  ];
  it("lists fresh videos first, each group newest first", () => {
    expect(orderVideos(v).map((x) => x.id)).toEqual(["new-fresh", "old-fresh", "new-used", "old-used"]);
  });
  it("falls back on every video that wasn't picked", () => {
    expect(fallbackVideos(v, ["new-fresh"]).map((x) => x.id)).toEqual(["old-fresh", "new-used", "old-used"]);
  });
});

describe("hiddenApproved", () => {
  const opts = { kidsBrandIds: new Set(["x"]), brandNames: { x: "Revalor Kids" }, shownIds: new Set(["ok", "other"]), part2Ids: new Set(["p2"]), kids: ["chorebit"] };
  const a = (id: string, over: object = {}) => ({ id, brand_id: "b", status: "ready", studio_product: null, series_id: null, raw_path: `b/${id}.mp4`, ...over });
  it("explains each hidden video", () => {
    const h = hiddenApproved([a("ok"), a("p2"), a("o", { brand_id: "x" }), a("other", { brand_id: "w" }), a("k", { studio_product: "chorebit" }), a("g", { status: "generating" }), a("s", { series_id: "s1" })], opts);
    expect(h.map((x) => x.name)).toEqual(["o.mp4", "k.mp4", "g.mp4", "s.mp4"]); // a ready video from another non-Kids brand is offered, not hidden
    expect(h[0].reason).toContain("Revalor Kids");
    expect(h[1].reason).toContain("Kids");
    expect(h[2].reason).toContain("generating");
    expect(h[3].reason).toContain("series");
  });
});

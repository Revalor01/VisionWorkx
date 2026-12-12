import { describe, expect, it } from "vitest";
import { parseWhen, pickQuickVideo, quickPostPlatforms } from "./quickPost";

const NOW = new Date("2026-12-12T12:00:00Z");
const v = (id: string, product: string | null, createdAt: string, lastUsedAt: string | null = null) => ({ id, product, createdAt, lastUsedAt });

describe("quickPostPlatforms", () => {
  it("sends to the connected ones in order and names the rest as skipped", () => {
    expect(quickPostPlatforms(["tiktok", "facebook", "instagram"])).toEqual({ send: ["facebook", "instagram", "tiktok"], skipped: ["youtube"] });
  });
});

describe("pickQuickVideo", () => {
  it("takes the newest never-used video of the product", () => {
    const got = pickQuickVideo([v("a", "sanctum", "2026-11-01T00:00:00Z"), v("b", "sanctum", "2026-12-01T00:00:00Z"), v("c", "proactive", "2026-12-05T00:00:00Z")], "sanctum", null, NOW);
    expect(got).toMatchObject({ video: { id: "b" }, reason: "fresh" });
  });
  it("falls back to a rested video, then the least recently used", () => {
    const rested = pickQuickVideo([v("a", "sanctum", "2026-10-01T00:00:00Z", "2026-10-20T00:00:00Z"), v("b", "sanctum", "2026-09-01T00:00:00Z", "2026-12-05T00:00:00Z")], "sanctum", null, NOW);
    expect(rested).toMatchObject({ video: { id: "a" }, reason: "rested" });
    const reused = pickQuickVideo([v("a", "sanctum", "2026-10-01T00:00:00Z", "2026-12-10T00:00:00Z"), v("b", "sanctum", "2026-09-01T00:00:00Z", "2026-12-05T00:00:00Z")], "sanctum", null, NOW);
    expect(reused).toMatchObject({ video: { id: "b" }, reason: "reused" });
  });
  it("treats a video with no product as company-wide, and returns null when none matches", () => {
    expect(pickQuickVideo([v("a", null, "2026-12-01T00:00:00Z")], "revalor", null, NOW)?.video.id).toBe("a");
    expect(pickQuickVideo([v("a", "sanctum", "2026-12-01T00:00:00Z")], "proactive", null, NOW)).toBeNull();
  });
  it("honours a chosen video, but only one of that product", () => {
    const list = [v("a", "sanctum", "2026-12-01T00:00:00Z"), v("b", "sanctum", "2026-11-01T00:00:00Z"), v("c", "proactive", "2026-12-01T00:00:00Z")];
    expect(pickQuickVideo(list, "sanctum", "b", NOW)).toMatchObject({ video: { id: "b" }, reason: "chosen" });
    expect(pickQuickVideo(list, "sanctum", "c", NOW)).toBeNull();
  });
});

describe("parseWhen", () => {
  it("means now when blank or 'now'", () => {
    expect(parseWhen("now", NOW)).toEqual({ at: NOW, immediate: true });
    expect(parseWhen(undefined, NOW)?.immediate).toBe(true);
  });
  it("accepts a time up to 90 days ahead and refuses the past, the far future and junk", () => {
    expect(parseWhen("2026-12-13T14:00:00Z", NOW)?.immediate).toBe(false);
    expect(parseWhen("2026-12-01T00:00:00Z", NOW)).toBeNull();
    expect(parseWhen("2027-06-01T00:00:00Z", NOW)).toBeNull();
    expect(parseWhen("not a date", NOW)).toBeNull();
    expect(parseWhen(5, NOW)).toBeNull();
  });
});

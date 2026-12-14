import { describe, expect, it } from "vitest";
import { chunk, toVideoMetrics, type RawItem } from "./videoMetrics";

const NOW = Date.UTC(2026, 11, 13, 12);
const old = new Date(NOW - 5 * 86_400_000).toISOString();
const fresh = new Date(NOW - 6 * 3_600_000).toISOString();
const item = (platform: string, metrics: Record<string, number>): RawItem => ({ post_id: "p", targets: [{ platform, status: "published", metrics }] });

describe("toVideoMetrics", () => {
  it("TikTok: views, likes, comments, shares, with a views-based engagement rate; saves stays null", () => {
    const m = toVideoMetrics(item("tiktok", { likes: 142, comments: 23, shares: 8, saves: 0, views: 5120 }), "tiktok", old, NOW)!;
    expect(m).toMatchObject({ likes: 142, comments: 23, shares: 8, saves: null, videoViews: 5120 });
    expect(m.engagementRate).toBeCloseTo(173 / 5120, 6);
  });
  it("YouTube: shares is always 0 on their side, so we don't store it", () => {
    const m = toVideoMetrics(item("youtube", { likes: 10, comments: 2, shares: 0, views: 200 }), "youtube", old, NOW)!;
    expect(m.shares).toBeNull();
    expect(m.engagementRate).toBeCloseTo(12 / 200, 6);
  });
  it("treats all zeros on a post under 48h old as not counted yet", () => {
    expect(toVideoMetrics(item("tiktok", { likes: 0, comments: 0, shares: 0, views: 0 }), "tiktok", fresh, NOW)).toBeNull();
  });
  it("keeps real zeros on an older post, with no engagement rate (no views to divide by)", () => {
    const m = toVideoMetrics(item("tiktok", { likes: 0, comments: 0, shares: 0, views: 0 }), "tiktok", old, NOW)!;
    expect(m.videoViews).toBe(0);
    expect(m.engagementRate).toBeNull();
  });
  it("keeps real numbers on a fresh post", () => {
    expect(toVideoMetrics(item("youtube", { likes: 3, comments: 0, views: 40 }), "youtube", fresh, NOW)?.videoViews).toBe(40);
  });
  it("is null for an error item, no targets, or a target with no metrics", () => {
    expect(toVideoMetrics({ post_id: "p", targets: [], error: { code: "resource.not_found" } }, "tiktok", old, NOW)).toBeNull();
    expect(toVideoMetrics({ targets: [{ platform: "tiktok", error: {} }] }, "tiktok", old, NOW)).toBeNull();
    expect(toVideoMetrics(undefined, "tiktok", old, NOW)).toBeNull();
  });
  it("ignores junk numbers", () => {
    const m = toVideoMetrics(item("tiktok", { likes: -5, comments: 2, shares: 1, views: 100 }), "tiktok", old, NOW)!;
    expect(m.likes).toBeNull();
    expect(m.engagementRate).toBeCloseTo(3 / 100, 6);
  });
});

describe("chunk", () => {
  it("groups ids 20 at a time", () => {
    expect(chunk(Array.from({ length: 45 }, (_, i) => i)).map((c) => c.length)).toEqual([20, 20, 5]);
    expect(chunk([])).toEqual([]);
  });
});

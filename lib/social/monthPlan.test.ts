import { describe, expect, it } from "vitest";
import { buildSlots, configProblem, planStandsDown, isKidsProduct, monthWeeks, normalizeConfig, summarizeSlots, weekLabel, type PlanConfig } from "./monthPlan";

const NOW = new Date("2026-11-20T00:00:00Z");
const base: PlanConfig = {
  products: ["visionworkx", "proactive", "sanctum"],
  platforms: ["facebook", "instagram", "youtube"],
  postsPerWeek: 5,
  videosPerWeek: 1,
  weekThemes: {},
  videoAssetIds: [],
  reuseVideos: false,
  includeCampaignProducts: false,
  fillWithOthers: false,
};

describe("monthWeeks", () => {
  it("cuts December into 7-day blocks with a short last block", () => {
    const w = monthWeeks("2026-12");
    expect(w.map((x) => x.days)).toEqual([7, 7, 7, 7, 3]);
    expect(weekLabel(w[0])).toBe("Dec 1–7");
    expect(weekLabel(w[4])).toBe("Dec 29–31");
  });
  it("is empty for a bad month", () => expect(monthWeeks("2026-13")).toEqual([]));
});

describe("normalizeConfig", () => {
  const allowed = { connectedPlatforms: ["facebook", "instagram"] as const, eligibleVideoIds: ["v1"] };
  it("never lets a kids product through", () => {
    const { config, droppedProducts } = normalizeConfig(
      { products: ["chorebit", "feelflow", "mindbit", "visionworkx", "revalor"], platforms: ["facebook"] },
      { ...allowed, connectedPlatforms: [...allowed.connectedPlatforms] },
    );
    expect(config.products).toEqual(["visionworkx"]);
    expect(droppedProducts).toEqual(["chorebit", "feelflow", "mindbit", "revalor"]);
  });
  it("drops unconnected platforms and unapproved videos, and clamps the numbers", () => {
    const { config } = normalizeConfig(
      { products: ["visionworkx", "sanctum"], platforms: ["facebook", "tiktok"], videoAssetIds: ["v1", "v2", "v1"], postsPerWeek: 99, videosPerWeek: -3 },
      { connectedPlatforms: ["facebook"], eligibleVideoIds: ["v1"] },
    );
    expect(config.products).toEqual(["visionworkx", "sanctum"]);
    expect(config.platforms).toEqual(["facebook"]);
    expect(config.videoAssetIds).toEqual(["v1"]);
    expect(config.postsPerWeek).toBe(14);
    expect(config.videosPerWeek).toBe(0);
  });
  it("isKidsProduct", () => {
    expect(isKidsProduct("mindbit")).toBe(true);
    expect(isKidsProduct("sanctum")).toBe(false);
  });
});

describe("configProblem", () => {
  it("needs a product and a text platform for posts", () => {
    expect(configProblem({ ...base, products: [] })).toMatch(/product/);
    expect(configProblem({ ...base, platforms: ["youtube"] })).toMatch(/Facebook or Instagram/);
    expect(configProblem(base)).toBeNull();
  });
});

describe("buildSlots", () => {
  const slots = buildSlots(base, "2026-12", {}, NOW);
  const posts = slots.filter((s) => s.kind === "post");

  it("gives 5 posts in each full week and scales the 3-day tail", () => {
    const sum = summarizeSlots(slots);
    expect(sum.byWeek[0].posts).toBe(5);
    expect(sum.byWeek[3].posts).toBe(5);
    expect(sum.byWeek[4].posts).toBe(2);
  });
  it("only puts written posts on Facebook/Instagram and rotates products evenly", () => {
    expect(new Set(posts.map((p) => p.platform))).toEqual(new Set(["facebook", "instagram"]));
    const counts = posts.reduce<Record<string, number>>((m, p) => ((m[p.product] = (m[p.product] ?? 0) + 1), m), {});
    const vals = Object.values(counts);
    expect(Math.max(...vals) - Math.min(...vals)).toBeLessThanOrEqual(1);
    expect(posts.some((p) => ["chorebit", "feelflow", "mindbit"].includes(p.product))).toBe(false);
  });
  it("skips days already past and keeps every slot in the future", () => {
    const late = buildSlots(base, "2026-12", {}, new Date("2026-12-16T12:00:00Z"));
    expect(late.length).toBeGreaterThan(0);
    for (const s of late) expect(new Date(s.at).getTime()).toBeGreaterThan(new Date("2026-12-16T12:00:00Z").getTime());
    expect(late.some((s) => s.week <= 1)).toBe(false);
  });
  it("makes no slots for a month that is over", () => {
    expect(buildSlots(base, "2026-10", {}, NOW)).toEqual([]);
  });
  it("leaves video slots empty when no approved video is picked", () => {
    const sum = summarizeSlots(slots);
    expect(sum.videos).toBe(5);
    expect(sum.videosFilled).toBe(0);
  });
  it("places picked videos in order, then leaves the rest empty, or reuses them", () => {
    const cfg = { ...base, videoAssetIds: ["a", "b"] };
    const once = buildSlots(cfg, "2026-12", { a: "sanctum", b: null }, NOW).filter((s) => s.kind === "video" && !s.alsoOn);
    expect(once.map((s) => s.videoAssetId)).toEqual(["a", "b", null, null, null]);
    expect(once[0].product).toBe("sanctum");
    expect(once[1].product).toBe("revalor");
    const reused = buildSlots({ ...cfg, reuseVideos: true }, "2026-12", {}, NOW).filter((s) => s.kind === "video" && !s.alsoOn);
    expect(reused.map((s) => s.videoAssetId)).toEqual(["a", "b", "a", "b", "a"]);
  });
  it("posts each filled video on Facebook, Instagram and TikTok together, at the same time", () => {
    const cfg = { ...base, platforms: ["facebook", "instagram", "tiktok", "youtube"] as PlanConfig["platforms"], videoAssetIds: ["a", "b"] };
    const vids = buildSlots(cfg, "2026-12", {}, NOW).filter((s) => s.kind === "video" && s.videoAssetId);
    for (const id of ["a", "b"]) {
      const copies = vids.filter((s) => s.videoAssetId === id);
      expect(copies.map((s) => s.platform).sort()).toEqual(["facebook", "instagram", "tiktok"]); // YouTube is not part of the set
      expect(new Set(copies.map((s) => s.at)).size).toBe(1);
      expect(copies.filter((s) => s.alsoOn)).toHaveLength(2); // one slot carries the writing, two reuse it
    }
  });
  it("uses only the together-platforms this plan picked, and falls back to rotating when none is picked", () => {
    const withVideo = { ...base, videoAssetIds: ["a"] };
    const fbIg = buildSlots(withVideo, "2026-12", {}, NOW).filter((s) => s.videoAssetId === "a").map((s) => s.platform).sort();
    expect(fbIg).toEqual(["facebook", "instagram"]);
    const ytOnly = buildSlots({ ...withVideo, platforms: ["youtube"] }, "2026-12", {}, NOW).filter((s) => s.kind === "video");
    expect(new Set(ytOnly.map((s) => s.platform))).toEqual(new Set(["youtube"]));
    expect(ytOnly.some((s) => s.alsoOn)).toBe(false);
  });
  it("keeps an empty video slot as a single slot", () => {
    const empty = buildSlots(base, "2026-12", {}, NOW).filter((s) => s.kind === "video");
    expect(empty).toHaveLength(5);
    expect(empty.every((s) => !s.alsoOn && s.videoAssetId === null)).toBe(true);
  });
});

describe("buildSlots around campaign work", () => {
  const wk0 = (s: { week: number }) => s.week === 0;
  it("counts campaign posts toward the weekly quota", () => {
    const campaign = {
      windows: [],
      posts: [
        { at: "2026-12-02T14:00:00.000Z", platform: "facebook" as const },
        { at: "2026-12-04T14:00:00.000Z", platform: "instagram" as const },
        { at: "2026-12-06T14:00:00.000Z", platform: "facebook" as const },
      ],
    };
    const slots = buildSlots(base, "2026-12", {}, NOW, campaign);
    expect(slots.filter((s) => s.kind === "post" && wk0(s))).toHaveLength(2); // 5 wanted − 3 from the campaign
    expect(slots.filter((s) => s.kind === "post" && s.week === 1)).toHaveLength(5); // other weeks untouched
  });
  it("keeps off a day and platform a campaign already uses", () => {
    const campaign = { windows: [], posts: [{ at: "2026-12-01T14:00:00.000Z", platform: "facebook" as const }] };
    const slots = buildSlots({ ...base, postsPerWeek: 14, platforms: ["facebook"] }, "2026-12", {}, NOW, campaign);
    expect(slots.some((s) => s.kind === "post" && s.at.startsWith("2026-12-01") && s.platform === "facebook")).toBe(false);
  });
  it("does not write about a product during its campaign window, but does outside it", () => {
    const campaign = { windows: [{ product: "visionworkx" as const, title: "VW push", startsAt: "2026-12-01T00:00:00Z", endsAt: "2026-12-15T00:00:00Z" }], posts: [] };
    const slots = buildSlots(base, "2026-12", {}, NOW, campaign).filter((s) => s.kind === "post");
    const vw = slots.filter((s) => s.product === "visionworkx");
    expect(vw.length).toBeGreaterThan(0);
    for (const s of vw) expect(new Date(s.at).getTime()).toBeGreaterThanOrEqual(new Date("2026-12-15T00:00:00Z").getTime());
    expect(slots.filter((s) => s.week === 0).length).toBe(5); // other products fill the gaps
  });
  it("can include campaign products when asked", () => {
    const campaign = { windows: [{ product: "visionworkx" as const, title: "x", startsAt: null, endsAt: null }], posts: [] };
    const slots = buildSlots({ ...base, includeCampaignProducts: true }, "2026-12", {}, NOW, campaign);
    expect(slots.some((s) => s.kind === "post" && s.product === "visionworkx" && s.week === 0)).toBe(true);
  });
});

describe("2-part video series", () => {
  const cfg = { ...base, videosPerWeek: 1, videoAssetIds: ["p1"] };
  const parts = (slots: ReturnType<typeof buildSlots>) => slots.filter((x) => x.kind === "video" && x.videoAssetId && !x.alsoOn);
  it("puts Part 2 on the day after Part 1, same platform and product", () => {
    const slots = buildSlots({ ...cfg, reuseVideos: false }, "2026-12", { p1: "sanctum", p2: "sanctum" }, NOW, undefined, { p1: "p2" });
    const [a, b] = parts(slots);
    expect(a.part).toBe(1);
    expect(b.part).toBe(2);
    expect(a.videoAssetId).toBe("p1");
    expect(b.videoAssetId).toBe("p2");
    expect(new Date(b.at).getTime() - new Date(a.at).getTime()).toBeLessThan(2 * 86_400_000);
    expect(b.at.slice(0, 10) > a.at.slice(0, 10)).toBe(true);
    expect(b.platform).toBe(a.platform);
    expect(b.product).toBe("sanctum");
  });
  it("counts a series as one video slot but two posts", () => {
    const slots = buildSlots(cfg, "2026-12", {}, NOW, undefined, { p1: "p2" });
    const sum = summarizeSlots(slots);
    expect(sum.videos).toBe(5); // 5 weekly video slots, Part 2 doesn't add another
    expect(sum.videosFilled).toBe(1);
    expect(Object.values(sum.byPlatform).reduce((n, v) => n + v, 0)).toBe(sum.posts + 4); // Part 1 and Part 2, each on Facebook and Instagram
  });
  it("leaves the slot empty when Part 2 would fall after the month ends", () => {
    // Only the last 3 days of December remain, so the single video slot can't have a next day if it lands on the 31st.
    const late = new Date("2026-12-30T20:30:00Z");
    const slots = buildSlots({ ...cfg, videosPerWeek: 1, platforms: ["facebook"] }, "2026-12", {}, late, undefined, { p1: "p2" });
    const v = slots.filter((x) => x.kind === "video");
    expect(v).toHaveLength(1);
    expect(v[0].videoAssetId).toBeNull();
    expect(v[0].part).toBeUndefined();
  });
});

describe("planStandsDown", () => {
  const plans = [{ brand_id: "b1", month: "2026-12", status: "built" }, { brand_id: "b2", month: "2026-12", status: "planning" }, { brand_id: "b3", month: "2027-01", status: "approved" }];
  const now = new Date("2026-12-10T12:00:00Z");
  it("stands down for a built or approved plan this month", () => expect(planStandsDown(plans, "b1", now)).toBe(true));
  it("not for a plan still being set up, another month, or another brand", () => {
    expect(planStandsDown(plans, "b2", now)).toBe(false);
    expect(planStandsDown(plans, "b3", now)).toBe(false);
    expect(planStandsDown(plans, "other", now)).toBe(false);
  });
});

describe("filling empty video slots with other approved videos", () => {
  const cfg = { ...base, videosPerWeek: 1, fillWithOthers: true, videoAssetIds: [] as string[] };
  const ids = (slots: ReturnType<typeof buildSlots>) => slots.filter((x) => x.kind === "video" && !x.alsoOn).map((x) => x.videoAssetId);
  it("uses unpicked videos newest first, each once", () => {
    const fb = [{ id: "new", lastUsedAt: null }, { id: "old", lastUsedAt: null }];
    expect(ids(buildSlots(cfg, "2026-12", {}, NOW, undefined, {}, fb))).toEqual(["new", "old", null, null, null]);
  });
  it("lets a used video rest for 30 days, then free it up", () => {
    const fb = [{ id: "resting", lastUsedAt: "2026-12-05T00:00:00Z" }];
    const got = ids(buildSlots(cfg, "2026-12", {}, NOW, undefined, {}, fb));
    // Used Dec 5, it rests until Jan 4, so no December slot may take it.
    expect(got.every((x) => x === null)).toBe(true);
  });
  it("frees a video whose month is up before the slot date", () => {
    const fb = [{ id: "rested", lastUsedAt: "2026-11-01T00:00:00Z" }];
    expect(ids(buildSlots(cfg, "2026-12", {}, NOW, undefined, {}, fb))[0]).toBe("rested");
  });
  it("picked videos come first and the fallback follows; turning it off leaves slots empty", () => {
    const fb = [{ id: "other", lastUsedAt: null }];
    expect(ids(buildSlots({ ...cfg, videoAssetIds: ["mine"] }, "2026-12", {}, NOW, undefined, {}, fb)).slice(0, 2)).toEqual(["mine", "other"]);
    expect(ids(buildSlots({ ...cfg, fillWithOthers: false }, "2026-12", {}, NOW, undefined, {}, fb)).every((x) => x === null)).toBe(true);
  });
});

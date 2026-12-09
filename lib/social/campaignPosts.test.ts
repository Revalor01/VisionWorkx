import { describe, expect, it } from "vitest";
import { productBlocked, windowsFromMandates } from "./campaignPosts";

const now = new Date("2026-12-08T12:00:00Z");
const m = (over: object) => ({ title: "t", status: "active", starts_at: "2026-12-01T00:00:00Z", ends_at: "2026-12-20T00:00:00Z", limits: { social: { posts_per_week: 3 } }, product_slugs: ["visionworkx"], ...over });

describe("windowsFromMandates", () => {
  it("keeps active campaigns that include Social, maps consulting, and drops kids products", () => {
    const w = windowsFromMandates([m({}), m({ product_slugs: ["consulting", "chorebit"] })], now);
    expect(w.map((x) => x.product)).toEqual(["visionworkx", "revalor_consulting"]);
  });
  it("ignores paused, ended and email-only campaigns", () => {
    expect(windowsFromMandates([m({ status: "paused" }), m({ ends_at: "2026-12-05T00:00:00Z" }), m({ limits: { email: {} } })], now)).toEqual([]);
  });
  it("keeps campaigns that start later in the month", () => {
    expect(windowsFromMandates([m({ starts_at: "2026-12-25T00:00:00Z", ends_at: "2026-12-30T00:00:00Z" })], now)).toHaveLength(1);
  });
});

describe("productBlocked", () => {
  const w = windowsFromMandates([m({})], now);
  it("blocks only inside the window and only that product", () => {
    expect(productBlocked(w, "visionworkx", new Date("2026-12-10T00:00:00Z"))).toBe(true);
    expect(productBlocked(w, "visionworkx", new Date("2026-12-20T00:00:00Z"))).toBe(false);
    expect(productBlocked(w, "sanctum", new Date("2026-12-10T00:00:00Z"))).toBe(false);
  });
});

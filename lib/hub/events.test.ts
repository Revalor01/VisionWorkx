import { describe, expect, it } from "vitest";
import { classifyListingClick, foldMonths, isBot, parseClientEvent } from "./events";

describe("parseClientEvent", () => {
  it("accepts browser events and needs a valid slug for listing events", () => {
    expect(parseClientEvent({ event: "hub_pricing_viewed" })).toEqual({ event: "hub_pricing_viewed", slug: null, source: null });
    expect(parseClientEvent({ event: "hub_call_click", slug: "harbor-line", source: "card" })).toEqual({ event: "hub_call_click", slug: "harbor-line", source: "card" });
    expect(parseClientEvent({ event: "hub_call_click" })).toBeNull();
    expect(parseClientEvent({ event: "hub_call_click", slug: "../etc" })).toBeNull();
  });
  it("refuses server-only and unknown events", () => {
    expect(parseClientEvent({ event: "hub_signup_completed" })).toBeNull();
    expect(parseClientEvent({ event: "hub_upgrade_completed" })).toBeNull();
    expect(parseClientEvent({ event: "drop table" })).toBeNull();
    expect(parseClientEvent(null)).toBeNull();
  });
  it("drops a badly formed source label", () => {
    expect(parseClientEvent({ event: "hub_pricing_viewed", source: "<script>" })?.source).toBeNull();
  });
});

describe("isBot", () => {
  it("skips crawlers, previews and empty agents", () => {
    expect(isBot("Mozilla/5.0 (compatible; Googlebot/2.1)")).toBe(true);
    expect(isBot("facebookexternalhit/1.1")).toBe(true);
    expect(isBot("Mozilla/5.0 HeadlessChrome/120")).toBe(true);
    expect(isBot(null)).toBe(true);
    expect(isBot("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1")).toBe(false);
  });
});

describe("classifyListingClick", () => {
  it("knows calls, directions and the website", () => {
    expect(classifyListingClick("tel:+13025550100", null)).toBe("hub_call_click");
    expect(classifyListingClick("https://www.google.com/maps/dir/?api=1&destination=x", null)).toBe("hub_directions_click");
    expect(classifyListingClick("https://joes.com/", "https://joes.com")).toBe("hub_website_click");
    expect(classifyListingClick("https://facebook.com/joes", "https://joes.com")).toBeNull();
  });
});

describe("foldMonths", () => {
  it("adds up listing events per month and ignores funnel events", () => {
    const m = foldMonths([
      { month: "2026-12", event: "hub_profile_view", n: "5" },
      { month: "2026-12", event: "hub_call_click", n: 2 },
      { month: "2026-11", event: "hub_directions_click", n: 1 },
      { month: "2026-12", event: "hub_signup_started", n: 9 },
    ]);
    expect(m.get("2026-12")).toEqual({ views: 5, calls: 2, website_clicks: 0, directions: 0 });
    expect(m.get("2026-11")).toEqual({ views: 0, calls: 0, website_clicks: 0, directions: 1 });
  });
});

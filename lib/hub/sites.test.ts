import { describe, expect, it } from "vitest";
import { siteOrigin, siteRewritePath, sitesDomain, subdomainOf, UNKNOWN_SITE } from "./sites";
import { orderSections, TEMPLATES, templateFor, themeFor } from "./templates";

describe("microsite hosts", () => {
  it("reads the label under sites.revalorllc.com only", () => {
    expect(sitesDomain(undefined)).toBe("sites.revalorllc.com");
    expect(sitesDomain("Sites.Example.com.")).toBe("sites.example.com");
    expect(subdomainOf("test.sites.revalorllc.com", "sites.revalorllc.com")).toBe("test");
    expect(subdomainOf("a.b.sites.revalorllc.com", "sites.revalorllc.com")).toBeNull();
    expect(subdomainOf("sites.revalorllc.com", "sites.revalorllc.com")).toBeNull();
    expect(subdomainOf("evilsites.revalorllc.com", "sites.revalorllc.com")).toBeNull();
    expect(subdomainOf("-bad.sites.revalorllc.com", "sites.revalorllc.com")).toBeNull();
    expect(subdomainOf(null)).toBeNull();
  });

  it("rewrites into /sites/<slug>", () => {
    expect(siteRewritePath("acme", "/")).toBe("/sites/acme");
    expect(siteRewritePath("acme", "/robots.txt")).toBe("/sites/acme/robots.txt");
    expect(UNKNOWN_SITE).toMatch(/_/); // can never collide with a real slug
    expect(siteOrigin("test", "sites.revalorllc.com")).toBe("https://test.sites.revalorllc.com");
  });
});

describe("templates", () => {
  it("has three templates with three presets each", () => {
    expect(Object.keys(TEMPLATES)).toEqual(["trades", "professional", "food_retail"]);
    for (const t of Object.values(TEMPLATES)) expect(t.themes).toHaveLength(3);
  });

  it("falls back to safe defaults", () => {
    expect(templateFor("nope").key).toBe("trades");
    expect(templateFor(null).key).toBe("trades");
    const t = templateFor("food_retail");
    expect(themeFor(t, { preset: "bistro" }).key).toBe("bistro");
    expect(themeFor(t, { preset: "established" }).key).toBe("bakery"); // another template's preset isn't allowed
    expect(themeFor(t, null).key).toBe("bakery");
  });

  it("orders sections per template", () => {
    const secs = [{ type: "services" as const }, { type: "gallery" as const }, { type: "faq" as const }];
    expect(orderSections(templateFor("food_retail"), secs).map((s) => s.type)).toEqual(["gallery", "services", "faq"]);
    expect(orderSections(templateFor("professional"), secs).map((s) => s.type)).toEqual(["services", "faq", "gallery"]);
  });
});

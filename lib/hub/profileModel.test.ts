import { describe, expect, it } from "vitest";
import { profileModel } from "./profileModel";
import type { ParsedSection } from "./sections";
import type { HubListingWithCategories } from "./types";

const listing = (over: Partial<HubListingWithCategories> = {}): HubListingWithCategories => ({
  workspace_id: "w1", slug: "acme", business_name: "Acme Plumbing", tier: "listing", status: "active", template_key: "trades",
  subdomain: null, theme: {}, tagline: "Fast", about: null, phone: "(302) 555-0101", email: null, website_url: "https://acme.example",
  street: "1 Main St", city: "Dover", region: "DE", postal_code: "19901", show_address: false, service_area: [],
  hours: { fri: [["08:00", "17:00"]] }, socials: {}, logo_url: null, hero_url: null, veteran_owned: false, is_sample: false,
  updated_at: "2026-01-01", categories: [{ id: "c1", slug: "plumbing", name: "Plumbing", description: null, position: 0 }], ...over,
});
const NOW = new Date("2026-12-18T15:00:00Z"); // Friday 10:00 in New York

describe("profileModel", () => {
  it("picks a paid listing's design from the template and the primary category", () => {
    const m = profileModel(listing({ tier: "microsite" }), [], NOW, "America/New_York");
    expect(m.design).toBe("bold");
    expect(m.primary?.slug).toBe("plumbing");
    expect(m.crumbs.map((c) => c.name)).toEqual(["Revalor Hub", "Plumbing", "Acme Plumbing"]);
  });
  it("builds call and directions links and hours", () => {
    const m = profileModel(listing(), [], NOW, "America/New_York");
    expect(m.tel).toBe("tel:3025550101");
    expect(m.directions).toContain("google.com/maps");
    expect(m.hoursSummary).toBe("Fri 8am–5pm");
    expect(m.open?.state).toBe("open");
  });
  it("gives the listing tier click-to-call", () => {
    expect(profileModel(listing({ tier: "listing" }), [], NOW, "America/New_York").tel).not.toBeNull();
  });
  it("pulls the stored sections apart", () => {
    const sections: ParsedSection[] = [
      { type: "services", title: "Services", items: [{ name: "Drains", description: "Clear" }] },
      { type: "gallery", title: "Our work", images: [{ url: "https://x.example/a.jpg", alt: "a" }] },
      { type: "cta", title: "Call us", text: "Today", buttonLabel: "Call" },
    ];
    const m = profileModel(listing(), sections, NOW, "America/New_York");
    expect(m.services).toHaveLength(1);
    expect(m.gallery).toHaveLength(1);
    expect(m.cta?.title).toBe("Call us");
    expect(m.faq).toBeNull();
  });
  it("has no open state or hours without hours", () => {
    const m = profileModel(listing({ hours: {} }), [], NOW, "America/New_York");
    expect(m.open).toBeNull();
    expect(m.hoursRows).toEqual([]);
  });
  it("falls back to Classic for an unknown template", () => {
    expect(profileModel(listing({ tier: "pro", template_key: "old" }), [], NOW, "America/New_York").design).toBe("classic");
  });
});

describe("profileModel tier-gated look & feel", () => {
  it("locks the free Listing tier to Classic with no brand colour, whatever the template", () => {
    const m = profileModel(listing({ tier: "listing", template_key: "trades" }), [], NOW, "America/New_York");
    expect(m.design).toBe("classic");
    expect(m.brand).toBeNull();
  });
  it("gives paid tiers their template's design and a brand colour", () => {
    for (const tier of ["microsite", "pro"] as const) {
      const m = profileModel(listing({ tier, template_key: "trades" }), [], NOW, "America/New_York");
      expect(m.design).toBe("bold");
      expect(m.brand).not.toBeNull();
      // Default (no preset chosen) = the template's first preset — trades "established".
      expect(m.brand?.["--navy"]).toBe("#13395E");
      expect(m.brand?.["--copper"]).toBe("#F97316");
      expect(m.brand?.["--on-copper"]).toBe("#111827");
    }
  });
  it("uses a paid listing's chosen preset", () => {
    const m = profileModel(listing({ tier: "microsite", template_key: "trades", theme: { preset: "industrial" } }), [], NOW, "America/New_York");
    expect(m.brand?.["--navy"]).toBe("#1F2937");
  });
});

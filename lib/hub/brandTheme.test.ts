import { describe, expect, it } from "vitest";
import { brandThemeFor, brandVars, contrast, mix } from "./brandTheme";
import { TEMPLATES, type ThemePreset } from "./templates";

const preset: ThemePreset = { key: "test", label: "Test", brand: "#13395E", accent: "#F97316", onAccent: "#111827", surface: "#F4F6F8" };

describe("brandVars", () => {
  it("maps a preset onto the hub.css tokens", () => {
    const v = brandVars(preset);
    expect(v["--navy"]).toBe("#13395E");
    expect(v["--copper"]).toBe("#F97316");
    expect(v["--sand"]).toBe("#F4F6F8");
    expect(v["--on-copper"]).toBe("#111827"); // the preset says what text stays readable on the accent
  });
  it("derives the darker/lighter steps from brand and accent with color-mix", () => {
    const v = brandVars(preset);
    expect(v["--navy-deep"]).toBe("color-mix(in srgb, #13395E 74%, #000)");
    expect(v["--copper-dark"]).toBe(v["--accent-ink"]);
    expect(v["--peach"]).toContain("#F97316");
  });
});

describe("readability of every preset", () => {
  const presets = Object.values(TEMPLATES).flatMap((t) => t.themes.map((p) => [`${t.key}/${p.key}`, p] as const));
  it.each(presets)("%s keeps text at 4.5:1 or better", (_name, p) => {
    const v = brandVars(p);
    const ink = v["--accent-ink"];
    expect(contrast("#ffffff", ink)).toBeGreaterThanOrEqual(4.5); // hero text on the accent band
    expect(contrast(ink, mix(p.accent, "#ffffff", 0.14))).toBeGreaterThanOrEqual(4.5); // accent text on its tint
    expect(contrast(v["--on-copper"], p.accent)).toBeGreaterThanOrEqual(4.5); // button
    expect(contrast(v["--on-copper"], v["--copper-hover"])).toBeGreaterThanOrEqual(4.5); // button hover
    expect(contrast(mix(p.accent, "#ffffff", 0.48), p.brand)).toBeGreaterThanOrEqual(4.5); // pale accent on dark panels
  });
});

describe("brandThemeFor", () => {
  it("returns null for the free Listing tier (keeps the standard look)", () => {
    expect(brandThemeFor({ tier: "listing", template_key: "trades", theme: { preset: "industrial" } })).toBeNull();
  });
  it("themes paid tiers from their chosen preset", () => {
    const v = brandThemeFor({ tier: "microsite", template_key: "trades", theme: { preset: "industrial" } });
    expect(v?.["--navy"]).toBe("#1F2937"); // trades "industrial"
  });
  it("falls back to the template's first preset when none is chosen", () => {
    const v = brandThemeFor({ tier: "pro", template_key: "professional", theme: {} });
    expect(v?.["--navy"]).toBe("#1E3A5F"); // professional "classic"
  });
});

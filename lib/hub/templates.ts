// Revalor Hub microsite templates. Templated, not custom: a client picks one of three
// layouts and one of its preset themes; everything else is their content.
// Layout follows docs/local-trades-template-spec.md (Trades) and its two siblings.

import type { HubSectionType } from "./types";

export type TemplateKey = "trades" | "professional" | "food_retail";

export interface ThemePreset {
  key: string;
  label: string;
  /** Header, hero and footer background. */
  brand: string;
  /** Call / quote buttons — the one loud colour. */
  accent: string;
  /** Text on the accent colour. */
  onAccent: string;
  /** Section banding behind alternate sections. */
  surface: string;
}

export interface SiteTemplate {
  key: TemplateKey;
  label: string;
  /** Order of the client's sections on the page (sections not listed come last). */
  sectionOrder: HubSectionType[];
  /** Primary button text when the client hasn't set one. */
  primaryCta: string;
  /** Show the "How it works" strip (Call → Quote → Done). */
  howItWorks: { title: string; steps: [string, string][] } | null;
  /** Put opening hours in the hero (shops and cafés live by their hours). */
  hoursInHero: boolean;
  themes: ThemePreset[];
}

export const TEMPLATES: Record<TemplateKey, SiteTemplate> = {
  trades: {
    key: "trades",
    label: "Trades & home services",
    sectionOrder: ["services", "testimonials", "gallery", "faq", "cta"],
    primaryCta: "Call for a free quote",
    howItWorks: {
      title: "How it works",
      steps: [
        ["Call or message", "Tell us what's wrong — we answer fast."],
        ["Get a clear quote", "Upfront pricing before any work starts."],
        ["Job done right", "Licensed, insured and cleaned up after."],
      ],
    },
    hoursInHero: false,
    themes: [
      { key: "established", label: "Established", brand: "#13395E", accent: "#F97316", onAccent: "#111827", surface: "#F4F6F8" },
      { key: "industrial", label: "Bold & industrial", brand: "#1F2937", accent: "#F59E0B", onAccent: "#111827", surface: "#F3F4F6" },
      { key: "fresh", label: "Fresh & local", brand: "#14532D", accent: "#EA580C", onAccent: "#FFFFFF", surface: "#F0FDF4" },
    ],
  },
  professional: {
    key: "professional",
    label: "Professional services",
    sectionOrder: ["services", "faq", "testimonials", "gallery", "cta"],
    primaryCta: "Book a consultation",
    howItWorks: {
      title: "Working with us",
      steps: [
        ["Free first call", "We learn what you need and whether we're a fit."],
        ["A clear proposal", "Scope, timing and fees in writing."],
        ["Ongoing support", "One point of contact, quick answers."],
      ],
    },
    hoursInHero: false,
    themes: [
      { key: "classic", label: "Classic", brand: "#1E3A5F", accent: "#B8860B", onAccent: "#FFFFFF", surface: "#F8FAFC" },
      { key: "modern", label: "Modern", brand: "#334155", accent: "#0D9488", onAccent: "#FFFFFF", surface: "#F1F5F9" },
      { key: "warm", label: "Warm", brand: "#44403C", accent: "#C2410C", onAccent: "#FFFFFF", surface: "#FAFAF9" },
    ],
  },
  food_retail: {
    key: "food_retail",
    label: "Food & retail",
    sectionOrder: ["gallery", "services", "testimonials", "faq", "cta"],
    primaryCta: "Call us",
    howItWorks: null,
    hoursInHero: true,
    themes: [
      { key: "bakery", label: "Bakery", brand: "#7C2D12", accent: "#F59E0B", onAccent: "#1C1917", surface: "#FFFBEB" },
      { key: "market", label: "Fresh market", brand: "#14532D", accent: "#EA580C", onAccent: "#FFFFFF", surface: "#F7FEE7" },
      { key: "bistro", label: "Bistro", brand: "#111827", accent: "#DC2626", onAccent: "#FFFFFF", surface: "#F9FAFB" },
    ],
  },
};

export function templateFor(key: string | null | undefined): SiteTemplate {
  return TEMPLATES[(key ?? "") as TemplateKey] ?? TEMPLATES.trades;
}

/** The preset named in the listing's theme JSON, or the template's first preset. */
export function themeFor(template: SiteTemplate, theme: unknown): ThemePreset {
  const key = theme && typeof theme === "object" ? (theme as Record<string, unknown>).preset : undefined;
  return template.themes.find((t) => t.key === key) ?? template.themes[0];
}

/** Sorts parsed sections into the template's order (stable for unlisted types). */
export function orderSections<T extends { type: HubSectionType }>(template: SiteTemplate, sections: T[]): T[] {
  const rank = (t: HubSectionType) => {
    const i = template.sectionOrder.indexOf(t);
    return i === -1 ? template.sectionOrder.length : i;
  };
  return sections.map((s, i) => ({ s, i })).sort((a, b) => rank(a.s.type) - rank(b.s.type) || a.i - b.i).map((x) => x.s);
}

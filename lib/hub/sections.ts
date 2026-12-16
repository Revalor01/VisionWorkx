// Turns a stored vw_hub_sections.content JSON into the shape each section renders.
// Defensive: anything malformed is dropped rather than rendered, and only http(s)
// image URLs survive.

import { safeHttpUrl } from "./format";
import { sectionAllowed } from "./tiers";
import type { HubSection, HubSectionType, HubTier } from "./types";

export type ParsedSection =
  | { type: "services"; title: string; items: { name: string; description: string }[] }
  | { type: "faq"; title: string; items: { question: string; answer: string }[] }
  | { type: "testimonials"; title: string; items: { quote: string; author: string }[] }
  | { type: "gallery"; title: string; images: { url: string; alt: string }[] }
  | { type: "cta"; title: string; text: string; buttonLabel: string };

const DEFAULT_TITLES: Record<HubSectionType, string> = {
  services: "Services",
  faq: "Frequently asked questions",
  testimonials: "What customers say",
  gallery: "Our work",
  cta: "Get in touch",
};

const str = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
const list = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === "object").slice(0, 24) : [];

export function parseSection(section: Pick<HubSection, "type" | "content">): ParsedSection | null {
  const c = (section.content ?? {}) as Record<string, unknown>;
  const title = str(c.title, 120) || DEFAULT_TITLES[section.type];
  switch (section.type) {
    case "services": {
      const items = list(c.items)
        .map((i) => ({ name: str(i.name, 120), description: str(i.description, 400) }))
        .filter((i) => i.name);
      return items.length ? { type: "services", title, items } : null;
    }
    case "faq": {
      const items = list(c.items)
        .map((i) => ({ question: str(i.question, 200), answer: str(i.answer, 1000) }))
        .filter((i) => i.question && i.answer);
      return items.length ? { type: "faq", title, items } : null;
    }
    case "testimonials": {
      const items = list(c.items)
        .map((i) => ({ quote: str(i.quote, 600), author: str(i.author, 80) }))
        .filter((i) => i.quote);
      return items.length ? { type: "testimonials", title, items } : null;
    }
    case "gallery": {
      const images = list(c.images)
        .map((i) => ({ url: safeHttpUrl(str(i.url, 1000)) ?? "", alt: str(i.alt, 200) }))
        .filter((i) => i.url.startsWith("https://"));
      return images.length ? { type: "gallery", title, images } : null;
    }
    case "cta": {
      const text = str(c.text, 400);
      return { type: "cta", title, text, buttonLabel: str(c.button_label, 40) || "Call now" };
    }
    default:
      return null;
  }
}

/** The sections a tier is allowed to show, parsed, in stored order. */
export function sectionsFor(tier: HubTier, sections: HubSection[]): ParsedSection[] {
  return [...sections]
    .sort((a, b) => a.position - b.position)
    .filter((s) => sectionAllowed(tier, s.type))
    .map(parseSection)
    .filter((s): s is ParsedSection => !!s);
}

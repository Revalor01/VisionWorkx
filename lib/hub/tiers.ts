// Revalor Hub tier gating. Every tier check goes through can() so the feature
// table in the build brief lives in exactly one place.

import type { HubSectionType, HubTier } from "./types";

export type HubFeature =
  | "profile"            // Hub profile page + category
  | "click_actions"      // click-to-call / directions
  | "microsite"          // own subdomain microsite
  | "custom_domain"
  | "full_sections"      // every template section (Listing gets the basic set)
  | "contact_form"       // contact form → leads
  | "included_module"    // one VisionWorkx Module included (Microsite buys it as an add-on)
  | "full_report"        // full monthly performance report (Listing gets the basic one)
  | "styling";           // pick the profile's look & feel (design + brand colour); Listing is locked to the standard look

const FEATURES: Record<HubTier, ReadonlySet<HubFeature>> = {
  listing: new Set<HubFeature>(["profile", "click_actions"]),
  microsite: new Set<HubFeature>(["profile", "click_actions", "microsite", "full_sections", "contact_form", "full_report", "styling"]),
  pro: new Set<HubFeature>([
    "profile", "click_actions", "microsite", "custom_domain", "full_sections", "contact_form", "included_module", "full_report", "styling",
  ]),
};

export function can(tenant: { tier: HubTier } | HubTier, feature: HubFeature): boolean {
  const tier = typeof tenant === "string" ? tenant : tenant.tier;
  return FEATURES[tier]?.has(feature) ?? false;
}

/** Section types a Listing shows: the basic set. Higher tiers show every type. */
export const BASIC_SECTIONS: ReadonlySet<HubSectionType> = new Set<HubSectionType>(["services", "faq"]);

export function sectionAllowed(tier: HubTier, type: HubSectionType): boolean {
  return can(tier, "full_sections") || BASIC_SECTIONS.has(type);
}

export const TIER_LABELS: Record<HubTier, string> = {
  listing: "Listing",
  microsite: "Microsite",
  pro: "Pro",
};

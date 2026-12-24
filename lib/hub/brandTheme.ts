// Revalor Hub: turn a paid listing's chosen colour preset into the CSS custom
// properties the directory profile page (/b/[slug]) paints with. Free listings
// get null (they keep the standard navy/copper look). Pure, so it's unit-tested.

import { can } from "./tiers";
import { templateFor, themeFor, type ThemePreset } from "./templates";
import type { HubTier } from "./types";

/** The hub.css tokens a listing's colour choice overrides on `.hub-root`. */
export function brandVars(p: ThemePreset): Record<string, string> {
  return {
    "--navy": p.brand,
    "--navy-deep": `color-mix(in srgb, ${p.brand} 74%, #000)`,
    "--navy-mid": `color-mix(in srgb, ${p.brand} 84%, #7f9bd0)`,
    "--copper": p.accent,
    "--copper-dark": `color-mix(in srgb, ${p.accent} 78%, #000)`,
    "--peach": `color-mix(in srgb, ${p.accent} 48%, #fff)`,
    "--peach-tint": `color-mix(in srgb, ${p.accent} 14%, #fff)`,
    "--peach-tint-2": `color-mix(in srgb, ${p.accent} 10%, #fff)`,
    "--sand": p.surface,
    // Text on the accent (copper) buttons — the preset says what stays readable.
    "--on-copper": p.onAccent,
  };
}

/**
 * The colour overrides for a listing's profile page, or null when it doesn't get
 * to style (the free Listing tier). Paid tiers use their chosen preset, falling
 * back to the template's first preset when they haven't picked one.
 */
export function brandThemeFor(listing: { tier: HubTier; template_key: string; theme: unknown }): Record<string, string> | null {
  if (!can(listing, "styling")) return null;
  return brandVars(themeFor(templateFor(listing.template_key), listing.theme));
}

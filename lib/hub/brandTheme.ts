// Revalor Hub: turn a paid listing's chosen colour preset into the CSS custom
// properties the directory profile page (/b/[slug]) paints with. Free listings
// get null (they keep the standard navy/copper look). Pure, so it's unit-tested.

import { can } from "./tiers";
import { templateFor, themeFor, type ThemePreset } from "./templates";
import type { HubTier } from "./types";

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** `share` of `hex`, the rest `other`, as a hex colour (same maths as CSS color-mix in srgb). */
export function mix(hex: string, other: string, share: number): string {
  const b = rgb(other);
  return `#${rgb(hex).map((v, i) => Math.round(v * share + b[i] * (1 - share)).toString(16).padStart(2, "0")).join("")}`;
}

/** WCAG contrast ratio between two hex colours. */
export function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = rgb(hex).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const AA = 4.5;
const DARK_TEXT = "#111827";

/**
 * The accent darkened until it reads as text on white and on its own pale tint,
 * and takes white text when used as a background. The bright accent stays for buttons.
 */
function accentInk(accent: string): string {
  const tint = mix(accent, "#ffffff", 0.14);
  let share = 1;
  while (share > 0 && contrast(mix(accent, "#000000", share), tint) < AA) share -= 0.02;
  return mix(accent, "#000000", share);
}

/** The hub.css tokens a listing's colour choice overrides on `.hub-root`. */
export function brandVars(p: ThemePreset): Record<string, string> {
  const ink = accentInk(p.accent);
  // Button text: the preset's own choice if it's readable, else dark or white.
  const onAccent = [p.onAccent, DARK_TEXT, "#FFFFFF"].find((c) => contrast(c, p.accent) >= AA) ?? DARK_TEXT;
  const darkText = contrast(onAccent, "#000000") < contrast(onAccent, "#FFFFFF");
  return {
    "--navy": p.brand,
    "--navy-deep": `color-mix(in srgb, ${p.brand} 74%, #000)`,
    "--navy-mid": `color-mix(in srgb, ${p.brand} 84%, #7f9bd0)`,
    "--copper": p.accent,
    "--accent-ink": ink,
    "--copper-dark": ink,
    // Hover moves away from the button text colour, so it never loses contrast.
    "--copper-hover": mix(p.accent, darkText ? "#ffffff" : "#000000", 0.86),
    "--peach": `color-mix(in srgb, ${p.accent} 48%, #fff)`,
    "--peach-tint": `color-mix(in srgb, ${p.accent} 14%, #fff)`,
    "--peach-tint-2": `color-mix(in srgb, ${p.accent} 10%, #fff)`,
    "--sand": p.surface,
    "--on-copper": onAccent,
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

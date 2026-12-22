// Versioned legal text for Revalor Hub. Each published version is its own file and is never edited
// once live (an old version must stay exactly as a customer saw it). To change the Terms: add a new
// file, add it here, and bump the CURRENT_* constant.
import { TERMS_2026_12_19 } from "./terms-2026-12-19";
import { TERMS_2026_12_20 } from "./terms-2026-12-20";
import { PRIVACY_2026_12_19 } from "./privacy-2026-12-19";
import { PRIVACY_2026_12_20 } from "./privacy-2026-12-20";
import { PROHIBITED_2026_12_19 } from "./prohibited-2026-12-19";

export const CURRENT_TERMS_VERSION = "2026-12-20";
export const CURRENT_PRIVACY_VERSION = "2026-12-20";

/**
 * The oldest Terms version a customer can have accepted without being asked again.
 * Leave it alone for a typo or contact-line fix (add a new version file and bump CURRENT_TERMS_VERSION
 * only). For a MATERIAL change (fees, renewal, refunds, arbitration, liability), also raise this to the
 * new version: every active customer who accepted an older one then sees the blocking prompt on their
 * Hub page. 2026-12-19 to 2026-12-20 changed only the contact block, so nobody is asked today.
 */
export const MIN_ACCEPTED_TERMS_VERSION = "2026-12-19";

const VERSION_RE = /^\d{4}-\d{2}-\d{2}$/;
/** True when a customer whose latest accepted Terms version is this one must accept the current Terms. */
export function needsReacceptance(acceptedVersion: string | null | undefined): boolean {
  if (!acceptedVersion || !VERSION_RE.test(acceptedVersion)) return true;
  return acceptedVersion < MIN_ACCEPTED_TERMS_VERSION; // ISO dates compare correctly as strings
}
export const CURRENT_PROHIBITED_VERSION = "2026-12-19";

export const TERMS_VERSIONS: Readonly<Record<string, string>> = { "2026-12-19": TERMS_2026_12_19, "2026-12-20": TERMS_2026_12_20 };
export const PRIVACY_VERSIONS: Readonly<Record<string, string>> = { "2026-12-19": PRIVACY_2026_12_19, "2026-12-20": PRIVACY_2026_12_20 };
export const PROHIBITED_VERSIONS: Readonly<Record<string, string>> = { "2026-12-19": PROHIBITED_2026_12_19 };

export type LegalKind = "terms" | "privacy" | "prohibited";
const TABLES: Record<LegalKind, Readonly<Record<string, string>>> = { terms: TERMS_VERSIONS, privacy: PRIVACY_VERSIONS, prohibited: PROHIBITED_VERSIONS };
export const CURRENT: Record<LegalKind, string> = { terms: CURRENT_TERMS_VERSION, privacy: CURRENT_PRIVACY_VERSION, prohibited: CURRENT_PROHIBITED_VERSION };

/** The exact text of one version, or null when there is no such version. */
export function legalText(kind: LegalKind, version: string): string | null {
  const t = TABLES[kind];
  return Object.prototype.hasOwnProperty.call(t, version) ? t[version] : null;
}

export function legalVersions(kind: LegalKind): string[] {
  return Object.keys(TABLES[kind]).sort().reverse();
}

/** Any [ALL CAPS] placeholder still in the text (markdown links like [Terms](/terms) don't match). */
export function placeholders(text: string): string[] {
  return [...new Set(text.match(/\[[A-Z][A-Z ]*[A-Z]\]/g) ?? [])];
}

export const LEGAL_PATHS: Record<LegalKind, string> = { terms: "/terms", privacy: "/privacy", prohibited: "/prohibited-businesses" };
export const LEGAL_TITLES: Record<LegalKind, string> = { terms: "Terms of Service", privacy: "Privacy Policy", prohibited: "Prohibited Businesses Policy" };

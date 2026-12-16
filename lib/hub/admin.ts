// Revalor Hub admin API (Phase 3b): who may call it, and the checks on every input.
// Routes live in app/api/admin/hub/*; the contract is documented in HUB_ADMIN_API.md.

import { timingSafeEqual } from "node:crypto";
import { TEMPLATES } from "./templates";
import type { HubStatus, HubTier } from "./types";

export const TIERS: HubTier[] = ["listing", "microsite", "pro"];
export const STATUSES: HubStatus[] = ["draft", "active", "paused"];
export const PLACEMENT_TYPES = ["featured", "category_top", "spotlight"] as const;
export type PlacementType = (typeof PLACEMENT_TYPES)[number];

/** Same list as the vw_hub_listings_subdomain_format check (migration 000014). */
export const RESERVED_SUBDOMAINS = new Set([
  "www", "api", "app", "admin", "mail", "email", "ftp", "hub", "directory", "sites",
  "revalor", "support", "help", "status", "login", "secure", "billing", "static", "cdn",
]);
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$/;
const SUBDOMAIN_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const EMAIL_RE = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/i;

/** True when the request carries `Authorization: Bearer <HUB_ADMIN_SECRET>` (constant-time compare). */
export function hasAdminSecret(authorization: string | null, secret: string | undefined): boolean {
  if (!secret || secret.length < 32) return false;
  const m = /^Bearer\s+(.+)$/i.exec(authorization ?? "");
  if (!m) return false;
  const token = m[1];
  const a = Buffer.from(token);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** "Joe's Plumbing & Heating" → "joes-plumbing-heating" (3–48 chars) or "" if nothing usable. */
export function slugify(name: string): string {
  const s = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
  return SLUG_RE.test(s) ? s : "";
}

export function checkSubdomain(v: string): string | null {
  if (!SUBDOMAIN_RE.test(v)) return "subdomain must be lowercase letters, numbers and dashes (1–63, not starting or ending with a dash).";
  if (RESERVED_SUBDOMAINS.has(v)) return `"${v}" is reserved.`;
  return null;
}

export interface CreateTenant {
  business_name: string;
  slug: string;
  tier: HubTier;
  template_key: string;
  city: string | null;
  region: string | null;
  phone: string | null;
  email: string | null;
  categories: string[];
  owner_email: string | null;
  /** Attach the listing to this existing workspace instead of creating one. */
  workspace_slug: string | null;
}

export function parseCreate(raw: unknown): Parsed<CreateTenant> {
  const b = obj(raw);
  const business_name = str(b.business_name);
  if (!business_name || business_name.length > 120) return { ok: false, error: "business_name is required (1–120 characters)." };
  const slug = str(b.slug).toLowerCase() || slugify(business_name);
  if (!SLUG_RE.test(slug)) return { ok: false, error: "slug must be 3–48 lowercase letters, numbers and dashes." };
  const tier = (str(b.tier) || "listing") as HubTier;
  if (!TIERS.includes(tier)) return { ok: false, error: `tier must be one of ${TIERS.join(", ")}.` };
  const template_key = str(b.template_key) || "trades";
  if (!(template_key in TEMPLATES)) return { ok: false, error: `template_key must be one of ${Object.keys(TEMPLATES).join(", ")}.` };
  const owner_email = str(b.owner_email).toLowerCase() || null;
  if (owner_email && !EMAIL_RE.test(owner_email)) return { ok: false, error: "owner_email isn't a valid email address." };
  const email = str(b.email) || null;
  if (email && !EMAIL_RE.test(email)) return { ok: false, error: "email isn't a valid email address." };
  const workspace_slug = str(b.workspace_slug).toLowerCase() || null;
  if (workspace_slug && !SLUG_RE.test(workspace_slug)) return { ok: false, error: "workspace_slug isn't a valid workspace slug." };
  const categories = Array.isArray(b.categories) ? [...new Set(b.categories.map(str).filter(Boolean))] : [];
  if (categories.length > 3) return { ok: false, error: "Up to 3 categories." };
  const short = (k: string, max: number) => {
    const v = str(b[k]);
    return v ? v.slice(0, max) : null;
  };
  return {
    ok: true,
    value: { business_name, slug, tier, template_key, city: short("city", 100), region: short("region", 50), phone: short("phone", 40), email, categories, owner_email, workspace_slug },
  };
}

export interface PatchTenant {
  status?: HubStatus;
  tier?: HubTier;
  /** null removes the site address. */
  subdomain?: string | null;
  template_key?: string;
  veteran_owned?: boolean;
  business_name?: string;
}

export function parsePatch(raw: unknown): Parsed<PatchTenant> {
  const b = obj(raw);
  const out: PatchTenant = {};
  if ("status" in b) {
    if (!STATUSES.includes(b.status as HubStatus)) return { ok: false, error: `status must be one of ${STATUSES.join(", ")}.` };
    out.status = b.status as HubStatus;
  }
  if ("tier" in b) {
    if (!TIERS.includes(b.tier as HubTier)) return { ok: false, error: `tier must be one of ${TIERS.join(", ")}.` };
    out.tier = b.tier as HubTier;
  }
  if ("subdomain" in b) {
    if (b.subdomain === null || b.subdomain === "") out.subdomain = null;
    else {
      const s = str(b.subdomain).toLowerCase();
      const err = checkSubdomain(s);
      if (err) return { ok: false, error: err };
      out.subdomain = s;
    }
  }
  if ("template_key" in b) {
    if (!(str(b.template_key) in TEMPLATES)) return { ok: false, error: `template_key must be one of ${Object.keys(TEMPLATES).join(", ")}.` };
    out.template_key = str(b.template_key);
  }
  if ("veteran_owned" in b) {
    if (typeof b.veteran_owned !== "boolean") return { ok: false, error: "veteran_owned must be true or false." };
    out.veteran_owned = b.veteran_owned;
  }
  if ("business_name" in b) {
    const n = str(b.business_name);
    if (!n || n.length > 120) return { ok: false, error: "business_name must be 1–120 characters." };
    out.business_name = n;
  }
  if (!Object.keys(out).length) return { ok: false, error: "Nothing to change. Send status, tier, subdomain, template_key, veteran_owned or business_name." };
  return { ok: true, value: out };
}

export interface CreatePlacement {
  slug: string;
  type: PlacementType;
  category_slug: string | null;
  starts_at: string;
  ends_at: string;
}

const MAX_PLACEMENT_DAYS = 366;

function isoDate(v: unknown): string | null {
  const s = str(v);
  if (!s) return null;
  const t = Date.parse(s);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

export function parsePlacement(raw: unknown, now = new Date()): Parsed<CreatePlacement> {
  const b = obj(raw);
  const slug = str(b.slug).toLowerCase();
  if (!SLUG_RE.test(slug)) return { ok: false, error: "slug (the listing's slug) is required." };
  const type = str(b.type) as PlacementType;
  if (!PLACEMENT_TYPES.includes(type)) return { ok: false, error: `type must be one of ${PLACEMENT_TYPES.join(", ")}.` };
  const category_slug = str(b.category_slug).toLowerCase() || null;
  if (type === "category_top" && !category_slug) return { ok: false, error: "category_top needs category_slug." };
  const starts_at = "starts_at" in b ? isoDate(b.starts_at) : now.toISOString();
  if (!starts_at) return { ok: false, error: "starts_at must be a date/time (ISO 8601)." };
  let ends_at: string | null;
  if ("ends_at" in b) ends_at = isoDate(b.ends_at);
  else if (typeof b.days === "number" && Number.isInteger(b.days) && b.days > 0) ends_at = new Date(Date.parse(starts_at) + b.days * 864e5).toISOString();
  else return { ok: false, error: "Send ends_at (ISO 8601) or days (whole number)." };
  if (!ends_at) return { ok: false, error: "ends_at must be a date/time (ISO 8601)." };
  if (ends_at <= starts_at) return { ok: false, error: "ends_at must be after starts_at." };
  if (Date.parse(ends_at) - Date.parse(starts_at) > MAX_PLACEMENT_DAYS * 864e5) return { ok: false, error: `A placement can run ${MAX_PLACEMENT_DAYS} days at most.` };
  return { ok: true, value: { slug, type, category_slug: type === "category_top" ? category_slug : null, starts_at, ends_at } };
}

/** Pages through a list: ?limit=1..100 (default 50), ?before=<ISO date> for the next page. */
export function pageParams(sp: URLSearchParams): { limit: number; before: string | null } {
  const n = Number(sp.get("limit"));
  const limit = Number.isInteger(n) && n >= 1 && n <= 100 ? n : 50;
  return { limit, before: isoDate(sp.get("before")) };
}

/** Month keys "YYYY-MM" for the last `months` months, oldest first (UTC). */
export function monthKeys(months: number, now = new Date()): string[] {
  const out: string[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    out.push(d.toISOString().slice(0, 7));
  }
  return out;
}

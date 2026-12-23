// Free Revalor Hub signup (/join): validation and slug choice. Pure, so it is unit tested.
// The server side is app/hub/join/actions.ts.

import { slugify } from "./admin";

export interface JoinInput {
  name: string;
  business: string;
  email: string;
  phone: string;
  city: string;
  region: string;
  /** An active category slug, or "" when the owner picks one later. */
  category: string;
}

const EMAIL_RE = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/i;

function clean(v: unknown, max: number): string {
  return typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

/** `categories` is the set of active category slugs; anything else is dropped. */
export function parseJoin(raw: unknown, categories: ReadonlySet<string>): { ok: true; value: JoinInput } | { ok: false; error: string } {
  const b = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const name = clean(b.name, 100);
  const business = clean(b.business, 120);
  const email = clean(b.email, 200).toLowerCase();
  const phone = clean(b.phone, 40);
  const city = clean(b.city, 100);
  const region = clean(b.region, 50);
  const cat = clean(b.category, 48);
  if (!name) return { ok: false, error: "Please add your name." };
  if (!business) return { ok: false, error: "Please add your business name." };
  if (!EMAIL_RE.test(email)) return { ok: false, error: "Please enter a valid email address." };
  if (phone && phone.replace(/\D/g, "").length < 7) return { ok: false, error: "That phone number doesn’t look right." };
  if (!city) return { ok: false, error: "Please add the town or city you’re based in." };
  return { ok: true, value: { name, business, email, phone, city, region, category: categories.has(cat) ? cat : "" } };
}

/** Listing addresses to try, in order: the plain name first, then the name with the town, then a random suffix. */
export function joinSlugCandidates(business: string, city: string, random: () => string): string[] {
  const base = slugify(business);
  const withCity = slugify(`${business} ${city}`);
  const stem = (base || withCity || "business").slice(0, 40).replace(/-+$/g, "");
  const out = [base, withCity, `${stem}-${random()}`, `${stem}-${random()}`].filter(Boolean);
  return [...new Set(out)];
}

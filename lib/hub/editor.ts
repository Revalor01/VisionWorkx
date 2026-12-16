// Revalor Hub client editor: the draft shape and the server-side checks every save and
// publish goes through. Pure (no I/O) so it is unit-tested; the routes in
// app/api/workspace/[slug]/hub/* supply the context (tier, allowed images, categories).

import { DAYS, DAY_LABELS } from "./hours";
import { safeHttpUrl } from "./format";
import { TEMPLATES, type TemplateKey } from "./templates";
import { sectionAllowed } from "./tiers";
import type { HubDay, HubHours, HubListing, HubSectionType, HubTier } from "./types";

export const HUB_MEDIA_BUCKET = "vw-hub-media";
export const MEDIA_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
export const MEDIA_MAX_BYTES = 5 * 1024 * 1024;
export const MAX_CATEGORIES = 3;
export const MAX_SECTIONS = 12;
export const MAX_ITEMS = 24;
export const MAX_RANGES_PER_DAY = 2;
export const SECTION_TYPES: HubSectionType[] = ["services", "testimonials", "gallery", "faq", "cta"];
export const SOCIAL_KEYS = ["facebook", "instagram", "linkedin", "youtube", "tiktok", "x", "google", "yelp", "nextdoor"] as const;

export interface DraftProfile {
  business_name: string;
  tagline: string;
  about: string;
  phone: string;
  email: string;
  website_url: string;
  street: string;
  city: string;
  region: string;
  postal_code: string;
  show_address: boolean;
  service_area: string[];
  socials: Record<string, string>;
  veteran_owned: boolean;
  logo_url: string;
  hero_url: string;
}

export interface DraftSection {
  type: HubSectionType;
  visible: boolean;
  content: Record<string, unknown>;
}

export interface HubDraft {
  profile: DraftProfile;
  hours: HubHours;
  template_key: TemplateKey;
  theme: { preset: string };
  /** Category slugs; the first is the primary one. */
  categories: string[];
  sections: DraftSection[];
}

export interface DraftContext {
  tier: HubTier;
  workspaceId: string;
  /** Public URL prefix of the media bucket: <supabase>/storage/v1/object/public/vw-hub-media/ */
  mediaPrefix: string;
  /** Images already on the live listing (e.g. set by Revalor) stay allowed even if hosted elsewhere. */
  publishedImages: ReadonlySet<string>;
  categorySlugs: ReadonlySet<string>;
  /** Live template/theme — kept as-is for tiers without a microsite. */
  current: { template_key: TemplateKey; theme: { preset: string }; veteran_owned: boolean };
}

export type DraftResult = { ok: true; draft: HubDraft } | { ok: false; errors: string[] };

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const text = (v: unknown): string => (typeof v === "string" ? v.replace(/\r\n/g, "\n").trim() : "");

export function mediaPrefix(supabaseUrl: string): string {
  return `${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/public/${HUB_MEDIA_BUCKET}/`;
}

/** Storage path of an image in this workspace's folder, or null if the URL isn't one. */
export function ownMediaPath(url: string, ctx: Pick<DraftContext, "mediaPrefix" | "workspaceId">): string | null {
  if (!url.startsWith(ctx.mediaPrefix)) return null;
  const path = url.slice(ctx.mediaPrefix.length);
  return /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/.test(path) && path.startsWith(`${ctx.workspaceId}/`) ? path : null;
}

/** Every image URL a draft uses (logo, main photo, gallery). */
export function draftImages(d: Pick<HubDraft, "profile" | "sections">): string[] {
  const out = [d.profile.logo_url, d.profile.hero_url];
  for (const s of d.sections) if (s.type === "gallery") for (const i of arr(s.content.images)) out.push(text(obj(i).url));
  return out.filter(Boolean);
}

/** Checks and tidies a draft. Every message is written for the business owner. */
export function validateDraft(raw: unknown, ctx: DraftContext): DraftResult {
  const errors: string[] = [];
  const r = obj(raw);
  const p = obj(r.profile);

  const field = (key: keyof DraftProfile, label: string, max: number, required = false): string => {
    const v = text(p[key]);
    if (required && !v) errors.push(`${label} is required.`);
    if (v.length > max) errors.push(`${label} is too long (${max} characters max).`);
    return v.slice(0, max);
  };
  const image = (v: unknown, label: string): string => {
    const u = text(v);
    if (!u) return "";
    if (ownMediaPath(u, ctx) || ctx.publishedImages.has(u)) return u;
    errors.push(`${label}: please upload the photo again.`);
    return "";
  };

  const phone = field("phone", "Phone", 40);
  if (phone && phone.replace(/\D/g, "").length < 7) errors.push("Phone doesn't look like a phone number.");
  const email = field("email", "Email", 254);
  if (email && !/^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/i.test(email)) errors.push("Email doesn't look like an email address.");
  let website = field("website_url", "Website", 500);
  if (website && !/^https?:\/\//i.test(website)) website = `https://${website}`;
  if (website && !safeHttpUrl(website)) errors.push("Website must be a web address, like https://example.com.");

  const service_area = [...new Set(arr(p.service_area).map(text).filter(Boolean))];
  if (service_area.length > 20) errors.push("Areas served: 20 places at most.");
  if (service_area.some((a) => a.length > 60)) errors.push("Areas served: each place must be 60 characters or fewer.");

  const socials: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj(p.socials))) {
    const u = text(v);
    if (!u) continue;
    if (!(SOCIAL_KEYS as readonly string[]).includes(k)) continue;
    if (!/^https:\/\//i.test(u) || !safeHttpUrl(u) || u.length > 300) errors.push(`Social link (${k}) must start with https://`);
    else socials[k] = u;
  }

  const profile: DraftProfile = {
    business_name: field("business_name", "Business name", 120, true),
    tagline: field("tagline", "Tagline", 160),
    about: field("about", "About", 4000),
    phone,
    email,
    website_url: website,
    street: field("street", "Street", 200),
    city: field("city", "City", 100),
    region: field("region", "State", 50),
    postal_code: field("postal_code", "ZIP code", 20),
    show_address: p.show_address !== false,
    service_area: service_area.slice(0, 20).map((a) => a.slice(0, 60)),
    socials,
    // Revalor verifies veteran ownership (it puts a business in the Hub's veteran-owned list), so owners can't change it.
    veteran_owned: ctx.current.veteran_owned,
    logo_url: image(p.logo_url, "Logo"),
    hero_url: image(p.hero_url, "Main photo"),
  };

  const hours = validateHours(r.hours, errors);

  let template_key = ctx.current.template_key;
  let theme = ctx.current.theme;
  if (ctx.tier !== "listing") {
    const t = text(r.template_key) as TemplateKey;
    if (!(t in TEMPLATES)) errors.push("Choose one of the site templates.");
    else {
      template_key = t;
      const preset = text(obj(r.theme).preset);
      theme = { preset: TEMPLATES[t].themes.some((x) => x.key === preset) ? preset : TEMPLATES[t].themes[0].key };
    }
  }

  const categories = [...new Set(arr(r.categories).map(text))].filter((c) => ctx.categorySlugs.has(c));
  if (categories.length > MAX_CATEGORIES) errors.push(`Choose up to ${MAX_CATEGORIES} categories.`);

  const rawSections = arr(r.sections);
  if (rawSections.length > MAX_SECTIONS) errors.push(`Up to ${MAX_SECTIONS} sections.`);
  const sections: DraftSection[] = [];
  for (const s of rawSections.slice(0, MAX_SECTIONS)) {
    const o = obj(s);
    const type = text(o.type) as HubSectionType;
    if (!SECTION_TYPES.includes(type)) continue;
    if (!sectionAllowed(ctx.tier, type)) {
      errors.push(`Your plan doesn't include a "${type}" section.`);
      continue;
    }
    sections.push({ type, visible: o.visible !== false, content: sectionContent(type, obj(o.content), image) });
  }

  if (errors.length) return { ok: false, errors: [...new Set(errors)] };
  return { ok: true, draft: { profile, hours, template_key, theme, categories: categories.slice(0, MAX_CATEGORIES), sections } };
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function validateHours(raw: unknown, errors: string[]): HubHours {
  const out: HubHours = {};
  const h = obj(raw);
  for (const day of DAYS) {
    const ranges = arr(h[day]);
    if (ranges.length > MAX_RANGES_PER_DAY) errors.push(`${DAY_LABELS[day]}: ${MAX_RANGES_PER_DAY} time ranges at most.`);
    const ok: [string, string][] = [];
    for (const rg of ranges.slice(0, MAX_RANGES_PER_DAY)) {
      const [a, b] = arr(rg).map(text);
      if (!TIME.test(a ?? "") || !TIME.test(b ?? "")) errors.push(`${DAY_LABELS[day]}: enter opening and closing times.`);
      else if (a >= b) errors.push(`${DAY_LABELS[day]}: closing time must be after opening time.`);
      else ok.push([a, b]);
    }
    ok.sort((x, y) => x[0].localeCompare(y[0]));
    if (ok.length === 2 && ok[1][0] < ok[0][1]) errors.push(`${DAY_LABELS[day]}: the two time ranges overlap.`);
    if (ok.length) out[day as HubDay] = ok;
  }
  return out;
}

function sectionContent(
  type: HubSectionType,
  c: Record<string, unknown>,
  image: (v: unknown, label: string) => string,
): Record<string, unknown> {
  const title = text(c.title).slice(0, 120);
  const items = arr(c.items).slice(0, MAX_ITEMS).map(obj);
  const base = title ? { title } : {};
  switch (type) {
    case "services":
      return { ...base, items: items.map((i) => ({ name: text(i.name).slice(0, 120), description: text(i.description).slice(0, 400) })).filter((i) => i.name) };
    case "faq":
      return { ...base, items: items.map((i) => ({ question: text(i.question).slice(0, 200), answer: text(i.answer).slice(0, 1000) })).filter((i) => i.question && i.answer) };
    case "testimonials":
      return { ...base, items: items.map((i) => ({ quote: text(i.quote).slice(0, 600), author: text(i.author).slice(0, 80) })).filter((i) => i.quote) };
    case "gallery":
      return {
        ...base,
        images: arr(c.images)
          .slice(0, MAX_ITEMS)
          .map(obj)
          .map((i) => ({ url: image(i.url, "Gallery photo"), alt: text(i.alt).slice(0, 200) }))
          .filter((i) => i.url),
      };
    case "cta":
      return { ...base, text: text(c.text).slice(0, 400), button_label: text(c.button_label).slice(0, 40) };
  }
}

/** Builds the editor's starting draft from what is live now. */
/** Live listing columns the editor needs (read with the service role, so street/postal code are the real ones). */
export type LiveListing = Pick<
  HubListing,
  | "business_name" | "tagline" | "about" | "phone" | "email" | "website_url" | "street" | "city" | "region" | "postal_code"
  | "show_address" | "service_area" | "socials" | "veteran_owned" | "logo_url" | "hero_url" | "hours" | "template_key" | "theme"
>;

export function draftFromLive(
  l: LiveListing,
  sections: { type: HubSectionType; visible: boolean; content: Record<string, unknown>; position: number }[],
  categories: string[],
): HubDraft {
  const s = (v: string | null) => v ?? "";
  const t = (l.template_key in TEMPLATES ? l.template_key : "trades") as TemplateKey;
  const preset = typeof l.theme?.preset === "string" ? l.theme.preset : TEMPLATES[t].themes[0].key;
  return {
    profile: {
      business_name: l.business_name,
      tagline: s(l.tagline),
      about: s(l.about),
      phone: s(l.phone),
      email: s(l.email),
      website_url: s(l.website_url),
      street: s(l.street),
      city: s(l.city),
      region: s(l.region),
      postal_code: s(l.postal_code),
      show_address: l.show_address,
      service_area: l.service_area ?? [],
      socials: l.socials ?? {},
      veteran_owned: l.veteran_owned,
      logo_url: s(l.logo_url),
      hero_url: s(l.hero_url),
    },
    hours: l.hours ?? {},
    template_key: t,
    theme: { preset },
    categories,
    sections: [...sections].sort((a, b) => a.position - b.position).map(({ type, visible, content }) => ({ type, visible, content: content ?? {} })),
  };
}

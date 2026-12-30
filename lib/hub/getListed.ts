// Revalor Hub "Get listed" page: plans, add-ons, checklist, totals and the enquiry email.
// Pure functions so the page, the server action and the tests share one source.
//
// PRICES mirror revalor-admin /pricing (Hub row, public feed /api/public/pricing/hub).
// Change them there first, then here: this file is the only place the Hub site hard-codes them.

export type PlanId = "listing" | "page" | "plus" | "pro";
export type AddonId = "none" | "starter" | "growth" | "pro";

export interface Plan {
  id: PlanId;
  name: string;
  blurb: string;
  monthly: number;
  /** Yearly price; null for the free plan. */
  yearly: number | null;
  /** One-time setup, charged on monthly billing only (waived on yearly). */
  setup: number;
  popular?: boolean;
  /** Has its own microsite (Page and up). */
  site: boolean;
  /** Second page (Plus and Pro). */
  secondPage: boolean;
  /** Booking and lead capture already included (Plus and Pro). */
  modules: boolean;
  features: string[];
}

export const PLANS: readonly Plan[] = [
  {
    id: "listing", name: "Hub Listing", blurb: "Get found in the Revalor Hub directory.",
    monthly: 0, yearly: null, setup: 0, site: false, secondPage: false, modules: false,
    features: ["Listing in your category and towns", "Call and Directions buttons", "Logo, description and photos", "Veteran-owned badge, if eligible", "Edit your details any time"],
  },
  {
    id: "page", name: "Hub Page", blurb: "Your listing plus a one-page website we build for you.",
    monthly: 29, yearly: 279, setup: 0, popular: true, site: true, secondPage: false, modules: false,
    features: ["Everything in Hub Listing", "One-page microsite at yourname.sites.revalorllc.com", "Choice of 4 professional templates", "Services, hours, photos and contact", "Mobile-ready, secure (SSL), hosting included", "No setup fee"],
  },
  {
    id: "plus", name: "Hub Plus", blurb: "Two pages, booking and lead capture built in.",
    monthly: 89, yearly: 855, setup: 199, site: true, secondPage: true, modules: true,
    features: ["Everything in Hub Page", "A second page: menu, full services, gallery or FAQ", "Lead capture and online booking", "Submissions dashboard", "Automatic emails (1,000 a month)", "$199 setup, waived on yearly"],
  },
  {
    id: "pro", name: "Hub Pro", blurb: "Everything in Plus, with every module and more email.",
    monthly: 159, yearly: 1525, setup: 199, site: true, secondPage: true, modules: true,
    features: ["Everything in Hub Plus", "Quote calculator and intake form", "Automatic emails (5,000 a month)", "Connect your own domain", "$199 setup, waived on yearly"],
  },
];

export interface Addon {
  id: AddonId;
  name: string;
  monthly: number;
  sub: string;
}

/** Optional VisionWorkx plan for Listing and Page. Plus and Pro already include the modules. */
export const ADDONS: readonly Addon[] = [
  { id: "none", name: "No add-on", monthly: 0, sub: "Add one later" },
  { id: "starter", name: "VisionWorkx Starter", monthly: 49, sub: "$49/mo · 1,000 emails" },
  { id: "growth", name: "VisionWorkx Growth", monthly: 129, sub: "$129/mo · 5,000 emails" },
  { id: "pro", name: "VisionWorkx Pro", monthly: 299, sub: "$299/mo · 20,000 emails" },
];

export const ADDON_YEARLY_DISCOUNT = 0.2;
export const ADDON_TRIAL_DAYS = 14;

export function planById(id: string): Plan | undefined {
  return PLANS.find((p) => p.id === id);
}
/** The plan /get-listed opens on: one the visitor chose (link or earlier pick), otherwise Free. Never a paid default. */
export function initialPlan(fromUrl: string | undefined, stored: string | undefined): PlanId {
  return planById(fromUrl ?? "")?.id ?? planById(stored ?? "")?.id ?? "listing";
}

/** True when nothing will ever be charged: the free listing with no paid add-on. */
export function isFreeOnly(plan: PlanId, addon: AddonId): boolean {
  return plan === "listing" && addon === "none";
}

export function addonById(id: string): Addon | undefined {
  return ADDONS.find((a) => a.id === id);
}

export function usd(n: number): string {
  return "$" + Math.round(n).toLocaleString("en-US");
}

export type Billing = "monthly" | "yearly";

/** Price of the plan for one billing period (monthly or yearly). */
export function planPrice(plan: Plan, billing: Billing): number {
  return billing === "yearly" ? (plan.yearly ?? 0) : plan.monthly;
}

/** The lines under a card's monthly price. The yearly price is small print there, never the headline. */
export function priceSmallPrint(plan: Plan): string[] {
  if (plan.yearly === null) return ["No setup fee, no minimum term."];
  const perMonth = "$" + (plan.yearly / 12).toFixed(2);
  const offer = `or ${usd(plan.yearly)}/year (${perMonth}/mo, save ${usd(plan.monthly * 12 - plan.yearly)}`;
  if (!plan.setup) return [`${offer}). No setup fee.`];
  return [`${usd(plan.setup)} one-time setup on monthly.`, `${offer}, ${usd(plan.setup)} setup waived yearly).`];
}

/** One-time setup actually due: waived on yearly billing. */
export function setupDue(plan: Plan, billing: Billing): number {
  return billing === "yearly" ? 0 : plan.setup;
}

export function addonPrice(addon: Addon, billing: Billing): number {
  return billing === "yearly" ? Math.round(addon.monthly * 12 * (1 - ADDON_YEARLY_DISCOUNT)) : addon.monthly;
}

export function dueAtLaunch(plan: Plan, billing: Billing): number {
  return setupDue(plan, billing) + planPrice(plan, billing);
}

/** An add-on only applies where the plan doesn't already include the modules. */
export function addonAllowed(plan: Plan): boolean {
  return !plan.modules;
}

export interface CheckItem {
  id: string;
  group: string;
  label: string;
  hint: string;
  when: "all" | "site" | "plus" | "modules";
}

export const CHECKLIST: readonly CheckItem[] = [
  { id: "name", group: "Business basics", label: "Business name", hint: "Exactly as customers know it", when: "all" },
  { id: "cat", group: "Business basics", label: "Category and towns you serve", hint: "e.g. Plumbing · Dover, Camden, Smyrna", when: "all" },
  { id: "phone", group: "Business basics", label: "Phone number for customers", hint: "The number your Call button should ring", when: "all" },
  { id: "addr", group: "Business basics", label: "Street address, or service area only", hint: "Used for Directions; you can keep it private", when: "all" },
  { id: "hours", group: "Business basics", label: "Business hours", hint: "Including weekends and holidays", when: "all" },
  { id: "tag", group: "Your story", label: "One-line tagline", hint: "Under 80 characters, what you do best", when: "all" },
  { id: "about", group: "Your story", label: "Short description", hint: "2 to 4 sentences about your business", when: "all" },
  { id: "svc", group: "Your story", label: "Services or products", hint: "Up to 8, with a short description of each", when: "all" },
  { id: "logo", group: "Logo and photos", label: "Logo file", hint: "PNG or SVG", when: "all" },
  { id: "pics", group: "Logo and photos", label: "3 or more photos", hint: "Your work, team, storefront or products", when: "all" },
  { id: "cover", group: "Logo and photos", label: "Wide cover photo", hint: "Landscape, at least 1600 px wide", when: "site" },
  { id: "portrait", group: "Logo and photos", label: "Owner or team photo (optional)", hint: "Builds trust on service businesses", when: "site" },
  { id: "addrweb", group: "Your microsite", label: "Web address you want", hint: "yourname.sites.revalorllc.com", when: "site" },
  { id: "links", group: "Your microsite", label: "Website and social links to show", hint: "Facebook, Instagram, Google profile", when: "site" },
  { id: "page2", group: "Your microsite", label: "Content for your second page", hint: "Menu, full services list, gallery or FAQ", when: "plus" },
  { id: "forms", group: "Booking and lead capture", label: "Which forms you want", hint: "Booking, lead capture, quote calculator or intake", when: "modules" },
  { id: "alerts", group: "Booking and lead capture", label: "Where alerts should go", hint: "Email for new bookings and leads", when: "modules" },
  { id: "vet", group: "Veteran-owned badge", label: "Tell us if you’re veteran-owned", hint: "We’ll confirm eligibility for the badge (optional)", when: "all" },
];

/** Checklist items that apply to this plan, and whether an add-on is chosen. */
export function visibleChecklist(plan: Plan, addon: AddonId): CheckItem[] {
  const hasModules = plan.modules || (addonAllowed(plan) && addon !== "none");
  return CHECKLIST.filter(
    (i) => i.when === "all" || (i.when === "site" && plan.site) || (i.when === "plus" && plan.secondPage) || (i.when === "modules" && hasModules),
  );
}

export interface Enquiry {
  name: string;
  business: string;
  email: string;
  phone: string;
  plan: PlanId;
  billing: Billing;
  addon: AddonId;
  /** Ids of checklist items the client says are ready. */
  ready: string[];
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function clean(v: unknown, max: number): string {
  return typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max) : "";
}

/** Validates the untrusted form payload. Returns the cleaned enquiry or a message for the visitor. */
export function parseEnquiry(raw: unknown): { ok: true; value: Enquiry } | { ok: false; error: string } {
  const b = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const name = clean(b.name, 100);
  const business = clean(b.business, 120);
  const email = clean(b.email, 200).toLowerCase();
  const phone = clean(b.phone, 40);
  if (!name || !business) return { ok: false, error: "Please add your name and your business name." };
  if (!EMAIL_RE.test(email)) return { ok: false, error: "Please enter a valid email address." };
  if (phone && phone.replace(/\D/g, "").length < 7) return { ok: false, error: "That phone number doesn’t look right." };
  const plan = planById(clean(b.plan, 20));
  if (!plan) return { ok: false, error: "Please choose a plan." };
  const billing: Billing = b.billing === "yearly" && plan.yearly !== null ? "yearly" : "monthly";
  const addonRaw = addonById(clean(b.addon, 20));
  const addon: AddonId = addonRaw && addonAllowed(plan) ? addonRaw.id : "none";
  const valid = new Set(visibleChecklist(plan, addon).map((i) => i.id));
  const ready = Array.isArray(b.ready) ? [...new Set(b.ready.filter((x): x is string => typeof x === "string" && valid.has(x)))] : [];
  return { ok: true, value: { name, business, email, phone, plan: plan.id, billing, addon, ready } };
}

/** Plain-text email to the Revalor team. */
export function enquiryEmail(e: Enquiry): { subject: string; text: string } {
  const plan = planById(e.plan)!;
  const addon = addonById(e.addon)!;
  const items = visibleChecklist(plan, e.addon);
  const ready = new Set(e.ready);
  const lines = [
    `New Hub listing enquiry from ${e.name} (${e.business}).`,
    "",
    `Email: ${e.email}`,
    `Phone: ${e.phone || "not given"}`,
    "",
    `Plan: ${plan.name}, billed ${e.billing}`,
    plan.id === "listing" ? "Price: free" : `Price: ${usd(planPrice(plan, e.billing))}/${e.billing === "yearly" ? "yr" : "mo"}`,
    `Setup: ${setupDue(plan, e.billing) ? usd(setupDue(plan, e.billing)) : plan.setup ? "waived (yearly)" : "none"}`,
    `Due at launch: ${usd(dueAtLaunch(plan, e.billing))}`,
    addon.id === "none" ? (plan.modules ? "Add-on: not needed (modules included)" : "Add-on: none") : `Add-on: ${addon.name}, ${usd(addonPrice(addon, e.billing))}/${e.billing === "yearly" ? "yr" : "mo"} after a ${ADDON_TRIAL_DAYS}-day trial`,
    "",
    `Checklist: ${items.filter((i) => ready.has(i.id)).length} of ${items.length} ready`,
    ...items.map((i) => `  [${ready.has(i.id) ? "x" : " "}] ${i.label}`),
  ];
  return { subject: `Hub enquiry: ${e.business} (${plan.name})`, text: lines.join("\n") + "\n" };
}

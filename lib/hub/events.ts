// Revalor Hub usage events (Hub 2.0 part D). Pure, unit tested.
// Privacy: no cookies, no personal data. A row is just: event, time, listing (for listing
// events) and a short source label. Counts are taps and views, not unique people.

/** First month with usage counts (Hub 2.0 part D). Earlier months show "—", not 0. */
export const TRACKING_START_MONTH = "2026-12";

export const FUNNEL_EVENTS = [
  "hub_cta_get_listed_click",
  "hub_signup_started",
  "hub_signup_completed",
  "hub_profile_submitted",
  "hub_pricing_viewed",
  "hub_upgrade_started",
  "hub_upgrade_completed",
] as const;
export const LISTING_EVENTS = ["hub_profile_view", "hub_call_click", "hub_directions_click", "hub_website_click"] as const;
export type HubEvent = (typeof FUNNEL_EVENTS)[number] | (typeof LISTING_EVENTS)[number];

/** The only events a browser may report; the rest are recorded by the server when the thing happens. */
export const CLIENT_EVENTS: ReadonlySet<HubEvent> = new Set<HubEvent>([
  "hub_cta_get_listed_click",
  "hub_signup_started",
  "hub_pricing_viewed",
  ...LISTING_EVENTS,
]);
const LISTING_SET: ReadonlySet<string> = new Set(LISTING_EVENTS);
export const isListingEvent = (e: string): boolean => LISTING_SET.has(e);

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$/;
const SOURCE_RE = /^[a-z_]{1,30}$/;

export type ClientEvent = { event: HubEvent; slug: string | null; source: string | null };

export function parseClientEvent(raw: unknown): ClientEvent | null {
  const b = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const event = b.event as HubEvent;
  if (typeof event !== "string" || !CLIENT_EVENTS.has(event)) return null;
  const source = typeof b.source === "string" && SOURCE_RE.test(b.source) ? b.source : null;
  if (isListingEvent(event)) {
    const slug = typeof b.slug === "string" ? b.slug.toLowerCase() : "";
    return SLUG_RE.test(slug) ? { event, slug, source } : null;
  }
  return { event, slug: null, source };
}

/** Crawlers, link previews and headless browsers don't count. */
export function isBot(userAgent: string | null): boolean {
  if (!userAgent) return true;
  return /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|headless|lighthouse|pingdom|monitor|curl|wget|python|httpclient|okhttp/i.test(userAgent);
}

/** Which listing event a click on a link inside a listing (card or profile) is, if any. */
export function classifyListingClick(href: string, website: string | null): HubEvent | null {
  if (href.startsWith("tel:")) return "hub_call_click";
  if (href.startsWith("https://www.google.com/maps/")) return "hub_directions_click";
  if (website && href.replace(/\/$/, "") === website.replace(/\/$/, "")) return "hub_website_click";
  return null;
}

/** Monthly rows from vw_hub_event_months, folded into the admin analytics shape. */
export function foldMonths(rows: { month: string; event: string; n: number | string }[]) {
  const out = new Map<string, { views: number; calls: number; website_clicks: number; directions: number }>();
  const key = { hub_profile_view: "views", hub_call_click: "calls", hub_website_click: "website_clicks", hub_directions_click: "directions" } as const;
  for (const r of rows) {
    const k = key[r.event as keyof typeof key];
    if (!k) continue;
    const m = out.get(r.month) ?? { views: 0, calls: 0, website_clicks: 0, directions: 0 };
    m[k] += Number(r.n);
    out.set(r.month, m);
  }
  return out;
}

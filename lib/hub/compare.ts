// "Microsite vs full website" page: every Revalor figure comes from PLANS in getListed.ts,
// so a price change there updates this page too. The full-website figures are fixed,
// published low-end numbers (see COMPARE_SOURCES); real prices are usually higher.

import { PLANS, planPrice, setupDue, usd, type Billing } from "./getListed";

export const FREELANCER_BUILD = 1500;
export const AGENCY_BUILD = 5000;
export const SITE_MAINTENANCE_MONTH = 30;

const page = () => PLANS.find((p) => p.id === "page")!;

export interface CostBar {
  id: "hub-page" | "freelancer" | "agency";
  name: string;
  total: number;
  /** "from" for the full-website figures, which are low-end. */
  from: boolean;
  how: string;
  mine: boolean;
}

/** Total cost over `years`: build or setup plus monthly upkeep. Hub Page is billed monthly (no setup fee). */
export function costBars(years: 1 | 3): CostBar[] {
  const p = page();
  const months = years * 12;
  const bill: Billing = "monthly";
  const hubSetup = setupDue(p, bill);
  return [
    {
      id: "hub-page", name: p.name, mine: true, from: false,
      total: hubSetup + planPrice(p, bill) * months,
      how: `${hubSetup ? `${usd(hubSetup)} setup + ` : "No setup fee. "}${usd(p.monthly)}/mo. Hosting and security included.`,
    },
    {
      id: "freelancer", name: "Full website: freelancer", mine: false, from: true,
      total: FREELANCER_BUILD + SITE_MAINTENANCE_MONTH * months,
      how: `From ${usd(FREELANCER_BUILD)} to build + from ${usd(SITE_MAINTENANCE_MONTH)}/mo to host and maintain`,
    },
    {
      id: "agency", name: "Full website: agency", mine: false, from: true,
      total: AGENCY_BUILD + SITE_MAINTENANCE_MONTH * months,
      how: `From ${usd(AGENCY_BUILD)} to build + from ${usd(SITE_MAINTENANCE_MONTH)}/mo to host and maintain`,
    },
  ];
}

/** What Hub Page saves against the cheapest full website (the freelancer). */
export function savings(years: 1 | 3): number {
  const [hub, freelancer] = costBars(years);
  return freelancer.total - hub.total;
}

export const STATS = [
  { n: "84%", t: "of consumers surveyed said they had searched online for a local business in the last 3 months.", src: "BrightLocal, Consumer Search Behavior, 2026" },
  { n: "73%", t: "of local searches start on a phone, so your page has to work on mobile.", src: "BrightLocal, 2026" },
  { n: "75%", t: "of people choose a business in under 30 minutes. Be easy to find and call.", src: "BrightLocal, 2026" },
  { n: "41%", t: "of small businesses have an active website. Having one helps you stand out.", src: "BrightLocal, Small Business Marketing Report, 2026" },
] as const;

export const WHATS = [
  { t: "Call and directions", d: "One tap to call you or get driving directions." },
  { t: "Services and hours", d: "What you do, where you work, when you’re open." },
  { t: "Your photos and logo", d: "Real pictures of your work build trust fast." },
  { t: "Built and hosted for you", d: "No software to learn, no plugins to update." },
] as const;

export function tableRows(): { k: string; a: string; b: string }[] {
  const plus = PLANS.find((p) => p.id === "plus")!;
  const p = page();
  return [
    { k: "Upfront cost", a: `${p.setup ? usd(p.setup) : "No"} setup fee on Hub Page`, b: `${usd(FREELANCER_BUILD)} to ${usd(15000)} to build` },
    { k: "Monthly cost", a: `${usd(p.monthly)} to ${usd(plus.monthly)}, hosting included`, b: `${usd(SITE_MAINTENANCE_MONTH)} to ${usd(250)} for hosting and maintenance` },
    { k: "Pages", a: "1 or 2 focused pages", b: "5 to 10 pages or more" },
    { k: "Who builds it", a: "Revalor builds it from your checklist", b: "You hire and manage a freelancer or agency" },
    { k: "Hosting and security", a: "Included", b: "Usually billed separately" },
    { k: "Changes", a: "Edit your hours, photos and details yourself any time", b: "Often billed by the hour" },
    { k: "Directory listing", a: "Included in Revalor Hub", b: "Not included" },
    { k: "Booking and lead capture", a: "Built into Hub Plus and Pro, or a VisionWorkx add-on", b: "Custom build or third-party plugin" },
    { k: "Online store, blog, many pages", a: "Not included", b: "Yes" },
  ];
}

export const FIT_YES = [
  "Need customers to find you, call you and visit",
  "Don’t have a website yet, or have one that’s outdated",
  "Want something professional without a big upfront bill",
  "Don’t want to learn website software or manage a developer",
  "Want to start small and grow later",
];
export const FIT_NO = [
  "Sell products online with a full store",
  "Need many pages, like separate service and location pages",
  "Plan to publish a blog or lots of articles",
  "Need custom features, logins or integrations",
];

export const COMPARE_SOURCES =
  "Consumer statistics: BrightLocal, Consumer Search Behavior survey 2026 and Small Business Marketing Report 2026. Full-website build prices: WPZOOM, “How Much Does a Business Website Cost in 2026” (small business site of 5–10 pages: freelancer $1,500–$5,000, agency $5,000–$15,000). Maintenance: WebsiteSetup, “Website Maintenance Costs 2026” (small business site $30–$250 a month). Revalor prices are current rates and may change.";

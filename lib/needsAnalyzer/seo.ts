import { elements, parseHtml, visibleBetween } from "./html";
import type { PageInput } from "./siteDetect";
import type { Overrides } from "./types";

// SEO side of the website check: five areas scored 0-100, one finding per check,
// and the catalog modules the failures point to. Pure (no network) so it runs
// against saved HTML in seo.test.ts. A check that couldn't run is "unknown",
// never a failure. Wording here can be shown to clients: no promises about
// rankings, traffic or revenue, and nothing about our hours or costs.

export type SeoAreaKey = "technical" | "content" | "local" | "trust" | "tracking";
export type SeoStatus = "pass" | "fail" | "unknown" | "na";
export type SeoSeverity = "high" | "medium" | "low";

export interface SeoFinding {
  id: string;
  area: SeoAreaKey;
  severity: SeoSeverity;
  status: SeoStatus;
  title: string;
  evidence: string;
  url: string;
  impact: string;
  fix: string;
  moduleId?: string;
}

export interface SeoModule {
  moduleId: string;
  reason: string;
  /** Offered, but left out of the total and not ticked on a new assessment. */
  optional?: boolean;
}

export interface SeoReport {
  areas: { key: SeoAreaKey; name: string; score: number | null; applicable: boolean }[];
  overall: number | null;
  findings: SeoFinding[];
  modules: SeoModule[];
  pagesRead: number;
  pagesAttempted: number;
}

/** What the crawler learned beyond the page HTML (see crawl.ts). */
export interface CrawlInfo {
  robots: { state: "found" | "missing" | "error"; blocksSite: boolean; url: string };
  sitemap: { state: "found" | "missing" | "error"; url: string; urls: string[] };
  /** Pages we tried to read, home page included. */
  attempted: number;
  /** Extra same-site links that were requested to see whether they work. */
  linkChecks: { url: string; status: number | null; from: string }[];
}

export const SEO_AREAS: [SeoAreaKey, string][] = [
  ["technical", "Technical"],
  ["content", "Content"],
  ["local", "Local"],
  ["trust", "Trust"],
  ["tracking", "Tracking"],
];

/** How a page is named in evidence, which clients can see. */
const pageName = (u: string) => (pathOf(u) === "/" ? "Home page" : pathOf(u));

const WEIGHT: Record<SeoSeverity, number> = { high: 3, medium: 2, low: 1 };

// ---------- html helpers ----------

const decode = (s: string) =>
  s
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&#39;|&apos;|&#x27;|&rsquo;|&#8217;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/&[#a-z0-9]+;/gi, " ");

const clean = (s: string) => decode(s).replace(/\s+/g, " ").trim();
const textOf = (html: string) => clean(visibleBetween(parseHtml(html)));
const words = (s: string) => (s ? s.split(/\s+/).length : 0);

// Caps on how much a site can make us loop over.
const MAX_HEADINGS = 300;
const MAX_KNOWN_URLS = 1000;
const MAX_NAME = 80;
const MAX_LINKS_PER_PAGE = 2000;

function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  const body = tag.slice(0, 10_000).replace(/^<[a-z0-9-]+/i, "").replace(/\/?>$/, "");
  for (const m of body.matchAll(/([^\s=/"'<>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) out[m[1].toLowerCase()] = decode(m[2] ?? m[3] ?? m[4] ?? "");
  return out;
}
const tags = (html: string, name: string) => parseHtml(html).tags.filter((t) => t.name === name && !t.closing).map((t) => attrs(t.raw));

const titleOf = (html: string) => {
  const p = parseHtml(html);
  const t = elements(p, ["title"])[0];
  return t ? clean(visibleBetween(p, t.open.end, t.close)) : "";
};
const metaOf = (html: string, name: string) => tags(html, "meta").find((a) => a.name?.toLowerCase() === name)?.content?.trim() ?? "";

function headings(html: string): { level: number; text: string; start: number; end: number }[] {
  const p = parseHtml(html);
  return elements(p, ["h1", "h2", "h3", "h4", "h5", "h6"])
    .slice(0, MAX_HEADINGS)
    .map((e) => ({ level: Number(e.name[1]), text: clean(visibleBetween(p, e.open.end, e.close)), start: e.open.start, end: e.end }));
}

const siteHost = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
};
const pathOf = (u: string) => {
  try {
    return new URL(u).pathname.replace(/\/$/, "") || "/";
  } catch {
    return "/";
  }
};

/** Same-site links found on a page, absolute, without #fragments. */
export function internalLinks(html: string, base: string): string[] {
  const out = new Set<string>();
  for (const a of tags(html, "a")) {
    if (!a.href || /^(#|mailto:|tel:|sms:|javascript:|data:)/i.test(a.href)) continue;
    let u: URL;
    try {
      u = new URL(a.href, base);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(u.protocol) || siteHost(u.href) !== siteHost(base)) continue;
    // Cloudflare rewrites email addresses into links that 404 without its script.
    if (u.pathname.startsWith("/cdn-cgi/")) continue;
    u.hash = "";
    out.add(u.href);
  }
  return [...out].slice(0, MAX_LINKS_PER_PAGE);
}

interface Schema {
  types: string[];
  nodes: Record<string, unknown>[];
  invalid: number;
  blocks: number;
}

function structuredData(html: string): Schema {
  const out: Schema = { types: [], nodes: [], invalid: 0, blocks: 0 };
  const walk = (v: unknown, depth: number) => {
    if (depth > 8 || !v || typeof v !== "object") return;
    if (Array.isArray(v)) return v.forEach((x) => walk(x, depth + 1));
    const o = v as Record<string, unknown>;
    if (o["@type"]) {
      out.nodes.push(o);
      for (const t of [o["@type"]].flat()) if (typeof t === "string") out.types.push(t.replace(/^https?:\/\/schema\.org\//, ""));
    }
    Object.values(o).forEach((x) => walk(x, depth + 1));
  };
  const p = parseHtml(html);
  for (const b of p.blocks) {
    if (b.name !== "script" || attrs(b.open.raw).type?.toLowerCase() !== "application/ld+json") continue;
    out.blocks++;
    try {
      walk(JSON.parse(b.body.trim()), 0);
    } catch {
      out.invalid++;
    }
  }
  for (const t of p.tags) {
    const type = !t.closing && t.raw.includes("itemtype") ? /^https?:\/\/schema\.org\/([A-Za-z]+)/i.exec(attrs(t.raw).itemtype ?? "")?.[1] : undefined;
    if (!type) continue;
    out.blocks++;
    out.types.push(type);
  }
  return out;
}

// LocalBusiness and the subtypes a small business is likely to use.
const LOCAL_TYPES = new Set(
  `LocalBusiness ProfessionalService AccountingService FinancialService InsuranceAgency LegalService Attorney Notary RealEstateAgent
  Dentist MedicalBusiness MedicalClinic Physician Optician Pharmacy VeterinaryCare HealthAndBeautyBusiness BeautySalon HairSalon NailSalon DaySpa
  TattooParlor ExerciseGym SportsActivityLocation HomeAndConstructionBusiness Electrician Plumber HVACBusiness RoofingContractor GeneralContractor
  HousePainter Locksmith MovingCompany AutomotiveBusiness AutoRepair AutoBodyShop AutoDealer AutoWash GasStation FoodEstablishment Restaurant
  CafeOrCoffeeShop Bakery BarOrPub Brewery Winery Store ClothingStore Florist FurnitureStore HardwareStore JewelryStore PetStore LodgingBusiness Hotel
  BedAndBreakfast ChildCare DryCleaningOrLaundry EmergencyService EmploymentAgency EntertainmentBusiness SelfStorage TravelAgency`
    .split(/\s+/),
);

// ---------- signals ----------

const ANALYTICS: [string, RegExp][] = [
  ["Google Analytics 4", /googletagmanager\.com\/gtag\/js\?id=G-|gtag\(\s*['"]config['"]\s*,\s*['"]G-/i],
  ["Google Analytics", /google-analytics\.com\/(analytics|ga)\.js|gtag\(\s*['"]config['"]\s*,\s*['"]UA-/i],
  ["Google Tag Manager", /googletagmanager\.com\/gtm\.js|['"]GTM-[A-Z0-9]{4,}['"]|ns\.html\?id=GTM-/],
  ["Plausible", /plausible\.io\/js/i],
  ["Fathom", /cdn\.usefathom\.com/i],
  ["Matomo", /matomo\.(js|php)|_paq\.push/i],
  ["Cloudflare Web Analytics", /static\.cloudflareinsights\.com\/beacon/i],
  ["Simple Analytics", /scripts\.simpleanalyticscdn\.com/i],
  ["Umami", /data-website-id=[^>]{0,200}umami|umami\.(is|js)/i],
  ["PostHog", /posthog\.(com|init)/i],
  ["Vercel Analytics", /\/_vercel\/insights/i],
  ["Microsoft Clarity", /clarity\.ms/i],
];

const REVIEWS = /elfsight[^"']{0,100}review|elfsight-app|trustindex\.io|birdeye\.com|podium\.com|trustpilot\.com|reviews\.io|yotpo\.com|judge\.me|grw-|google-reviews|yelp\.com\/(biz|embed)/i;
const REVIEW_WORDS = /testimonials?|what (our )?(clients|customers|patients) (say|are saying)|client stories|\b(5|five)[- ]star\b|★★★|\breviews from\b/i;
const CREDENTIALS = /\b(licensed|certified|accredited|insured|bonded|CPA|enrolled agent|board[- ]certified|award[- ]winning|BBB|chamber of commerce|veteran[- ]owned|ProAdvisor|years of experience|member of)\b/i;
const SOCIAL = /(facebook\.com\/(?!sharer|tr\?|plugins)|instagram\.com\/|linkedin\.com\/(company|in)\/|youtube\.com\/(@|channel|c\/)|tiktok\.com\/@|(?:twitter|x)\.com\/(?!intent|share)[a-z0-9_]+)/i;
const GBP = /g\.page\/|maps\.app\.goo\.gl\/|goo\.gl\/maps\/|share\.google\/|business\.google\.com\/|google\.[a-z.]{2,12}\/maps\/place\/|google\.[a-z.]{2,12}\/maps[^"'\s]{0,300}[?&]cid=|search\.google\.com\/local\/(write)?review/i;
const STREET = /\b\d{1,6}\s+(?:[A-Z0-9][A-Za-z0-9.'-]*\s+){1,4}(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Dr|Lane|Ln|Court|Ct|Way|Highway|Hwy|Parkway|Pkwy|Place|Pl|Circle|Terrace)\b\.?|\b[A-Z][a-z]+,\s*[A-Z]{2}\s+\d{5}\b/;
const SERVICE_AREA = /\b(service areas?|areas? (we )?serv(e|ed)|proudly serving|serving (the )?(greater )?[A-Z][a-z]+|we serve (the )?(greater )?[A-Z][a-z]+|(in|near) your area)\b/;
const PHONE = /(\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/;

const SERVICES_HEADING = /\b(services|what we (do|offer)|how we (can )?help|industries|who we (serve|help|work with)|practice areas|solutions|specialt(y|ies))\b/i;
const NOT_A_SERVICE = /\b(contact|about|why|testimonial|review|faq|question|hours|location|blog|news|get (in touch|started)|book|schedule|call|follow|our (team|story|process))\b/i;
const SERVICE_PATH = /^\/(services?|industries|industry|solutions|practice-areas?|what-we-do|who-we-(serve|help)|locations?|service-areas?)\/[^/]+/i;

/**
 * Service or industry names listed on a page: the smaller headings under a
 * "Services" / "Industries" style heading. A best guess, shown as evidence.
 */
export function listedServices(html: string): string[] {
  const hs = headings(html);
  const out: string[] = [];
  for (let i = 0; i < hs.length; i++) {
    if (hs[i].level > 3 || !SERVICES_HEADING.test(hs[i].text)) continue;
    for (let j = i + 1; j < hs.length && hs[j].level > hs[i].level; j++) {
      const t = hs[j].text;
      if (t && t.length <= MAX_NAME && words(t) <= 8 && !NOT_A_SERVICE.test(t) && !out.includes(t)) out.push(t);
    }
  }
  return out.slice(0, 12);
}

const LOCATIONS_HEADING = /\b(locations|service areas?|areas we (serve|cover)|where we (work|serve)|(cities|towns|communities) we serve)\b/i;
const LOCATION_PATH = /^\/(locations?|service-areas?|areas?(-we-serve)?|cities)\/[^/]+/i;

/** Places named under a "Locations" / "Areas we serve" style heading, as smaller headings or list items. */
export function listedLocations(html: string): string[] {
  const p = parseHtml(html);
  const hs = headings(html);
  const items = elements(p, ["h2", "h3", "h4", "h5", "h6", "li"]);
  // Where page regions end, so a footer's menu isn't read as a list of places.
  const breaks = p.tags.filter((t) => (t.closing ? ["section", "footer", "main"].includes(t.name) : t.name === "footer")).map((t) => t.start);
  const out: string[] = [];
  hs.forEach((h, i) => {
    if (out.length >= 12 || !LOCATIONS_HEADING.test(h.text)) return;
    const next = hs.slice(i + 1).find((x) => x.level <= h.level);
    const to = Math.min(next?.start ?? p.html.length, breaks.find((b) => b >= h.end) ?? p.html.length);
    for (const e of items) {
      if (out.length >= 12 || e.open.start >= to) break;
      if (e.open.start < h.end || e.close - e.open.end > 500) continue;
      const t = clean(visibleBetween(p, e.open.end, e.close));
      if (t && t.length <= MAX_NAME && words(t) <= 5 && !out.includes(t)) out.push(t);
    }
  });
  return out;
}

const GENERIC = new Set("home welcome llc inc ltd co company corp the and our your for with page official site website group us".split(" "));
const tokens = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !GENERIC.has(w));
const stem = (w: string) => w.replace(/(ing|ies|es|s)$/, "");

// ---------- the check ----------

export function analyzeSeo(pages: PageInput[], crawl?: CrawlInfo): SeoReport {
  const home = pages[0];
  const homeOk = !!home && home.status < 400 && !!home.html;
  const read = pages.filter((p) => p.status < 400 && p.html);
  const homeUrl = home?.finalUrl ?? "";
  const homeHtml = homeOk ? home.html : "";
  // Pages built in the browser arrive as an empty shell, so their content can't be judged.
  const shell = homeOk && words(textOf(homeHtml)) < 30 && /id=["'](root|app|__next|__nuxt)["']|<app-root\b/i.test(homeHtml);
  const all = read.map((p) => p.html).join("\n");
  const allText = read.map((p) => textOf(p.html)).join("\n");
  const schemas = read.map((p) => ({ url: p.finalUrl, ...structuredData(p.html) }));
  const types = schemas.flatMap((s) => s.types);
  const links = [...new Set(read.flatMap((p) => internalLinks(p.html, p.finalUrl)))];
  const knownUrls = [...new Set([...read.map((p) => p.finalUrl), ...(crawl?.sitemap.urls ?? []), ...links])].slice(0, MAX_KNOWN_URLS);

  const findings: SeoFinding[] = [];
  type Spec = Omit<SeoFinding, "status" | "evidence" | "url"> & { status: SeoStatus; evidence: string; url?: string };
  const add = (f: Spec) => {
    const out: SeoFinding = { ...f, url: f.url ?? homeUrl };
    // A module is only named where there's something to fix.
    if (out.status !== "fail") delete out.moduleId;
    findings.push(out);
  };
  const couldNot = homeOk ? "The page is built in the browser, so its content couldn't be read." : "The home page couldn't be read.";

  // ----- technical -----
  const noindex = (p: PageInput) =>
    /\b(noindex|none)\b/i.test(`${metaOf(p.html, "robots")} ${metaOf(p.html, "googlebot")} ${p.headers?.["x-robots-tag"] ?? ""}`);
  const homeNoindex = homeOk && noindex(home);
  const hidden = read.filter(noindex);
  add({
    id: "tech-indexable",
    area: "technical",
    severity: homeOk && !homeNoindex && hidden.length ? "low" : "high",
    status: !homeOk ? "unknown" : hidden.length ? "fail" : "pass",
    title: "Pages can be listed by search engines",
    evidence: !homeOk ? couldNot : homeNoindex ? "The home page is marked noindex." : hidden.length ? `Marked noindex: ${hidden.map((p) => pageName(p.finalUrl)).join(", ")}` : "No noindex instruction on the pages read.",
    url: hidden[0]?.finalUrl,
    impact: "A page marked noindex is kept out of search results altogether.",
    fix: "Remove the noindex setting from pages that customers should find.",
  });

  const robots = crawl?.robots;
  add({
    id: "tech-robots",
    area: "technical",
    severity: "high",
    status: !robots || robots.state === "error" ? "unknown" : robots.blocksSite ? "fail" : "pass",
    title: "robots.txt lets search engines in",
    evidence: !robots || robots.state === "error" ? "robots.txt couldn't be read." : robots.blocksSite ? "robots.txt blocks the home page." : robots.state === "missing" ? "No robots.txt, so nothing is blocked." : "robots.txt found; the home page is allowed.",
    url: robots?.url,
    impact: "A blocking rule stops search engines from reading the site.",
    fix: "Change robots.txt so the public pages are allowed.",
  });

  const sitemap = crawl?.sitemap;
  add({
    id: "tech-sitemap",
    area: "technical",
    severity: "medium",
    status: !sitemap || sitemap.state === "error" ? "unknown" : sitemap.state === "found" ? "pass" : "fail",
    title: "Has a sitemap",
    evidence: !sitemap || sitemap.state === "error" ? "The sitemap couldn't be checked." : sitemap.state === "found" ? `${sitemap.urls.length} address${sitemap.urls.length === 1 ? "" : "es"} listed.` : "No sitemap found.",
    url: sitemap?.url,
    impact: "A sitemap tells search engines which pages exist, so none are overlooked.",
    fix: "Publish an XML sitemap and list it in robots.txt.",
  });

  const canonical = tags(homeHtml, "link").find((a) => a.rel?.toLowerCase() === "canonical")?.href ?? "";
  let canonicalHost = "";
  try {
    canonicalHost = canonical ? siteHost(new URL(canonical, homeUrl).href) : "";
  } catch {}
  const offSite = !!canonical && canonicalHost !== siteHost(homeUrl);
  add({
    id: "tech-canonical",
    area: "technical",
    severity: offSite ? "high" : "medium",
    status: !homeOk ? "unknown" : canonical && !offSite ? "pass" : "fail",
    title: "Names its preferred address (canonical)",
    evidence: !homeOk ? couldNot : !canonical ? "No canonical tag on the home page." : offSite ? `The canonical tag points to another site: ${canonical}` : canonical,
    impact: "Without it, search engines may treat copies of a page as separate pages, or credit the wrong address.",
    fix: "Add a canonical tag pointing to the page's own address.",
  });

  const h1Count = (p: PageInput) => headings(p.html).filter((h) => h.level === 1).length;
  const badH1 = read.filter((p) => h1Count(p) !== 1);
  add({
    id: "tech-h1",
    area: "technical",
    severity: !homeOk || h1Count(home) === 0 ? "medium" : "low",
    status: !homeOk || shell ? "unknown" : badH1.length ? "fail" : "pass",
    title: "One main heading per page",
    evidence: !homeOk || shell ? couldNot : badH1.length ? badH1.map((p) => `${pageName(p.finalUrl)} has ${h1Count(p)}`).join("; ") : "Each page read has one.",
    url: badH1[0]?.finalUrl,
    impact: "The main heading tells visitors and search engines what the page is about.",
    fix: "Give every page exactly one main (H1) heading.",
  });

  // Missing is a real problem (medium); only the length being off is minor (low).
  const lengthCheck = (id: string, label: string, get: (html: string) => string, min: number, max: number, impact: string) => {
    const missing = read.filter((p) => !get(p.html));
    const odd = read.filter((p) => get(p.html) && (get(p.html).length < min || get(p.html).length > max));
    const bad = missing.length ? missing : odd;
    add({
      id,
      area: "technical",
      severity: homeOk && !missing.length && odd.length ? "low" : "medium",
      status: !homeOk ? "unknown" : bad.length ? "fail" : "pass",
      title: `${label} present and a sensible length`,
      evidence: !homeOk
        ? couldNot
        : bad.length
          ? bad.map((p) => `${pageName(p.finalUrl)}: ${get(p.html) ? `${get(p.html).length} characters` : "missing"}`).join("; ")
          : `Home page: "${get(homeHtml)}"`,
      url: bad[0]?.finalUrl,
      impact,
      fix: `Write a ${label.toLowerCase()} of roughly ${min}–${max} characters for each page.`,
    });
  };
  lengthCheck("tech-title", "Page title", titleOf, 10, 65, "The page title is normally the headline shown in search results.");
  lengthCheck("tech-description", "Description", (h) => metaOf(h, "description"), 50, 165, "The description is the summary shown under the headline in search results.");

  const invalid = schemas.filter((s) => s.invalid);
  const anySchema = schemas.some((s) => s.blocks);
  add({
    id: "tech-schema",
    area: "technical",
    severity: homeOk && !invalid.length && !anySchema ? "low" : "medium",
    status: !homeOk ? "unknown" : invalid.length || !anySchema ? "fail" : "pass",
    title: "Valid structured data",
    evidence: !homeOk ? couldNot : invalid.length ? "A structured data block isn't valid JSON." : anySchema ? `Found: ${[...new Set(types)].slice(0, 8).join(", ") || "structured data"}` : "No structured data found.",
    url: invalid[0]?.url,
    impact: "Structured data describes the business to search engines in a form they can read reliably.",
    fix: "Add (or repair) schema.org structured data.",
  });

  const images = read.flatMap((p) => tags(p.html, "img").map((a) => ({ alt: a.alt, url: p.finalUrl })));
  const noAlt = images.filter((i) => i.alt === undefined);
  const altShare = images.length ? noAlt.length / images.length : 0;
  add({
    id: "tech-alt",
    area: "technical",
    severity: altShare > 0.5 ? "medium" : "low",
    status: !homeOk || shell ? "unknown" : !images.length ? "na" : altShare > 0.1 ? "fail" : "pass",
    title: "Images have text descriptions",
    evidence: !homeOk || shell ? couldNot : !images.length ? "No images on the pages read." : `${noAlt.length} of ${images.length} images have no alt text.`,
    url: noAlt[0]?.url,
    impact: "Alt text lets screen readers and search engines understand pictures.",
    fix: "Add a short description to each meaningful image.",
  });

  const statusOf = new Map(pages.map((p) => [p.finalUrl, p.status]));
  const checked = [
    ...(crawl?.linkChecks ?? []),
    ...pages.slice(1).map((p) => ({ url: p.finalUrl, status: statusOf.get(p.finalUrl) ?? null, from: homeUrl })),
  ].filter((c) => c.status !== null);
  const broken = checked.filter((c) => c.status === 404 || c.status === 410);
  add({
    id: "tech-links",
    area: "technical",
    severity: "medium",
    status: !homeOk ? "unknown" : broken.length ? "fail" : checked.length ? "pass" : links.some((l) => pathOf(l) !== pathOf(homeUrl)) ? "unknown" : "na",
    title: "No broken internal links",
    evidence: !homeOk ? couldNot : broken.length ? `Not found: ${broken.map((b) => pathOf(b.url)).join(", ")}` : checked.length ? `${checked.length} internal link${checked.length === 1 ? "" : "s"} checked.` : "No internal links could be checked.",
    url: broken[0]?.from,
    impact: "Broken links strand visitors and waste search engines' visits.",
    fix: "Repair or remove the links that lead to missing pages.",
  });

  // ----- content -----
  // Named in headings, or declared as services in structured data (some sites
  // only list them there, with a couple of industries in the headings).
  const headed = read.filter((p, i) => i === 0 || /service|industr|solution|what-we/i.test(pathOf(p.finalUrl))).flatMap((p) => listedServices(p.html));
  const declared = schemas.flatMap((s) => s.nodes.filter((n) => [n["@type"]].flat().includes("Service")).map((n) => (typeof n.name === "string" ? decode(n.name).trim() : "")));
  const services = [...new Map([...headed, ...declared].filter((s) => s && s.length <= MAX_NAME).map((s) => [s.toLowerCase(), s])).values()].slice(0, 12);
  const serviceWords = services.map((s) => tokens(s).map(stem)).filter((w) => w.length);
  const ownPages = [
    ...new Set(
      knownUrls.map(pathOf).filter((path) => {
        if (SERVICE_PATH.test(path)) return true;
        const slug = new Set(tokens(path).map(stem));
        return path !== "/" && serviceWords.some((w) => w.every((x) => slug.has(x)));
      }),
    ),
  ];
  add({
    id: "content-service-pages",
    area: "content",
    severity: "medium",
    status: !homeOk || shell ? "unknown" : ownPages.length >= 2 ? "pass" : services.length >= 3 ? "fail" : "unknown",
    title: "Main services have their own pages",
    evidence: !homeOk || shell
      ? couldNot
      : ownPages.length >= 2
        ? `Separate pages found: ${ownPages.slice(0, 6).join(", ")}`
        : services.length >= 3
          ? `${services.length} services or industries share a page: ${services.join(", ")}`
          : "Couldn't tell which services or industries the business offers. Confirm with the owner.",
    impact: "A page about one service can answer that customer's questions; a shared list can't say much about any of them.",
    fix: "Give each main service or industry its own page.",
    moduleId: "seo-service-pages",
  });

  const places = [...new Set(read.filter((p, i) => i === 0 || /location|area|cities/i.test(pathOf(p.finalUrl))).flatMap((p) => listedLocations(p.html)))];
  const placeWords = places.slice(0, 24).map(tokens).filter((w) => w.length);
  const placePages = [
    ...new Set(
      knownUrls.map(pathOf).filter((path) => {
        if (LOCATION_PATH.test(path)) return true;
        const slug = new Set(tokens(path));
        return path !== "/" && placeWords.some((w) => w.every((x) => slug.has(x)));
      }),
    ),
  ];
  // Most businesses work from one place, so no list of places is "not applicable".
  add({
    id: "content-location-pages",
    area: "content",
    severity: "medium",
    status: !homeOk || shell ? "unknown" : placePages.length >= 2 ? "pass" : places.length >= 3 ? "fail" : "na",
    title: "Main locations have their own pages",
    evidence: !homeOk || shell
      ? couldNot
      : placePages.length >= 2
        ? `Separate pages found: ${placePages.slice(0, 6).join(", ")}`
        : places.length >= 3
          ? `${places.length} locations share a page: ${places.join(", ")}`
          : "No list of several locations on the pages read.",
    impact: "A page about one area can speak to customers there; a list of names says little about any of them.",
    fix: "Give each main location its own page with details specific to it.",
  });

  const bodyPages = read.filter((p) => !/contact|privacy|terms|thank|login|cart/i.test(pathOf(p.finalUrl)));
  const thin = bodyPages.filter((p) => words(textOf(p.html)) < 150);
  add({
    id: "content-thin",
    area: "content",
    severity: thin.length >= 2 || thin.includes(home) ? "medium" : "low",
    status: !homeOk || shell ? "unknown" : thin.length ? "fail" : "pass",
    title: "Pages have enough to say",
    evidence: !homeOk || shell ? couldNot : thin.length ? thin.map((p) => `${pageName(p.finalUrl)}: ${words(textOf(p.html))} words`).join("; ") : "No thin pages among those read.",
    url: thin[0]?.finalUrl,
    impact: "Very short pages give visitors and search engines little to go on.",
    fix: "Expand thin pages with useful detail, or merge them.",
  });

  const groups = new Map<string, PageInput[]>();
  for (const p of read) {
    const key = titleOf(p.html).toLowerCase();
    if (key) groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  const dupes = [...groups.values()].filter((g) => g.length > 1);
  add({
    id: "content-duplicate",
    area: "content",
    severity: "medium",
    status: !homeOk ? "unknown" : read.length < 2 ? "na" : dupes.length ? "fail" : "pass",
    title: "Pages aren't duplicates of each other",
    evidence: !homeOk ? couldNot : read.length < 2 ? "Only one page to compare." : dupes.length ? dupes.map((g) => `Same title on ${g.map((p) => pageName(p.finalUrl)).join(", ")}`).join("; ") : "Every page read has its own title.",
    url: dupes[0]?.[1].finalUrl,
    impact: "Pages that look the same compete with each other in search.",
    fix: "Give each page its own title and content.",
  });

  const title = titleOf(homeHtml);
  const hostName = siteHost(homeUrl).split(".")[0];
  // Words that are only the business's name don't say what it does.
  const titleWords = tokens(title).filter((w) => !hostName.includes(w));
  const offer = new Set(tokens([...services, ...headings(homeHtml).map((h) => h.text), metaOf(homeHtml, "description")].join(" ")).map(stem));
  const titleSays = titleWords.some((w) => offer.has(stem(w)));
  add({
    id: "content-title-service",
    area: "content",
    severity: "medium",
    status: !homeOk || !title ? "unknown" : !titleWords.length ? "fail" : titleSays ? "pass" : "unknown",
    title: "Home page title says what the business does",
    evidence: !homeOk ? couldNot : !title ? "There's no title to judge." : !titleWords.length || titleSays ? `Title: "${title}"` : `Title: "${title}". Confirm it names the main service.`,
    impact: "People searching for a service look for that service in the headline, not only a business name.",
    fix: "Put the main service (and area, if local) in the home page title.",
  });

  // ----- local -----
  const hasLocalSchema = types.some((t) => LOCAL_TYPES.has(t));
  const hasAddress = types.includes("PostalAddress") || STREET.test(allText);
  const hasArea = SERVICE_AREA.test(allText) || schemas.some((s) => s.nodes.some((n) => n.areaServed));
  const hasMap = /google\.[a-z.]{2,12}\/maps|maps\.app\.goo\.gl|g\.page\//i.test(all);
  const isLocal = hasLocalSchema || hasAddress || hasArea || hasMap;
  const localStatus = (pass: boolean): SeoStatus => (!homeOk ? "unknown" : !isLocal ? "na" : pass ? "pass" : "fail");
  const localEvidence = (yes: boolean, found: string, missing: string) =>
    !homeOk ? couldNot : !isLocal ? "No address, service area, local schema or map link, so this doesn't look like a local business." : yes ? found : missing;
  const phone = PHONE.exec(allText)?.[0]?.trim() || /href=["']tel:([^"']+)/i.exec(all)?.[1] || "";
  const gbp = GBP.exec(all)?.[0] ?? "";
  add({
    id: "local-phone",
    area: "local",
    severity: "medium",
    status: localStatus(!!phone),
    title: "Phone number shown",
    evidence: localEvidence(!!phone, phone, "No phone number found."),
    impact: "Local customers often want to call straight away.",
    fix: "Show the phone number on every page, as a tap-to-call link.",
  });
  add({
    id: "local-address",
    area: "local",
    severity: "medium",
    status: localStatus(hasAddress || hasArea),
    title: "Address or service area shown",
    evidence: localEvidence(hasAddress || hasArea, hasAddress ? "Street address found." : "Service area mentioned.", "Neither an address nor a service area found."),
    impact: "Customers and search engines need to know where the business works.",
    fix: "State the address, or the towns and areas served.",
  });
  add({
    id: "local-schema",
    area: "local",
    severity: "medium",
    status: localStatus(hasLocalSchema),
    title: "LocalBusiness structured data",
    evidence: localEvidence(hasLocalSchema, `Found: ${types.filter((t) => LOCAL_TYPES.has(t)).join(", ")}`, "No LocalBusiness (or subtype) structured data."),
    impact: "It states the business's name, type, address and phone in a form search engines can read.",
    fix: "Add LocalBusiness structured data using the closest business type.",
  });
  add({
    id: "local-gbp",
    area: "local",
    severity: "medium",
    status: localStatus(!!gbp),
    title: "Links to its Google Business Profile",
    evidence: localEvidence(!!gbp, gbp, "No Google profile link found."),
    impact: "The Google profile is what appears in map results and holds reviews and opening hours.",
    fix: "Link the Google Business Profile from the site; confirm eligibility and whether a profile already exists.",
    moduleId: "seo-local",
  });

  // ----- trust -----
  const trust = (id: string, severity: SeoSeverity, ok: boolean, title: string, found: string, missing: string, impact: string, fix: string, moduleId?: string) =>
    add({ id, area: "trust", severity, status: !homeOk || shell ? "unknown" : ok ? "pass" : "fail", title, evidence: !homeOk || shell ? couldNot : ok ? found : missing, impact, fix, moduleId });
  const hasReviews = REVIEWS.test(all) || REVIEW_WORDS.test(allText) || types.some((t) => t === "Review" || t === "AggregateRating");
  trust("trust-reviews", "medium", hasReviews, "Shows reviews or testimonials", "Reviews or testimonials found.", "No reviews or testimonials on the pages read.", "People check what other customers said before getting in touch.", "Ask happy customers for reviews and show them on the site.", "auto-reviews");
  const credential = CREDENTIALS.exec(allText)?.[0];
  trust("trust-credentials", "low", !!credential, "Shows credentials", `Mentions "${credential}".`, "No licences, certifications or memberships mentioned.", "Credentials help a visitor decide the business is qualified.", "State licences, certifications, memberships and years in business.");
  const hasAbout = knownUrls.some((u) => /\/(about|our-story|team|who-we-are)/i.test(pathOf(u))) || read.some((p) => headings(p.html).some((h) => /\b(about|our story|meet|who we are)\b/i.test(h.text)));
  trust("trust-about", "low", hasAbout, "Says who is behind the business", "An About page or section was found.", "No About page or section found.", "Visitors want to know who they would be dealing with.", "Add an About section with the people and the story.");
  const hasSocial = read.flatMap((p) => tags(p.html, "a")).some((a) => SOCIAL.test(a.href ?? ""));
  trust("trust-social", "low", hasSocial, "Links to social profiles", "Social links found.", "No social profile links.", "Active profiles show the business is real and current.", "Link the profiles the business actually keeps up.");

  // ----- tracking -----
  const analytics = ANALYTICS.filter(([, re]) => re.test(all)).map(([n]) => n);
  add({
    id: "tracking-analytics",
    area: "tracking",
    severity: "medium",
    status: !homeOk ? "unknown" : analytics.length ? "pass" : "fail",
    title: "Visitor analytics installed",
    evidence: !homeOk ? couldNot : analytics.length ? analytics.join(", ") : "No analytics tool found on the pages read.",
    impact: "Without analytics there's no record of how many people visit or how they arrived.",
    fix: "Install analytics and record calls, forms and bookings.",
    moduleId: "seo-tracking",
  });
  add({
    id: "tracking-search-console",
    area: "tracking",
    severity: "low",
    status: "unknown",
    title: "Google Search Console",
    evidence: "This can't be detected reliably from outside. Confirm with the owner.",
    impact: "Search Console shows which searches the site appears for and reports indexing problems.",
    fix: "Ask the owner whether they have access; set it up if not.",
  });

  // ----- scores and modules -----
  const areas = SEO_AREAS.map(([key, name]) => {
    const mine = findings.filter((f) => f.area === key);
    const sum = (s: SeoStatus) => mine.filter((f) => f.status === s).reduce((n, f) => n + WEIGHT[f.severity], 0);
    const total = sum("pass") + sum("fail");
    return { key, name, score: total ? Math.round((100 * sum("pass")) / total) : null, applicable: mine.some((f) => f.status !== "na") };
  });
  const scored = areas.filter((a) => a.score !== null);
  const overall = scored.length ? Math.round(scored.reduce((n, a) => n + (a.score ?? 0), 0) / scored.length) : null;

  const failed = (id: string) => findings.some((f) => f.id === id && f.status === "fail");
  const modules: SeoModule[] = [];
  const technical = findings.filter((f) => f.area === "technical" && f.status === "fail" && f.severity !== "low");
  if (technical.length >= 2) modules.push({ moduleId: "seo-foundations", reason: `${technical.length} technical problems found (see the Technical findings).` });
  if (failed("tracking-analytics")) modules.push({ moduleId: "seo-tracking", reason: "No analytics found." });
  if (failed("content-service-pages")) modules.push({ moduleId: "seo-service-pages", reason: "Several services or industries share one page." });
  if (failed("local-gbp")) modules.push({ moduleId: "seo-local", reason: "No Google profile link; confirm eligibility and whether a profile already exists." });
  const seoWork = modules.length > 0;
  if (failed("trust-reviews")) modules.push({ moduleId: "auto-reviews", reason: "No reviews or testimonials shown." });
  if (seoWork) modules.push({ moduleId: "seo-care", reason: "Optional ongoing upkeep once the fixes are in.", optional: true });
  for (const f of technical) if (modules.some((m) => m.moduleId === "seo-foundations")) f.moduleId = "seo-foundations";

  return { areas, overall, findings, modules, pagesRead: read.length, pagesAttempted: crawl?.attempted ?? pages.length };
}

const RANK: Record<SeoSeverity, number> = { high: 0, medium: 1, low: 2 };

/** The three most serious failures, in area order within a severity. */
export function topFixes(seo: SeoReport, n = 3): SeoFinding[] {
  return seo.findings.filter((f) => f.status === "fail").sort((a, b) => RANK[a.severity] - RANK[b.severity]).slice(0, n);
}

/** Ticks the recommended (not optional) SEO modules on a plan, leaving anything the operator removed. */
export function withSeoModules(overrides: Overrides, seo: SeoReport | undefined): Overrides {
  const excluded = new Set(overrides.excluded ?? []);
  const ids = (seo?.modules ?? []).filter((m) => !m.optional && !excluded.has(m.moduleId)).map((m) => m.moduleId);
  return ids.length ? { ...overrides, added: [...new Set([...(overrides.added ?? []), ...ids])] } : overrides;
}

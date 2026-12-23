import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { crawlSite, parseRobots, robotsAllows, type Fetcher } from "./crawl";
import { DEFAULT_CATALOG, DEFAULT_ECOSYSTEM, withNewModules } from "./defaults";
import { computePlan } from "./rules";
import { linkedUrls, parseHtml } from "./html";
import { analyzeSeo, internalLinks, listedLocations, listedServices, withSeoModules, type CrawlInfo } from "./seo";
import { analyzeSite, type PageInput } from "./siteDetect";
import { fetchPage, type FetchedPage } from "./siteFetch";

// DNS is faked so the address checks run without the network.
vi.mock("node:dns/promises", () => ({
  lookup: async (host: string) => [{ address: host === "intranet.example" ? "10.0.0.5" : "93.184.216.34" }],
}));

const fixture = (name: string) => readFileSync(new URL(`./__fixtures__/${name}.html`, import.meta.url), "utf8");
const BASE = "https://stonebridge.example/";
const page = (html: string, over: Partial<PageInput> = {}): FetchedPage => ({
  url: BASE,
  finalUrl: BASE,
  status: 200,
  ms: 500,
  html,
  truncated: false,
  contentType: "text/html",
  redirects: [],
  headers: {},
  ...over,
});
const goodCrawl: CrawlInfo = {
  robots: { state: "found", blocksSite: false, url: `${BASE}robots.txt` },
  sitemap: { state: "found", url: `${BASE}sitemap.xml`, urls: [BASE] },
  attempted: 1,
  linkChecks: [],
};
const check = (name: string, crawl = goodCrawl) => analyzeSite(BASE, [page(fixture(name))], new Date("2026-12-23T12:00:00Z"), crawl);

describe("booking detection", () => {
  it("counts a Microsoft Bookings link and doesn't recommend the booking widget", () => {
    const r = check("microsoft-bookings");
    const booking = r.capabilities.find((c) => c.key === "booking")!;
    expect(booking).toMatchObject({ found: true, detail: "Microsoft Bookings" });
    expect(r.suggestions.map((s) => s.moduleId)).not.toContain("vw-booking");
    expect(r.prefill).toMatchObject({ takesAppointments: "Yes", bookingMethod: "Online booking tool" });
    const plan = computePlan({ answers: r.prefill, overrides: {} }, DEFAULT_CATALOG, DEFAULT_ECOSYSTEM);
    expect(plan.items.map((i) => i.id)).not.toContain("vw-booking");
  });

  it.each([
    ['<a href="https://outlook.office365.com/book/x@example.com/">Book</a>', "Microsoft Bookings"],
    ['<iframe src="https://outlook.office.com/book/x@example.com/"></iframe>', "Microsoft Bookings"],
    ['<div class="calendly-inline-widget" data-url="https://calendly.com/x/30min"></div>', "Calendly"],
    ['<script src="https://app.cal.com/embed/embed.js"></script>', "Cal.com"],
    ['<a href="https://calendar.google.com/calendar/u/0/appointments/schedules/abc">Book</a>', "Google Calendar booking"],
    ['<a href="https://x.as.me/">Book</a>', "Acuity Scheduling"],
    ['<a href="https://book.squareup.com/appointments/x">Book</a>', "Square Appointments"],
    ['<a href="https://x.setmore.com">Book</a>', "Setmore"],
    ['<a href="https://x.simplybook.me">Book</a>', "SimplyBook.me"],
    ['<a href="https://www.vagaro.com/x">Book</a>', "Vagaro"],
    ['<a href="https://booksy.com/x">Book</a>', "Booksy"],
    ['<script src="https://widgets.mindbodyonline.com/x.js"></script>', "Mindbody"],
  ])("names the provider for %s", (html, provider) => {
    const r = analyzeSite(BASE, [page(html)]);
    expect(r.capabilities.find((c) => c.key === "booking")?.detail).toContain(provider);
  });

  it("ignores a provider that is only mentioned in the wording", () => {
    const r = analyzeSite(BASE, [page("<p>We don't use bookings.cloud.microsoft or cal.com/ here.</p>")]);
    expect(r.capabilities.find((c) => c.key === "booking")?.found).toBe(false);
  });
});

describe("SEO findings", () => {
  it("one page with several services and no tracking or reviews", () => {
    const seo = check("one-page-firm").seo!;
    const ids = seo.modules.map((m) => m.moduleId);
    expect(ids).toEqual(expect.arrayContaining(["seo-service-pages", "seo-tracking", "auto-reviews"]));
    expect(ids).not.toContain("seo-foundations");
    expect(seo.modules.find((m) => m.moduleId === "seo-care")?.optional).toBe(true);
    const by = Object.fromEntries(seo.findings.map((f) => [f.id, f]));
    for (const id of ["tech-canonical", "tech-schema", "tech-sitemap", "local-schema", "content-title-service"]) expect(by[id].status, id).toBe("pass");
    expect(by["content-service-pages"].evidence).toContain("Payroll");
    expect(by["tracking-search-console"].status).toBe("unknown");
    for (const f of seo.findings) for (const k of ["id", "area", "severity", "status", "evidence", "url", "impact", "fix"] as const) expect(f[k], `${f.id}.${k}`).toBeTruthy();
    for (const a of seo.areas) expect(a.score === null || (a.score >= 0 && a.score <= 100)).toBe(true);
  });

  it("finds services listed only under headings", () => {
    const html = "<h2>Our services</h2><h3>Roofing</h3><h3>Siding</h3><h3>Gutters</h3>";
    const f = analyzeSeo([page(html)], goodCrawl).findings.find((x) => x.id === "content-service-pages");
    expect(f).toMatchObject({ status: "fail", moduleId: "seo-service-pages" });
  });

  it("flags several locations sharing one page, and passes separate pages", () => {
    const html = "<h2>Areas we serve</h2><ul><li>Elkton</li><li>Newark</li><li>Wilmington</li></ul>";
    const find = (h: string) => analyzeSeo([page(h)], goodCrawl).findings.find((x) => x.id === "content-location-pages");
    expect(find(html)).toMatchObject({ status: "fail" });
    expect(find(`${html}<a href="/locations/elkton">E</a><a href="/locations/newark">N</a>`)).toMatchObject({ status: "pass" });
    expect(find("<h1>One office</h1>")).toMatchObject({ status: "na" });
  });

  it("noindex is a high-severity failure", () => {
    const f = check("noindex").seo!.findings.find((x) => x.id === "tech-indexable");
    expect(f).toMatchObject({ status: "fail", severity: "high" });
  });

  it("title or description length alone doesn't call for the Foundations Fix", () => {
    const html = fixture("one-page-firm").replace(/<title>.*<\/title>/, "<title>Tax</title>").replace(/content="Bookkeeping,[^"]*"/, 'content="Tax help."');
    const seo = analyzeSeo([page(html)], goodCrawl);
    expect(seo.modules.map((m) => m.moduleId)).not.toContain("seo-foundations");
  });

  it("two real technical failures do", () => {
    const html = fixture("one-page-firm").replace(/<link rel="canonical"[^>]*>/, "");
    const seo = analyzeSeo([page(html)], { ...goodCrawl, sitemap: { ...goodCrawl.sitemap, state: "missing", urls: [] } });
    expect(seo.modules.map((m) => m.moduleId)).toContain("seo-foundations");
  });

  it("leaves Local out for a business with no sign of being local", () => {
    const seo = analyzeSeo([page("<title>Widget software</title><h1>Widget software</h1>")], goodCrawl);
    expect(seo.areas.find((a) => a.key === "local")).toMatchObject({ score: null, applicable: false });
    expect(seo.findings.filter((f) => f.area === "local").every((f) => f.status === "na")).toBe(true);
    expect(seo.modules.map((m) => m.moduleId)).not.toContain("seo-local");
  });
});

describe("failed fetches", () => {
  it("are unknown, not failures, and the check carries on", async () => {
    const home = page(`${fixture("one-page-firm")}<a href="/about">About</a>`);
    const down: Fetcher = async () => {
      throw new Error("unreachable");
    };
    const { pages, crawl } = await crawlSite(home, down);
    expect(pages).toEqual([]);
    const seo = analyzeSeo([home, ...pages], crawl);
    for (const id of ["tech-robots", "tech-sitemap", "tech-links"]) expect(seo.findings.find((f) => f.id === id)?.status, id).toBe("unknown");
    expect(seo.pagesRead).toBe(1);
  });

  it("reports how many pages were read when some fail", async () => {
    const home = page('<a href="/a">A</a><a href="/b">B</a>');
    const fetcher: Fetcher = async (url) => {
      if (url.pathname === "/a") return page("<p>A</p>", { url: url.href, finalUrl: url.href });
      if (url.pathname === "/b") throw new Error("timeout");
      return page("", { finalUrl: url.href, status: 404 });
    };
    const { pages, crawl } = await crawlSite(home, fetcher);
    const seo = analyzeSeo([home, ...pages], crawl);
    expect([seo.pagesRead, seo.pagesAttempted]).toEqual([2, 3]);
  });

  it("an error page gives unknowns, not failures", () => {
    const seo = analyzeSeo([page("", { status: 500 })]);
    expect(seo.findings.some((f) => f.status === "fail")).toBe(false);
    expect(seo.modules).toEqual([]);
    expect(seo.overall).toBeNull();
  });
});

describe("crawling", () => {
  it("reads sitemap pages first, at most 9, and skips what robots.txt disallows", async () => {
    const asked: string[] = [];
    const locs = ["/private/x", ...Array.from({ length: 14 }, (_, i) => `/s${i}`)].map((p) => `<url><loc>${BASE.slice(0, -1)}${p}</loc></url>`).join("");
    const fetcher: Fetcher = async (url) => {
      asked.push(url.pathname);
      const body = url.pathname === "/robots.txt" ? "User-agent: *\nDisallow: /private/" : url.pathname === "/sitemap.xml" ? `<urlset>${locs}</urlset>` : "<p>ok</p>";
      return page(body, { url: url.href, finalUrl: url.href });
    };
    const { pages, crawl } = await crawlSite(page('<a href="/from-link">L</a>'), fetcher);
    expect(pages).toHaveLength(9);
    expect(crawl.attempted).toBe(10);
    expect(asked).not.toContain("/private/x");
    expect(pages.every((p) => new URL(p.finalUrl).pathname.startsWith("/s"))).toBe(true);
  });

  it("reads nothing more when robots.txt blocks the site", async () => {
    const asked: string[] = [];
    const fetcher: Fetcher = async (url) => {
      asked.push(url.pathname);
      return page(url.pathname === "/robots.txt" ? "User-agent: *\nDisallow: /" : "", { finalUrl: url.href, status: url.pathname === "/robots.txt" ? 200 : 404 });
    };
    const home = page('<a href="/a">A</a>');
    const { pages, crawl } = await crawlSite(home, fetcher);
    expect(crawl.robots.blocksSite).toBe(true);
    expect(pages).toEqual([]);
    expect(asked).not.toContain("/a");
    expect(analyzeSeo([home], crawl).findings.find((f) => f.id === "tech-robots")).toMatchObject({ status: "fail", severity: "high" });
  });

  it("applies wildcard and longest-match rules", () => {
    const { rules } = parseRobots("User-agent: *\nDisallow: /a\nAllow: /a/open\nDisallow: /*.php$");
    const ok = (p: string) => robotsAllows(rules, new URL(p, BASE));
    expect([ok("/a/x"), ok("/a/open"), ok("/x.php"), ok("/x.phpx"), ok("/b")]).toEqual([false, true, false, true, true]);
  });
});

describe("hostile pages", () => {
  const SIZE = 2 * 1024 * 1024;
  const fill = (s: string) => s.repeat(Math.ceil(SIZE / s.length));

  it.each([
    "<!--",
    "<script",
    "<svg>",
    "<",
    "<a ",
    '<a x="',
    "<title>",
    "<h1>",
    "<li>",
    "<script type=application/ld+json ",
    "data-website-id=",
    "elfsight",
    "google.com/maps",
    "<h2>Services</h2><h3>a</h3>",
    "<h2>Areas we serve</h2><ul><li>a</li></ul>",
  ])("reads a full-size page of %s quickly", (bit) => {
    const html = fill(bit);
    const started = Date.now();
    analyzeSeo([page(html)], goodCrawl);
    listedServices(html);
    listedLocations(html);
    internalLinks(html, BASE);
    linkedUrls(html);
    expect(Date.now() - started).toBeLessThan(4000);
  }, 20_000);

  it("handles a padded sitemap and a huge robots.txt quickly", async () => {
    const started = Date.now();
    const fetcher: Fetcher = async (url) => {
      const body = url.pathname === "/robots.txt" ? `User-agent: *\n${fill("Disallow: /*a*b*c\n")}` : url.pathname === "/sitemap.xml" ? `<urlset><loc>${fill(" ")}<</urlset>` : "";
      return page(body, { url: url.href, finalUrl: url.href });
    };
    await crawlSite(page(fill('<a href="/x">x</a>').slice(0, 200_000)), fetcher);
    expect(Date.now() - started).toBeLessThan(4000);
  }, 20_000);

  it("caps the tags kept from one page", () => {
    expect(parseHtml("<p>".repeat(200_000)).tags).toHaveLength(50_000);
  });

  it("reads a '<' inside an attribute, and script text after an unusual capital", () => {
    const html = `<meta name="description" content="Tax help for İzmir families, plans <$50 a month and up.">
      <p>İİİİ</p><script type="application/ld+json">{"@type":"Dentist"}</script>`;
    const by = Object.fromEntries(analyzeSeo([page(html)], goodCrawl).findings.map((f) => [f.id, f.status]));
    expect([by["tech-description"], by["tech-schema"]]).toEqual(["pass", "pass"]);
  });

  it("stops at the deadline, redirects included", async () => {
    vi.stubGlobal("fetch", vi.fn());
    await expect(fetchPage(new URL("https://public.example/"), { deadline: Date.now() - 1 })).rejects.toThrow(/too long/);
    vi.unstubAllGlobals();
  });
});

describe("private addresses", () => {
  it("are refused, directly, by DNS and after a redirect", async () => {
    const fetchSpy = vi.fn(async () => new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest/" } }));
    vi.stubGlobal("fetch", fetchSpy);
    await expect(fetchPage(new URL("http://127.0.0.1/"))).rejects.toThrow(/public/);
    await expect(fetchPage(new URL("https://intranet.example/"))).rejects.toThrow(/public/);
    expect(fetchSpy).not.toHaveBeenCalled();
    await expect(fetchPage(new URL("https://public.example/"))).rejects.toThrow(/public/);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});

describe("catalog and carry-over", () => {
  it("adds the SEO modules to a saved catalog without touching its entries", () => {
    const saved = { ...DEFAULT_CATALOG, modules: [{ ...DEFAULT_CATALOG.modules[0], setup: 999, name: "Mine" }] };
    const merged = withNewModules(saved);
    expect(merged.modules[0]).toMatchObject({ setup: 999, name: "Mine" });
    expect(merged.modules.map((m) => m.id).slice(1)).toEqual(["seo-foundations", "seo-tracking", "seo-service-pages", "seo-local", "seo-care"]);
    const priced = withNewModules({ ...saved, modules: [...saved.modules, { ...merged.modules[2], setup: 300 }] });
    expect(priced.modules.filter((m) => m.id === "seo-tracking")).toEqual([expect.objectContaining({ setup: 300 })]);
    const price = Object.fromEntries(DEFAULT_CATALOG.modules.map((m) => [m.id, [m.setup, m.monthly, m.effortHours]]));
    expect([price["seo-foundations"], price["seo-tracking"], price["seo-service-pages"], price["seo-local"], price["seo-care"]]).toEqual([
      [450, 0, 6], [225, 0, 3], [1200, 0, 16], [375, 0, 5], [0, 150, 2],
    ]);
  });

  it("ticks the recommended modules on the plan, not the optional one or anything removed", () => {
    const r = check("one-page-firm");
    const overrides = withSeoModules({ excluded: ["seo-tracking"] }, r.seo);
    const ids = computePlan({ answers: r.prefill, overrides }, DEFAULT_CATALOG, DEFAULT_ECOSYSTEM).items.map((i) => i.id);
    expect(ids).toContain("seo-service-pages");
    expect(ids).not.toContain("seo-tracking");
    expect(ids).not.toContain("seo-care");
    expect(withSeoModules({}, undefined)).toEqual({});
  });
});

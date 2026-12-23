import { internalLinks, type CrawlInfo } from "./seo";
import { pagesToCrawl, type PageInput } from "./siteDetect";
import { fetchPage, type FetchedPage, type FetchOptions } from "./siteFetch";

// Reads the rest of a site after its home page: robots.txt, the sitemap, up to
// MAX_EXTRA_PAGES same-site pages (sitemap first, then links) and a few link
// checks. Every request goes through siteFetch (the SSRF guard) and all of it
// shares one deadline. Anything that fails is recorded, never fatal.

export const MAX_EXTRA_PAGES = Math.min(9, Math.max(1, Number(process.env.NEEDS_ANALYZER_MAX_PAGES) || 9));
export const CRAWL_BUDGET_MS = 30_000;
const MAX_LINK_CHECKS = 10;
const MAX_CHILD_SITEMAPS = 3;
const MAX_SITEMAP_URLS = 500;
const CONCURRENCY = 5;
const MAX_ROBOTS_CHARS = 500_000;
const MAX_ROBOTS_RULES = 1000;

export type Fetcher = (url: URL, opts?: FetchOptions) => Promise<FetchedPage>;

interface Rule {
  allow: boolean;
  path: string;
}

/** The robots.txt rules that apply to us (our own group if there is one, else "*"), plus sitemap lines. */
export function parseRobots(text: string): { rules: Rule[]; sitemaps: string[] } {
  const groups: { agents: string[]; rules: Rule[] }[] = [];
  const sitemaps: string[] = [];
  let group: (typeof groups)[number] | null = null;
  let namingAgents = false;
  for (const line of text.slice(0, MAX_ROBOTS_CHARS).split(/\r?\n/)) {
    const m = /^\s*([a-z-]+)\s*:\s*([^#]*)/i.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === "sitemap") sitemaps.push(value);
    else if (key === "user-agent") {
      if (!value) continue;
      if (!group || !namingAgents) groups.push((group = { agents: [], rules: [] }));
      group.agents.push(value.toLowerCase());
      namingAgents = true;
    } else if (key === "allow" || key === "disallow") {
      namingAgents = false;
      if (group && value && value.length <= 500 && group.rules.length < MAX_ROBOTS_RULES) group.rules.push({ allow: key === "allow", path: value });
    }
  }
  const mine = groups.filter((g) => g.agents.some((a) => a !== "*" && "revalorsitecheck".includes(a)));
  const chosen = mine.length ? mine : groups.filter((g) => g.agents.includes("*"));
  return { rules: chosen.flatMap((g) => g.rules).slice(0, MAX_ROBOTS_RULES), sitemaps: sitemaps.slice(0, 10) };
}

// "*" matches any run of characters and a trailing "$" anchors the end. Matched
// by hand: the rules come from the target site, so no regular expression is built.
function matches(path: string, rule: string): boolean {
  const anchored = rule.endsWith("$");
  const parts = (anchored ? rule.slice(0, -1) : rule).split("*");
  let at = 0;
  for (let i = 0; i < parts.length; i++) {
    const found = i === 0 ? (path.startsWith(parts[0]) ? 0 : -1) : path.indexOf(parts[i], at);
    if (found < 0) return false;
    at = found + parts[i].length;
  }
  if (!anchored || at === path.length) return true;
  return parts.length > 1 && path.endsWith(parts[parts.length - 1]);
}

/** Longest matching rule wins; Allow wins a tie. */
export function robotsAllows(rules: Rule[], url: URL): boolean {
  const path = url.pathname + url.search;
  let best: Rule | null = null;
  for (const r of rules) {
    if (!matches(path, r.path)) continue;
    if (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow)) best = r;
  }
  return best?.allow ?? true;
}

const siteHost = (u: URL) => u.hostname.replace(/^www\./, "").toLowerCase();
const pageKey = (u: URL) => siteHost(u) + u.pathname.replace(/\/$/, "");
const ASSET = /\.(pdf|jpe?g|png|gif|webp|svg|zip|docx?|xlsx?|mp4|mp3|xml|gz|css|js|json|txt)$/i;

const WANTED = /service|industr|solution|contact|about|pricing|rates|book|schedul|location|areas/i;
const LATER = /\/(blog|news|tag|category|author|page)\//i;
const priority = (u: URL) => (LATER.test(u.pathname) ? 2 : WANTED.test(u.pathname) ? 0 : 1);

export async function crawlSite(
  home: PageInput,
  fetcher: Fetcher = fetchPage,
  deadline = Date.now() + CRAWL_BUDGET_MS,
): Promise<{ pages: FetchedPage[]; crawl: CrawlInfo }> {
  const base = new URL(home.finalUrl);
  const left = () => deadline - Date.now();
  const get = async (url: URL, opts: FetchOptions = {}) => {
    if (left() <= 500) throw new Error("Out of time");
    return fetcher(url, { ...opts, deadline });
  };
  const sameSite = (u: URL) => siteHost(u) === siteHost(base);

  // ----- robots.txt -----
  // A missing file allows everything. One that can't be fetched (or errors) is
  // treated as "don't crawl", as the robots standard (RFC 9309) says.
  const robotsUrl = new URL("/robots.txt", base);
  let state: CrawlInfo["robots"]["state"] = "error";
  let parsed: ReturnType<typeof parseRobots> = { rules: [], sitemaps: [] };
  try {
    const res = await get(robotsUrl, { anyText: true });
    if (res.status < 300) {
      state = "found";
      // A site that answers every address with its home page has no robots.txt.
      if (/^\s*</.test(res.html)) state = "missing";
      else parsed = parseRobots(res.html);
    } else if (res.status < 500 && res.status !== 429) state = "missing";
  } catch {}
  const allowed = (u: URL) => state !== "error" && robotsAllows(parsed.rules, u);
  const blocksSite = state === "found" && !robotsAllows(parsed.rules, base);

  // ----- sitemap -----
  const urls = new Map<string, URL>();
  let sitemapUrl = new URL("/sitemap.xml", base);
  let sitemapState: CrawlInfo["sitemap"]["state"] = "missing";
  const listed = parsed.sitemaps
    .map((s) => {
      try {
        return new URL(s, base);
      } catch {
        return null;
      }
    })
    .filter((u): u is URL => !!u && sameSite(u));
  const queue = (listed.length ? listed : [sitemapUrl]).slice(0, MAX_CHILD_SITEMAPS);
  let failures = 0;
  for (let i = 0; i < queue.length && i <= MAX_CHILD_SITEMAPS; i++) {
    try {
      const res = await get(queue[i], { anyText: true, allow: (u) => sameSite(u) && (state === "error" || robotsAllows(parsed.rules, u)) });
      if (res.status >= 500) failures++;
      if (res.status >= 300 || !/<(urlset|sitemapindex)\b/i.test(res.html)) continue;
      if (sitemapState !== "found") sitemapUrl = queue[i];
      sitemapState = "found";
      const isIndex = /<sitemapindex\b/i.test(res.html);
      for (const m of res.html.matchAll(/<loc>\s*(?:<!\[CDATA\[\s*)?([^<\]\s]+)/gi)) {
        let u: URL;
        try {
          u = new URL(m[1].replace(/&amp;/g, "&"));
        } catch {
          continue;
        }
        if (!sameSite(u)) continue;
        if (isIndex) {
          if (queue.length <= MAX_CHILD_SITEMAPS) queue.push(u);
        } else if (urls.size < MAX_SITEMAP_URLS) urls.set(pageKey(u), u);
      }
    } catch {
      failures++;
    }
  }
  if (sitemapState !== "found" && failures) sitemapState = "error";

  // ----- pages -----
  const homeKey = pageKey(base);
  const targets = new Map<string, URL>();
  if (!blocksSite) {
    const fromSitemap = [...urls.values()].sort((a, b) => priority(a) - priority(b));
    const fromLinks = [...pagesToCrawl(home.html, home.finalUrl, 40), ...internalLinks(home.html, home.finalUrl)].map((u) => new URL(u));
    for (const u of [...fromSitemap, ...fromLinks]) {
      if (targets.size >= MAX_EXTRA_PAGES) break;
      // Ask for the page on the home page's own host and scheme.
      const target = new URL(u.pathname + u.search, base);
      if (sameSite(target) && pageKey(target) !== homeKey && !ASSET.test(target.pathname) && allowed(target)) targets.set(pageKey(target), target);
    }
  }

  async function batched(list: URL[]): Promise<(FetchedPage | null)[]> {
    const out: (FetchedPage | null)[] = [];
    for (let i = 0; i < list.length; i += CONCURRENCY) {
      out.push(...(await Promise.all(list.slice(i, i + CONCURRENCY).map((u) => get(u, { allow: (r) => sameSite(r) && allowed(r) }).catch(() => null)))));
    }
    return out;
  }

  const wanted = [...targets.values()];
  const results = await batched(wanted);
  const seen = new Set([homeKey]);
  const pages: FetchedPage[] = [];
  const linkChecks: CrawlInfo["linkChecks"] = [];
  results.forEach((p, i) => {
    if (!p) return;
    if (p.status >= 400 || !p.html) {
      linkChecks.push({ url: wanted[i].href, status: p.status, from: home.finalUrl });
      return;
    }
    const key = pageKey(new URL(p.finalUrl));
    if (!seen.has(key)) pages.push(p);
    seen.add(key);
  });

  // ----- a few more links, only to see whether they work -----
  const unchecked = new Map<string, { url: URL; from: string }>();
  for (const page of blocksSite ? [] : [home, ...pages]) {
    for (const href of internalLinks(page.html, page.finalUrl)) {
      const url = new URL(href);
      const key = pageKey(url);
      if (unchecked.size < MAX_LINK_CHECKS && !seen.has(key) && !targets.has(key) && !ASSET.test(url.pathname) && allowed(url)) unchecked.set(key, { url, from: page.finalUrl });
    }
  }
  const links = [...unchecked.values()];
  (await batched(links.map((l) => l.url))).forEach((p, i) => linkChecks.push({ url: links[i].url.href, status: p?.status ?? null, from: links[i].from }));

  return {
    pages,
    crawl: {
      robots: { state, blocksSite, url: robotsUrl.href },
      sitemap: { state: sitemapState, url: sitemapUrl.href, urls: [...urls.values()].map((u) => u.href) },
      attempted: 1 + wanted.length,
      linkChecks,
    },
  };
}

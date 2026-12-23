import { crawlSite, CRAWL_BUDGET_MS } from "./crawl";
import { clearHtmlCache } from "./html";
import { pageSpeedIssues, runPageSpeed, type PageSpeedResult } from "./pagespeed";
import { analyzeSite, type SiteReport } from "./siteDetect";
import { fetchPage, normalizeSiteUrl, SiteFetchError } from "./siteFetch";

// Runs one website check: the home page, then the rest of the site (crawl.ts)
// and, when configured, Google PageSpeed in parallel. Server-only.

export async function runSiteCheck(input: string): Promise<{ report: SiteReport; pagespeed: PageSpeedResult | null }> {
  const start = normalizeSiteUrl(input);
  const deadline = Date.now() + CRAWL_BUDGET_MS;
  const home = await fetchPage(start, { deadline }); // throws SiteFetchError with a plain-English message
  if (!home.html && home.status < 400) throw new SiteFetchError("That address didn't return a web page");

  const [{ pages, crawl }, pagespeed] = await Promise.all([crawlSite(home, fetchPage, deadline), runPageSpeed(home.finalUrl)]);

  const report = analyzeSite(start.href, [home, ...pages], new Date(), crawl);
  clearHtmlCache();
  if (pagespeed) {
    report.issues.push(...pageSpeedIssues(pagespeed));
    const order = { high: 0, medium: 1, low: 2 };
    report.issues.sort((a, b) => order[a.severity] - order[b.severity]);
  }
  return { report, pagespeed };
}

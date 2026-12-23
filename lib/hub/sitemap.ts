// Builds the Hub's sitemap.xml and robots.txt bodies. Pure, so they're unit-tested.

import { hubUrl } from "./host";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function sitemapXml(
  origin: string,
  listings: { slug: string; updated_at: string }[],
  categories: { slug: string }[],
): string {
  const urls = [
    { loc: hubUrl("/", origin), priority: "1.0" },
    { loc: hubUrl("/search", origin), priority: "0.5" },
    ...["/for-business", "/pricing", "/join", "/get-listed", "/microsite-vs-website"].map((p) => ({ loc: hubUrl(p, origin), priority: "0.6" })),
    ...categories.map((c) => ({ loc: hubUrl(`/c/${c.slug}`, origin), priority: "0.7" })),
    ...listings.map((l) => ({ loc: hubUrl(`/b/${l.slug}`, origin), priority: "0.8", lastmod: l.updated_at.slice(0, 10) })),
  ];
  const body = urls
    .map(
      (u) =>
        `  <url><loc>${esc(u.loc)}</loc>${"lastmod" in u && u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ""}<priority>${u.priority}</priority></url>`,
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}

export function robotsTxt(origin: string): string {
  return `User-agent: *\nAllow: /\nDisallow: /search?\n\nSitemap: ${hubUrl("/sitemap.xml", origin)}\n`;
}

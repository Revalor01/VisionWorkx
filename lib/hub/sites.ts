// Revalor Hub microsites: <subdomain>.sites.revalorllc.com. Pure helpers shared by
// middleware.ts and the /sites pages.

export const SITES_INTERNAL_PREFIX = "/sites";

/** Parent domain for client microsites. SITES_DOMAIN overrides. */
export function sitesDomain(env: string | undefined = process.env.SITES_DOMAIN): string {
  const v = (env ?? "").trim().toLowerCase().replace(/^\.+|\.+$/g, "");
  return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(v) ? v : "sites.revalorllc.com";
}

const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/** "harborline.sites.revalorllc.com" → "harborline"; null for anything else (incl. nested labels). */
export function subdomainOf(host: string | null | undefined, domain: string = sitesDomain()): string | null {
  if (!host) return null;
  const suffix = `.${domain}`;
  if (!host.endsWith(suffix)) return null;
  const label = host.slice(0, -suffix.length);
  return LABEL.test(label) ? label : null;
}

/** Placeholder slug the middleware rewrites unknown site names to (slugs can't contain "_"). */
export const UNKNOWN_SITE = "_unknown";

/** Internal path a microsite request is served from: "/" → "/sites/acme". */
export function siteRewritePath(slug: string, pathname: string): string {
  return pathname === "/" ? `${SITES_INTERNAL_PREFIX}/${slug}` : `${SITES_INTERNAL_PREFIX}/${slug}${pathname}`;
}

/** Public origin of a microsite. */
export function siteOrigin(subdomain: string, domain: string = sitesDomain()): string {
  return `https://${subdomain}.${domain}`;
}

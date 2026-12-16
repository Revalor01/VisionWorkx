// Revalor Hub hostname routing. Pure functions so middleware.ts stays small and testable.
//
// On a Hub host (directory.revalorllc.com by default) every path is rewritten under the
// internal /hub prefix, so the host can only ever serve Hub pages — never the app,
// admin or sign-in pages. On the app's own host the same pages are reachable at
// /hub/... (handy for previews before the Hub DNS exists).

export const HUB_INTERNAL_PREFIX = "/hub";
/** Request header the middleware sets so pages know to build links without /hub. */
export const HUB_HOST_HEADER = "x-revalor-hub-host";

const DEFAULT_HUB_HOSTS = ["directory.revalorllc.com"];

/** Hostnames that serve the Hub at their root. HUB_HOSTS overrides (comma-separated). */
export function hubHosts(env: string | undefined = process.env.HUB_HOSTS): string[] {
  const list = (env ?? "")
    .split(",")
    .map((h) => h.trim().toLowerCase().replace(/\.$/, ""))
    .filter(Boolean);
  return list.length ? list : DEFAULT_HUB_HOSTS;
}

export function isHubHost(host: string | null | undefined, hosts: string[] = hubHosts()): boolean {
  if (!host) return false;
  return hosts.includes(host);
}

/**
 * The internal path a Hub-host request is served from. "/" → "/hub",
 * "/b/acme" → "/hub/b/acme". A path already under /hub is left alone so a
 * shared /hub/... link still works on the Hub host.
 */
export function hubRewritePath(pathname: string): string {
  if (pathname === HUB_INTERNAL_PREFIX || pathname.startsWith(`${HUB_INTERNAL_PREFIX}/`)) return pathname;
  return pathname === "/" ? HUB_INTERNAL_PREFIX : `${HUB_INTERNAL_PREFIX}${pathname}`;
}

/** Builds an in-Hub link: "/b/acme" on the Hub host, "/hub/b/acme" elsewhere. */
export function hubHref(path: string, onHubHost: boolean): string {
  const p = path.startsWith("/") ? path : `/${path}`;
  if (onHubHost) return p;
  return p === "/" ? HUB_INTERNAL_PREFIX : `${HUB_INTERNAL_PREFIX}${p}`;
}

/** Public origin used for canonical URLs, the sitemap and structured data. */
export function hubOrigin(env: string | undefined = process.env.HUB_ORIGIN): string {
  const v = (env ?? "").trim().replace(/\/+$/, "");
  return /^https?:\/\/[^/]+$/.test(v) ? v : "https://directory.revalorllc.com";
}

/** Absolute canonical URL for a Hub path ("/b/acme" → "https://directory.revalorllc.com/b/acme"). */
export function hubUrl(path: string, origin: string = hubOrigin()): string {
  const p = path.startsWith("/") ? path : `/${path}`;
  return p === "/" ? origin : `${origin}${p}`;
}

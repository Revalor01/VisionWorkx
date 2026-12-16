import "server-only";
// Connects a microsite address (<subdomain>.sites.revalorllc.com) to the Vercel
// project so it gets its own certificate. DNS needs nothing per site: a wildcard
// CNAME *.sites.revalorllc.com at SiteGround already points every name at Vercel.
// Server-only (uses VERCEL_API_TOKEN). Called when a microsite goes live (admin API, Phase 3b).

import { addDomain, type DomainStatus } from "@/lib/apps/domains";
import { sitesDomain } from "./sites";

const PROJECT = () => process.env.HUB_VERCEL_PROJECT || "vision-workx";

export function siteHostname(subdomain: string, domain: string = sitesDomain()): string {
  return `${subdomain}.${domain}`;
}

export async function provisionSiteDomain(subdomain: string): Promise<DomainStatus> {
  return addDomain(PROJECT(), siteHostname(subdomain));
}

import "server-only";
// Connects a microsite address (<subdomain>.sites.revalorllc.com) to the Vercel
// project so it gets its own certificate. DNS needs nothing per site: a wildcard
// CNAME *.sites.revalorllc.com at SiteGround already points every name at Vercel.
// Called by the Hub admin API when a site address is set.

import { sitesDomain } from "./sites";

const PROJECT = () => process.env.HUB_VERCEL_PROJECT || "vision-workx";
// The Revalor team that owns the vision-workx project (an id, not a secret).
const TEAM = () => process.env.HUB_VERCEL_TEAM_ID || process.env.VERCEL_TEAM_ID || "team_MO27qs6ulec4Ev0kpSJCeYpd";

export function siteHostname(subdomain: string, domain: string = sitesDomain()): string {
  return `${subdomain}.${domain}`;
}

export type ProvisionResult = { ok: true; hostname: string } | { ok: false; hostname: string; error: string };

/** Adds the hostname to the Vercel project. Already added counts as success. Never throws. */
export async function provisionSiteDomain(subdomain: string): Promise<ProvisionResult> {
  const hostname = siteHostname(subdomain);
  const token = process.env.VERCEL_API_TOKEN;
  if (!token) return { ok: false, hostname, error: "VERCEL_API_TOKEN isn't set, so the address wasn't connected on Vercel." };
  try {
    const res = await fetch(
      `https://api.vercel.com/v10/projects/${encodeURIComponent(PROJECT())}/domains?teamId=${encodeURIComponent(TEAM())}`,
      { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ name: hostname }) },
    );
    if (res.ok) return { ok: true, hostname };
    const body = (await res.json().catch(() => ({}))) as { error?: { code?: string; message?: string } };
    if (body.error?.code === "domain_already_in_use_by_this_project" || body.error?.code === "domain_already_exists") return { ok: true, hostname };
    return { ok: false, hostname, error: body.error?.message ?? `Vercel said ${res.status}.` };
  } catch {
    return { ok: false, hostname, error: "Couldn't reach Vercel." };
  }
}

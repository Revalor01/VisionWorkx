// Microsite address → listing slug, for middleware.ts. A single REST read with the
// anon key (RLS: active listings only). Results are kept in memory per server
// instance for 60 s (Next's fetch cache isn't reliable in middleware), so a busy site
// doesn't hit the database on every request; a paused site stops resolving within 60 s.

import { can } from "./tiers";
import type { HubTier } from "./types";

const TTL_MS = 60_000;
const MAX_ENTRIES = 1000;
const cache = new Map<string, { slug: string | null; at: number }>();

export function resetSiteLookupCache() {
  cache.clear();
}

export async function slugForSubdomain(subdomain: string): Promise<string | null> {
  const hit = cache.get(subdomain);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.slug;
  const slug = await lookup(subdomain);
  if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value!);
  cache.set(subdomain, { slug, at: Date.now() });
  return slug;
}

async function lookup(subdomain: string): Promise<string | null> {
  const url = process.env.NEXT_PUBLIC_MODULES_SUPABASE_URL ?? process.env.MODULES_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_MODULES_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  try {
    const q = new URLSearchParams({ select: "slug,tier", subdomain: `eq.${subdomain}`, limit: "1" });
    const res = await fetch(`${url}/rest/v1/vw_hub_listings?${q}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const rows: { slug: string; tier: HubTier }[] = await res.json();
    const row = rows[0];
    return row && can(row.tier, "microsite") ? row.slug : null;
  } catch {
    return null;
  }
}

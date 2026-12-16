// Microsite address → listing slug, for middleware.ts. A single REST read with the
// anon key (RLS: active listings only), cached by Next for 60 s so a busy site
// doesn't hit the database on every request.

import { can } from "./tiers";
import type { HubTier } from "./types";

export async function slugForSubdomain(subdomain: string): Promise<string | null> {
  const url = process.env.NEXT_PUBLIC_MODULES_SUPABASE_URL ?? process.env.MODULES_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_MODULES_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  try {
    const q = new URLSearchParams({ select: "slug,tier", subdomain: `eq.${subdomain}`, limit: "1" });
    const res = await fetch(`${url}/rest/v1/vw_hub_listings?${q}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      next: { revalidate: 60 },
    });
    if (!res.ok) return null;
    const rows: { slug: string; tier: HubTier }[] = await res.json();
    const row = rows[0];
    return row && can(row.tier, "microsite") ? row.slug : null;
  } catch {
    return null;
  }
}

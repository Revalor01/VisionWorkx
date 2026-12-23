import "server-only";
// Data for the Hub admin API: tenants (= Hub listings + their workspace), owners, counts.
// Service role — only called after hubAdminGate().

import type { SupabaseClient } from "@supabase/supabase-js";
import { testWorkspaceIds } from "@/lib/modules/testWorkspaces";
import { hubUrl } from "./host";
import { siteOrigin } from "./sites";
import { can } from "./tiers";
import type { ReviewStatus } from "./review";
import type { HubStatus, HubTier } from "./types";

export const TENANT_COLUMNS =
  "workspace_id, slug, business_name, tier, status, subdomain, custom_domain, template_key, theme, is_sample, veteran_owned, " +
  "city, region, phone, email, review_status, submitted_at, reviewed_at, review_note, signup_source, created_at, updated_at";

export interface TenantRow {
  workspace_id: string;
  slug: string;
  business_name: string;
  tier: HubTier;
  status: HubStatus;
  subdomain: string | null;
  custom_domain: string | null;
  template_key: string;
  theme: Record<string, unknown>;
  is_sample: boolean;
  veteran_owned: boolean;
  city: string | null;
  region: string | null;
  phone: string | null;
  email: string | null;
  review_status: ReviewStatus;
  submitted_at: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  signup_source: "admin" | "join";
  created_at: string;
  updated_at: string;
}

export function links(t: Pick<TenantRow, "slug" | "tier" | "subdomain">) {
  return {
    profile_url: hubUrl(`/b/${t.slug}`),
    site_url: t.subdomain && can(t.tier, "microsite") ? siteOrigin(t.subdomain) : null,
  };
}

/** Owner/staff emails per workspace (auth users looked up by id). */
export async function membersByWorkspace(db: SupabaseClient, workspaceIds: string[]) {
  const out = new Map<string, { email: string | null; role: string }[]>();
  if (!workspaceIds.length) return out;
  const { data: m } = await db.from("vw_workspace_members").select("workspace_id, user_id, role").in("workspace_id", workspaceIds);
  const emails = new Map<string, string | null>();
  const ids = [...new Set((m ?? []).map((x) => x.user_id as string))];
  if (ids.length > 20) {
    // Many members: page through all logins once instead of one lookup each.
    const want = new Set(ids);
    for (let page = 1; page <= 50 && emails.size < want.size; page++) {
      const { data } = await db.auth.admin.listUsers({ page, perPage: 1000 });
      for (const u of data?.users ?? []) if (want.has(u.id)) emails.set(u.id, u.email ?? null);
      if (!data || data.users.length < 1000) break;
    }
  } else {
    await Promise.all(
      ids.map(async (id) => {
        const { data } = await db.auth.admin.getUserById(id);
        emails.set(id, data?.user?.email ?? null);
      }),
    );
  }
  for (const x of m ?? []) {
    const list = out.get(x.workspace_id) ?? [];
    list.push({ email: emails.get(x.user_id) ?? null, role: x.role });
    out.set(x.workspace_id, list);
  }
  return out;
}

/** Leads (form submissions) per workspace since a date. */
export async function leadCounts(db: SupabaseClient, workspaceIds: string[], since: string) {
  const out = new Map<string, number>();
  if (!workspaceIds.length) return out;
  const { data } = await db.from("vw_submissions").select("workspace_id").in("workspace_id", workspaceIds).gte("created_at", since).limit(10000);
  for (const r of data ?? []) out.set(r.workspace_id, (out.get(r.workspace_id) ?? 0) + 1);
  return out;
}

export async function categoriesByWorkspace(db: SupabaseClient, workspaceIds: string[]) {
  const out = new Map<string, { slug: string; name: string; primary: boolean }[]>();
  if (!workspaceIds.length) return out;
  const { data } = await db
    .from("vw_hub_listing_categories")
    .select("workspace_id, is_primary, vw_hub_categories(slug, name)")
    .in("workspace_id", workspaceIds);
  for (const r of (data ?? []) as unknown as { workspace_id: string; is_primary: boolean; vw_hub_categories: { slug: string; name: string } | null }[]) {
    if (!r.vw_hub_categories) continue;
    const list = out.get(r.workspace_id) ?? [];
    list.push({ ...r.vw_hub_categories, primary: r.is_primary });
    out.set(r.workspace_id, list.sort((a, b) => Number(b.primary) - Number(a.primary)));
  }
  return out;
}

export async function getTenant(db: SupabaseClient, slug: string): Promise<TenantRow | null> {
  const { data } = await db.from("vw_hub_listings").select(TENANT_COLUMNS).eq("slug", slug).maybeSingle();
  return (data as unknown as TenantRow | null) ?? null;
}

export { testWorkspaceIds };

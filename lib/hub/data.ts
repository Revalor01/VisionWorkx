// Revalor Hub public reads. Uses the ANON key on purpose: what a visitor can see is
// decided by the database's RLS policies (active listings, visible sections, live
// placements), not by this code. Call from server components only; nothing here is user-specific.

import { cache } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cleanHours } from "./hours";
import type { HubCategory, HubListing, HubListingWithCategories, HubSection } from "./types";

const LISTING_COLUMNS =
  "workspace_id, slug, business_name, tier, status, template_key, subdomain, theme, tagline, about, phone, email, website_url, " +
  "street:public_street, city, region, postal_code:public_postal_code, show_address, service_area, hours, socials, logo_url, hero_url, " +
  "veteran_owned, is_sample, updated_at";
const CATEGORY_COLUMNS = "id, slug, name, description, position";
const WITH_CATEGORIES = `${LISTING_COLUMNS}, vw_hub_listing_categories(is_primary, vw_hub_categories(${CATEGORY_COLUMNS}))`;

export const SEARCH_MAX_LENGTH = 100;
export const PAGE_SIZE = 24;

function publicClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_MODULES_SUPABASE_URL ?? process.env.MODULES_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_MODULES_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Revalor Hub: modules Supabase URL / anon key not configured");
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

interface ListingRow extends HubListing {
  vw_hub_listing_categories?: { is_primary: boolean; vw_hub_categories: HubCategory | null }[];
}

/** Flattens the embedded join; the primary category comes first. */
export function toListing(row: ListingRow): HubListingWithCategories {
  const { vw_hub_listing_categories: links = [], ...rest } = row;
  const categories = [...links]
    .sort((a, b) => Number(b.is_primary) - Number(a.is_primary))
    .map((l) => l.vw_hub_categories)
    .filter((c): c is HubCategory => !!c);
  return {
    ...rest,
    service_area: rest.service_area ?? [],
    socials: rest.socials ?? {},
    theme: rest.theme ?? {},
    hours: cleanHours(rest.hours),
    categories,
  };
}

/** Trims and caps a visitor's search text; empty means "no search". */
export function cleanQuery(q: string | string[] | undefined): string {
  const v = Array.isArray(q) ? q[0] : q;
  return (v ?? "").replace(/\s+/g, " ").trim().slice(0, SEARCH_MAX_LENGTH);
}

export const getCategories = cache(async (): Promise<HubCategory[]> => {
  const { data, error } = await publicClient()
    .from("vw_hub_categories")
    .select(CATEGORY_COLUMNS)
    .order("position")
    .order("name");
  if (error) throw new Error(`Revalor Hub categories: ${error.message}`);
  return (data ?? []) as HubCategory[];
});

export const getCategory = cache(async (slug: string): Promise<HubCategory | null> => {
  return (await getCategories()).find((c) => c.slug === slug) ?? null;
});

/** Category id → number of active listings in it (for the home page grid). */
export const getCategoryCounts = cache(async (): Promise<Record<string, number>> => {
  const { data, error } = await publicClient().from("vw_hub_listing_categories").select("category_id");
  if (error) throw new Error(`Revalor Hub category counts: ${error.message}`);
  const counts: Record<string, number> = {};
  for (const r of (data ?? []) as { category_id: string }[]) counts[r.category_id] = (counts[r.category_id] ?? 0) + 1;
  return counts;
});

export const getListing = cache(async (slug: string): Promise<HubListingWithCategories | null> => {
  const { data, error } = await publicClient()
    .from("vw_hub_listings")
    .select(WITH_CATEGORIES)
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw new Error(`Revalor Hub listing: ${error.message}`);
  return data ? toListing(data as unknown as ListingRow) : null;
});

export const getSections = cache(async (workspaceId: string): Promise<HubSection[]> => {
  const { data, error } = await publicClient()
    .from("vw_hub_sections")
    .select("id, type, position, content")
    .eq("workspace_id", workspaceId)
    .order("position");
  if (error) throw new Error(`Revalor Hub sections: ${error.message}`);
  return (data ?? []) as HubSection[];
});

/** Workspace ids with a live placement of this type (RLS returns only running ones). */
async function placedIds(type: "featured" | "category_top" | "spotlight", categoryId?: string): Promise<string[]> {
  let q = publicClient().from("vw_hub_placements").select("workspace_id").eq("type", type);
  if (categoryId) q = q.eq("category_id", categoryId);
  const { data, error } = await q;
  if (error) throw new Error(`Revalor Hub placements: ${error.message}`);
  return Array.from(new Set(((data ?? []) as { workspace_id: string }[]).map((r) => r.workspace_id)));
}

/** Placed listings first (in placement order), then the rest; order is otherwise kept. */
export function pinFirst<T extends { workspace_id: string }>(rows: T[], pinned: string[]): T[] {
  const rank = new Map(pinned.map((id, i) => [id, i]));
  return [...rows].sort((a, b) => (rank.get(a.workspace_id) ?? Infinity) - (rank.get(b.workspace_id) ?? Infinity));
}

export interface ListingQuery {
  q?: string;
  categoryId?: string;
  veteranOnly?: boolean;
  limit?: number;
}

export async function searchListings({ q, categoryId, veteranOnly, limit = PAGE_SIZE }: ListingQuery = {}): Promise<
  HubListingWithCategories[]
> {
  const db = publicClient();
  let ids: string[] | null = null;
  if (categoryId) {
    const { data, error } = await db.from("vw_hub_listing_categories").select("workspace_id").eq("category_id", categoryId);
    if (error) throw new Error(`Revalor Hub category listings: ${error.message}`);
    ids = ((data ?? []) as { workspace_id: string }[]).map((r) => r.workspace_id);
    if (!ids.length) return [];
  }

  let query = db.from("vw_hub_listings").select(WITH_CATEGORIES);
  if (ids) query = query.in("workspace_id", ids);
  if (veteranOnly) query = query.eq("veteran_owned", true);
  // websearch_to_tsquery accepts any text (quotes, "or", -minus) without erroring.
  if (q) query = query.textSearch("search", q, { type: "websearch", config: "english" });
  const { data, error } = await query.order("is_sample").order("business_name").limit(limit);
  if (error) throw new Error(`Revalor Hub search: ${error.message}`);
  const rows = ((data ?? []) as unknown as ListingRow[]).map(toListing);

  if (q) return rows;
  const pinned = await placedIds(categoryId ? "category_top" : "featured", categoryId);
  return pinFirst(rows, pinned);
}

/** Listings with a live "featured" placement, for the home page. */
export async function getFeatured(limit = 6): Promise<HubListingWithCategories[]> {
  const ids = await placedIds("featured");
  if (!ids.length) return [];
  const { data, error } = await publicClient().from("vw_hub_listings").select(WITH_CATEGORIES).in("workspace_id", ids).limit(limit);
  if (error) throw new Error(`Revalor Hub featured: ${error.message}`);
  return pinFirst(((data ?? []) as unknown as ListingRow[]).map(toListing), ids);
}

/** Everything the sitemap lists: real (non-sample) active listings and every category. */
export async function getSitemapEntries(): Promise<{ listings: { slug: string; updated_at: string }[]; categories: HubCategory[] }> {
  const [{ data, error }, categories] = await Promise.all([
    publicClient().from("vw_hub_listings").select("slug, updated_at").eq("is_sample", false).order("slug").limit(5000),
    getCategories(),
  ]);
  if (error) throw new Error(`Revalor Hub sitemap: ${error.message}`);
  return { listings: (data ?? []) as { slug: string; updated_at: string }[], categories };
}

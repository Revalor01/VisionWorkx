import type { NextRequest } from "next/server";
import { modulesServiceClient } from "@/lib/modules/supabase";
import { parsePlacement, PLACEMENT_TYPES, type PlacementType } from "@/lib/hub/admin";
import { bad, hubAdminGate, ok } from "@/lib/hub/adminServer";
import { getTenant } from "@/lib/hub/adminData";

// Hub admin API — see HUB_ADMIN_API.md.
// GET  /api/admin/hub/placements?state=live|upcoming|ended|all (default live)&type=&slug=
// POST /api/admin/hub/placements  { slug, type, category_slug?, starts_at?, ends_at? | days? }

const SELECT = "id, type, starts_at, ends_at, created_at, vw_hub_listings(slug, business_name), vw_hub_categories(slug)";
type Row = { id: string; type: string; starts_at: string; ends_at: string; created_at: string; vw_hub_listings: { slug: string; business_name: string } | null; vw_hub_categories: { slug: string } | null };
const shape = (r: Row, now: string) => ({
  id: r.id,
  type: r.type,
  slug: r.vw_hub_listings?.slug ?? null,
  business_name: r.vw_hub_listings?.business_name ?? null,
  category_slug: r.vw_hub_categories?.slug ?? null,
  starts_at: r.starts_at,
  ends_at: r.ends_at,
  live: r.starts_at <= now && now < r.ends_at,
  created_at: r.created_at,
});

export async function GET(req: NextRequest) {
  const denied = await hubAdminGate(req);
  if (denied) return denied;
  const sp = req.nextUrl.searchParams;
  const db = modulesServiceClient();
  const now = new Date().toISOString();
  let q = db.from("vw_hub_placements").select(SELECT).order("starts_at", { ascending: false }).limit(500);
  const state = sp.get("state") ?? "live";
  if (state === "live") q = q.lte("starts_at", now).gt("ends_at", now);
  else if (state === "upcoming") q = q.gt("starts_at", now);
  else if (state === "ended") q = q.lte("ends_at", now);
  else if (state !== "all") return bad("state must be live, upcoming, ended or all.");
  const type = sp.get("type");
  if (type) {
    if (!PLACEMENT_TYPES.includes(type as PlacementType)) return bad(`type must be one of ${PLACEMENT_TYPES.join(", ")}.`);
    q = q.eq("type", type);
  }
  const slug = sp.get("slug");
  if (slug) {
    const t = await getTenant(db, slug);
    if (!t) return bad("No tenant with that slug.", 404);
    q = q.eq("workspace_id", t.workspace_id);
  }
  const { data, error } = await q;
  if (error) return bad("Couldn't load placements.", 500);
  return ok({ placements: ((data ?? []) as unknown as Row[]).map((r) => shape(r, now)) });
}

export async function POST(req: NextRequest) {
  const denied = await hubAdminGate(req);
  if (denied) return denied;
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return bad("Invalid JSON");
  }
  const p = parsePlacement(raw);
  if (!p.ok) return bad(p.error);
  const db = modulesServiceClient();
  const t = await getTenant(db, p.value.slug);
  if (!t) return bad("No tenant with that slug.", 404);
  let categoryId: string | null = null;
  if (p.value.category_slug) {
    const { data: c } = await db.from("vw_hub_categories").select("id").eq("slug", p.value.category_slug).maybeSingle();
    if (!c) return bad("No category with that category_slug.", 404);
    categoryId = c.id;
  }
  const { data, error } = await db
    .from("vw_hub_placements")
    .insert({ workspace_id: t.workspace_id, type: p.value.type, category_id: categoryId, starts_at: p.value.starts_at, ends_at: p.value.ends_at })
    .select(SELECT)
    .single();
  if (error || !data) return bad("Couldn't create the placement.", 500);
  return ok({ placement: shape(data as unknown as Row, new Date().toISOString()), warning: t.status === "active" ? null : "The tenant isn't live, so this placement won't show until it is." }, 201);
}

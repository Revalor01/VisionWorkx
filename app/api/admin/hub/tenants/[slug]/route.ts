import type { NextRequest } from "next/server";
import { modulesServiceClient } from "@/lib/modules/supabase";
import { parsePatch } from "@/lib/hub/admin";
import { bad, hubAdminGate, ok } from "@/lib/hub/adminServer";
import { categoriesByWorkspace, getTenant, links, membersByWorkspace } from "@/lib/hub/adminData";
import { provisionSiteDomain } from "@/lib/hub/siteDomains";
import { can } from "@/lib/hub/tiers";

// Hub admin API — see HUB_ADMIN_API.md.
// GET   /api/admin/hub/tenants/<slug>   full detail
// PATCH /api/admin/hub/tenants/<slug>   { status?, tier?, subdomain?, template_key?, veteran_owned?, business_name? }

type Ctx = { params: Promise<{ slug: string }> };

export async function GET(req: NextRequest, { params }: Ctx) {
  const denied = await hubAdminGate(req);
  if (denied) return denied;
  const db = modulesServiceClient();
  const t = await getTenant(db, (await params).slug);
  if (!t) return bad("No tenant with that slug.", 404);
  const [{ data: full }, { data: sections }, { data: placements }, { data: draft }, { data: ws }, members, cats] = await Promise.all([
    db
      .from("vw_hub_listings")
      .select("tagline, about, website_url, street, postal_code, show_address, service_area, hours, socials, logo_url, hero_url")
      .eq("workspace_id", t.workspace_id)
      .single(),
    db.from("vw_hub_sections").select("id, type, position, visible, content").eq("workspace_id", t.workspace_id).order("position"),
    db.from("vw_hub_placements").select("id, type, category_id, starts_at, ends_at, vw_hub_categories(slug)").eq("workspace_id", t.workspace_id).order("starts_at", { ascending: false }),
    db.from("vw_hub_drafts").select("updated_at").eq("workspace_id", t.workspace_id).maybeSingle(),
    db.from("vw_workspaces").select("slug, name, plan, billing_status").eq("id", t.workspace_id).single(),
    membersByWorkspace(db, [t.workspace_id]),
    categoriesByWorkspace(db, [t.workspace_id]),
  ]);
  const now = new Date().toISOString();
  return ok({
    tenant: {
      ...t,
      ...full,
      ...links(t),
      workspace: ws,
      categories: cats.get(t.workspace_id) ?? [],
      members: members.get(t.workspace_id) ?? [],
      sections: sections ?? [],
      placements: ((placements ?? []) as unknown as { id: string; type: string; starts_at: string; ends_at: string; vw_hub_categories: { slug: string } | null }[]).map(
        ({ vw_hub_categories, ...p }) => ({ ...p, category_slug: vw_hub_categories?.slug ?? null, live: p.starts_at <= now && now < p.ends_at }),
      ),
      draft_updated_at: draft?.updated_at ?? null,
    },
  });
}

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const denied = await hubAdminGate(req);
  if (denied) return denied;
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return bad("Invalid JSON");
  }
  const p = parsePatch(raw);
  if (!p.ok) return bad(p.error);
  const db = modulesServiceClient();
  const t = await getTenant(db, (await params).slug);
  if (!t) return bad("No tenant with that slug.", 404);

  // Turning a listing on by hand counts as approving it, so the owner's status card stays right.
  const review = p.value.status === "active" && t.review_status !== "approved" ? { review_status: "approved", reviewed_at: new Date().toISOString(), review_note: null } : {};
  const { error } = await db.from("vw_hub_listings").update({ ...p.value, ...review }).eq("workspace_id", t.workspace_id);
  if (error) {
    if (error.code === "23505") return bad("That subdomain is already used by another tenant.", 409);
    if (error.code === "23514") return bad("That value isn't allowed (reserved or badly formed).");
    return bad("Couldn't update the tenant.", 500);
  }
  const updated = (await getTenant(db, t.slug))!;

  // A new site address on a tier that has a microsite: connect it on Vercel (own certificate).
  let domain = null;
  if (p.value.subdomain && p.value.subdomain !== t.subdomain && can(updated.tier, "microsite")) domain = await provisionSiteDomain(p.value.subdomain);
  else if (p.value.tier && updated.subdomain && !can(t.tier, "microsite") && can(updated.tier, "microsite")) domain = await provisionSiteDomain(updated.subdomain);
  return ok({ tenant: { ...updated, ...links(updated) }, domain });
}

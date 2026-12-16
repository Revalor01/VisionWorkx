import type { NextRequest } from "next/server";
import { modulesServiceClient } from "@/lib/modules/supabase";
import { inviteMember } from "@/lib/modules/invite";
import { parseCreate, STATUSES, TIERS } from "@/lib/hub/admin";
import { bad, hubAdminGate, ok } from "@/lib/hub/adminServer";
import { categoriesByWorkspace, getTenant, leadCounts, links, membersByWorkspace, TENANT_COLUMNS, testWorkspaceIds, type TenantRow } from "@/lib/hub/adminData";
import type { HubStatus, HubTier } from "@/lib/hub/types";

// Hub admin API — see HUB_ADMIN_API.md.
// GET  /api/admin/hub/tenants?status=&tier=&q=&samples=include|exclude|only
// POST /api/admin/hub/tenants  { business_name, slug?, tier?, template_key?, city?, region?, phone?, email?, categories?, owner_email?, workspace_slug? }

export async function GET(req: NextRequest) {
  const denied = await hubAdminGate(req);
  if (denied) return denied;
  const sp = req.nextUrl.searchParams;
  const db = modulesServiceClient();
  let query = db.from("vw_hub_listings").select(TENANT_COLUMNS).order("business_name");
  const status = sp.get("status");
  if (status) {
    if (!STATUSES.includes(status as HubStatus)) return bad(`status must be one of ${STATUSES.join(", ")}.`);
    query = query.eq("status", status);
  }
  const tier = sp.get("tier");
  if (tier) {
    if (!TIERS.includes(tier as HubTier)) return bad(`tier must be one of ${TIERS.join(", ")}.`);
    query = query.eq("tier", tier);
  }
  const samples = sp.get("samples") ?? "include";
  if (samples === "exclude") query = query.eq("is_sample", false);
  else if (samples === "only") query = query.eq("is_sample", true);
  const q = (sp.get("q") ?? "").trim().slice(0, 100);
  if (q) query = query.ilike("business_name", `%${q.replace(/[%_\\,()]/g, " ")}%`);
  const { data, error } = await query.limit(1000);
  if (error) return bad("Couldn't load tenants.", 500);
  // QA workspaces are hidden unless ?tests=include (the QA suite checks its own tenants).
  const tests = sp.get("tests") === "include" ? new Set<string>() : await testWorkspaceIds(db);
  const rows = ((data ?? []) as unknown as TenantRow[]).filter((t) => !tests.has(t.workspace_id));
  const ids = rows.map((t) => t.workspace_id);
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  const [members, leads, cats, drafts] = await Promise.all([
    membersByWorkspace(db, ids),
    leadCounts(db, ids, since),
    categoriesByWorkspace(db, ids),
    ids.length ? db.from("vw_hub_drafts").select("workspace_id").in("workspace_id", ids) : Promise.resolve({ data: [] }),
  ]);
  const withDraft = new Set((drafts.data ?? []).map((d: { workspace_id: string }) => d.workspace_id));
  return ok({
    tenants: rows.map((t) => ({
      ...t,
      ...links(t),
      categories: cats.get(t.workspace_id) ?? [],
      owners: (members.get(t.workspace_id) ?? []).filter((m) => m.role === "owner").map((m) => m.email),
      has_draft: withDraft.has(t.workspace_id),
      leads_30d: leads.get(t.workspace_id) ?? 0,
    })),
  });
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
  const p = parseCreate(raw);
  if (!p.ok) return bad(p.error);
  const v = p.value;
  const db = modulesServiceClient();
  if (await getTenant(db, v.slug)) return bad("That slug is taken.", 409);

  // Workspace: an existing one (must not already be in the Hub) or a new one.
  let workspaceId: string;
  let createdWorkspace = false;
  if (v.workspace_slug) {
    const { data: ws } = await db.from("vw_workspaces").select("id").eq("slug", v.workspace_slug).maybeSingle();
    if (!ws) return bad("No workspace with that workspace_slug.", 404);
    const { data: existing } = await db.from("vw_hub_listings").select("slug").eq("workspace_id", ws.id).maybeSingle();
    if (existing) return bad(`That workspace is already in the Hub as "${existing.slug}".`, 409);
    workspaceId = ws.id;
  } else {
    let wsSlug = v.slug;
    const { data: clash } = await db.from("vw_workspaces").select("id").eq("slug", wsSlug).maybeSingle();
    if (clash) wsSlug = `${v.slug.slice(0, 40)}-hub`;
    const { data: ws, error } = await db
      .from("vw_workspaces")
      .insert({ name: v.business_name, slug: wsSlug, notification_email: v.owner_email ?? v.email })
      .select("id")
      .single();
    if (error || !ws) return bad(error?.code === "23505" ? "A workspace with that slug already exists." : "Couldn't create the workspace.", error?.code === "23505" ? 409 : 500);
    workspaceId = ws.id;
    createdWorkspace = true;
  }

  const { error: listingError } = await db.from("vw_hub_listings").insert({
    workspace_id: workspaceId,
    slug: v.slug,
    business_name: v.business_name,
    tier: v.tier,
    status: "draft",
    template_key: v.template_key,
    city: v.city,
    region: v.region,
    phone: v.phone,
    email: v.email,
  });
  if (listingError) {
    if (createdWorkspace) await db.from("vw_workspaces").delete().eq("id", workspaceId); // undo the half-made tenant
    return bad(listingError.code === "23505" ? "That slug is taken." : "Couldn't create the listing.", listingError.code === "23505" ? 409 : 500);
  }

  if (v.categories.length) {
    const { data: cats } = await db.from("vw_hub_categories").select("id, slug").in("slug", v.categories).eq("active", true);
    const bySlug = new Map((cats ?? []).map((c) => [c.slug, c.id]));
    const rows = v.categories.filter((s) => bySlug.has(s)).map((s, i) => ({ workspace_id: workspaceId, category_id: bySlug.get(s), is_primary: i === 0 }));
    if (rows.length) await db.from("vw_hub_listing_categories").insert(rows);
  }

  let invite: { ok: boolean; invited?: boolean; error?: string } | null = null;
  if (v.owner_email) {
    const r = await inviteMember(db, workspaceId, v.owner_email, "owner", `${req.nextUrl.origin}/workspace/auth/confirm`);
    invite = r.ok ? { ok: true, invited: r.invited } : { ok: false, error: r.error };
  }
  const tenant = await getTenant(db, v.slug);
  return ok({ tenant: tenant && { ...tenant, ...links(tenant) }, created_workspace: createdWorkspace, invite }, 201);
}

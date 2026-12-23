import type { NextRequest } from "next/server";
import { modulesServiceClient } from "@/lib/modules/supabase";
import { parseCreate, STATUSES, TIERS } from "@/lib/hub/admin";
import { bad, createTenant, hubAdminGate, ok } from "@/lib/hub/adminServer";
import { categoriesByWorkspace, getTenant, leadCounts, links, membersByWorkspace, TENANT_COLUMNS, testWorkspaceIds, type TenantRow } from "@/lib/hub/adminData";
import { REVIEW_STATUSES, type ReviewStatus } from "@/lib/hub/review";
import type { HubStatus, HubTier } from "@/lib/hub/types";

// Hub admin API — see HUB_ADMIN_API.md.
// GET  /api/admin/hub/tenants?status=&tier=&review=&q=&samples=include|exclude|only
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
  const review = sp.get("review");
  if (review) {
    if (!REVIEW_STATUSES.includes(review as ReviewStatus)) return bad(`review must be one of ${REVIEW_STATUSES.join(", ")}.`);
    query = query.eq("review_status", review);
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
  const made = await createTenant(db, v, `${req.nextUrl.origin}/workspace/auth/confirm`);
  if (!made.ok) return bad(made.error, made.status);
  const { createdWorkspace, invite } = made;
  const tenant = await getTenant(db, v.slug);
  return ok({ tenant: tenant && { ...tenant, ...links(tenant) }, created_workspace: createdWorkspace, invite }, 201);
}

import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { isOperator } from "@/lib/modules/adminGuard";
import { modulesConfigured } from "@/lib/modules/supabase";
import type { SupabaseClient } from "@supabase/supabase-js";
import { inviteMember } from "@/lib/modules/invite";
import { hasAdminSecret, type CreateTenant } from "./admin";
import { getTenant } from "./adminData";

/**
 * Gate for every /api/admin/hub route: revalor-admin's server with
 * `Authorization: Bearer <HUB_ADMIN_SECRET>`, or the Revalor operator signed in
 * (shared admin SSO cookie). Returns an error response, or null when allowed.
 */
export async function hubAdminGate(req: NextRequest): Promise<NextResponse | null> {
  const viaSecret = hasAdminSecret(req.headers.get("authorization"), process.env.HUB_ADMIN_SECRET);
  if (!viaSecret) {
    if (!(await isOperator())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    // Cookie (browser) path: changes must come from our own pages as JSON, so another
    // site — even one on a sibling subdomain — can't make the operator's browser send them.
    if (req.method !== "GET" && !sameOriginJson(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!modulesConfigured()) return NextResponse.json({ error: "Modules database isn't configured." }, { status: 503 });
  return null;
}

function sameOriginJson(req: NextRequest): boolean {
  const type = (req.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  const origin = req.headers.get("origin");
  return type === "application/json" && !!origin && origin === req.nextUrl.origin;
}

export const noStore = { headers: { "Cache-Control": "no-store" } };

export function bad(error: string, status = 400) {
  return NextResponse.json({ error }, { status, ...noStore });
}
export function ok(body: unknown, status = 200) {
  return NextResponse.json(body, { status, ...noStore });
}

export type CreateTenantResult =
  | { ok: true; createdWorkspace: boolean; workspaceId: string; invite: { ok: boolean; invited?: boolean; error?: string } | null }
  | { ok: false; error: string; status: number };

/**
 * Creates a Hub tenant (workspace + draft listing + categories) and invites the owner. Shared by
 * POST /api/admin/hub/tenants and by the paid signup flow. `v` must already be validated (parseCreate).
 */
export async function createTenant(db: SupabaseClient, v: CreateTenant, inviteRedirectTo: string): Promise<CreateTenantResult> {
  if (await getTenant(db, v.slug)) return { ok: false, error: "That slug is taken.", status: 409 };

  // Workspace: an existing one (must not already be in the Hub) or a new one.
  let workspaceId: string;
  let createdWorkspace = false;
  if (v.workspace_slug) {
    const { data: ws } = await db.from("vw_workspaces").select("id").eq("slug", v.workspace_slug).maybeSingle();
    if (!ws) return { ok: false, error: "No workspace with that workspace_slug.", status: 404 };
    const { data: existing } = await db.from("vw_hub_listings").select("slug").eq("workspace_id", ws.id).maybeSingle();
    if (existing) return { ok: false, error: `That workspace is already in the Hub as "${existing.slug}".`, status: 409 };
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
    if (error || !ws) return { ok: false, error: error?.code === "23505" ? "A workspace with that slug already exists." : "Couldn't create the workspace.", status: error?.code === "23505" ? 409 : 500 };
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
    return { ok: false, error: listingError.code === "23505" ? "That slug is taken." : "Couldn't create the listing.", status: listingError.code === "23505" ? 409 : 500 };
  }

  if (v.categories.length) {
    const { data: cats } = await db.from("vw_hub_categories").select("id, slug").in("slug", v.categories).eq("active", true);
    const bySlug = new Map((cats ?? []).map((c) => [c.slug, c.id]));
    const rows = v.categories.filter((s) => bySlug.has(s)).map((s, i) => ({ workspace_id: workspaceId, category_id: bySlug.get(s), is_primary: i === 0 }));
    if (rows.length) await db.from("vw_hub_listing_categories").insert(rows);
  }

  let invite: { ok: boolean; invited?: boolean; error?: string } | null = null;
  if (v.owner_email) {
    const r = await inviteMember(db, workspaceId, v.owner_email, "owner", inviteRedirectTo);
    invite = r.ok ? { ok: true, invited: r.invited } : { ok: false, error: r.error };
  }
  return { ok: true, createdWorkspace, workspaceId, invite };
}

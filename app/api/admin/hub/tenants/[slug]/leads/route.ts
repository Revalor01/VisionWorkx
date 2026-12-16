import type { NextRequest } from "next/server";
import { modulesServiceClient } from "@/lib/modules/supabase";
import { pageParams } from "@/lib/hub/admin";
import { bad, hubAdminGate, ok } from "@/lib/hub/adminServer";
import { getTenant } from "@/lib/hub/adminData";

// Hub admin API — see HUB_ADMIN_API.md.
// GET /api/admin/hub/tenants/<slug>/leads?limit=1..100&before=<ISO>
// A tenant's leads = their VisionWorkx form submissions (personal data: admin only).
export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const denied = await hubAdminGate(req);
  if (denied) return denied;
  const db = modulesServiceClient();
  const t = await getTenant(db, (await params).slug);
  if (!t) return bad("No tenant with that slug.", 404);
  const { limit, before } = pageParams(req.nextUrl.searchParams);
  let q = db
    .from("vw_submissions")
    .select("id, created_at, status, data, source_url, vw_modules(name, type)")
    .eq("workspace_id", t.workspace_id)
    .order("created_at", { ascending: false })
    .limit(limit + 1);
  if (before) q = q.lt("created_at", before);
  const { data, error } = await q;
  if (error) return bad("Couldn't load leads.", 500);
  const rows = (data ?? []) as unknown as { id: string; created_at: string; status: string; data: Record<string, unknown>; source_url: string | null; vw_modules: { name: string; type: string } | null }[];
  const page = rows.slice(0, limit);
  return ok({
    leads: page.map(({ vw_modules, ...r }) => ({ ...r, module: vw_modules })),
    next_before: rows.length > limit ? page[page.length - 1].created_at : null,
  });
}

import type { NextRequest } from "next/server";
import { modulesServiceClient } from "@/lib/modules/supabase";
import { monthKeys } from "@/lib/hub/admin";
import { bad, hubAdminGate, ok } from "@/lib/hub/adminServer";
import { getTenant } from "@/lib/hub/adminData";

// Hub admin API — see HUB_ADMIN_API.md.
// GET /api/admin/hub/tenants/<slug>/analytics?months=1..24 (default 6)
// Leads per month now; page views and clicks arrive with Phase 5 tracking (null until then).
export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const denied = await hubAdminGate(req);
  if (denied) return denied;
  const db = modulesServiceClient();
  const t = await getTenant(db, (await params).slug);
  if (!t) return bad("No tenant with that slug.", 404);
  const n = Number(req.nextUrl.searchParams.get("months"));
  const months = Number.isInteger(n) && n >= 1 && n <= 24 ? n : 6;
  const keys = monthKeys(months);
  const { data, error } = await db
    .from("vw_submissions")
    .select("created_at")
    .eq("workspace_id", t.workspace_id)
    .gte("created_at", `${keys[0]}-01T00:00:00Z`)
    .limit(20000);
  if (error) return bad("Couldn't load analytics.", 500);
  const leads = new Map(keys.map((k) => [k, 0]));
  for (const r of data ?? []) {
    const k = String(r.created_at).slice(0, 7);
    if (leads.has(k)) leads.set(k, leads.get(k)! + 1);
  }
  return ok({
    slug: t.slug,
    tracking: { leads: true, page_events: false },
    months: keys.map((month) => ({ month, leads: leads.get(month)!, views: null, calls: null, website_clicks: null, directions: null })),
  });
}

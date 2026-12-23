import type { NextRequest } from "next/server";
import { modulesServiceClient } from "@/lib/modules/supabase";
import { monthKeys } from "@/lib/hub/admin";
import { bad, hubAdminGate, ok } from "@/lib/hub/adminServer";
import { getTenant } from "@/lib/hub/adminData";
import { foldMonths, TRACKING_START_MONTH } from "@/lib/hub/events";

// Hub admin API — see HUB_ADMIN_API.md.
// GET /api/admin/hub/tenants/<slug>/analytics?months=1..24 (default 6)
// Leads, profile views and Call / Directions / Website taps per month. Months before tracking
// started (TRACKING_START_MONTH) report null for the tapped/viewed counts, never a made-up 0.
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
  const ev = await db.rpc("vw_hub_event_months", { p_workspace: t.workspace_id, p_since: `${keys[0]}-01T05:00:00Z` });
  const events = ev.error ? null : foldMonths((ev.data ?? []) as { month: string; event: string; n: number }[]);
  const leads = new Map(keys.map((k) => [k, 0]));
  for (const r of data ?? []) {
    const k = String(r.created_at).slice(0, 7);
    if (leads.has(k)) leads.set(k, leads.get(k)! + 1);
  }
  return ok({
    slug: t.slug,
    tracking: { leads: true, page_events: !!events, since: TRACKING_START_MONTH },
    months: keys.map((month) => {
      const tracked = events && month >= TRACKING_START_MONTH;
      const m = tracked ? events.get(month) ?? { views: 0, calls: 0, website_clicks: 0, directions: 0 } : null;
      return { month, leads: leads.get(month)!, views: m?.views ?? null, calls: m?.calls ?? null, website_clicks: m?.website_clicks ?? null, directions: m?.directions ?? null };
    }),
  });
}

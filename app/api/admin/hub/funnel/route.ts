import type { NextRequest } from "next/server";
import { modulesServiceClient } from "@/lib/modules/supabase";
import { bad, hubAdminGate, ok } from "@/lib/hub/adminServer";
import { FUNNEL_EVENTS, TRACKING_START_MONTH } from "@/lib/hub/events";

// Hub admin API — see HUB_ADMIN_API.md.
// GET /api/admin/hub/funnel?days=1..365 (default 30): how many times each Hub 2.0 funnel event
// happened (Get Listed clicks → signups → submissions; pricing views → paid upgrades).
export async function GET(req: NextRequest) {
  const denied = await hubAdminGate(req);
  if (denied) return denied;
  const n = Number(req.nextUrl.searchParams.get("days"));
  const days = Number.isInteger(n) && n >= 1 && n <= 365 ? n : 30;
  const since = new Date(Date.now() - days * 864e5).toISOString();
  const { data, error } = await modulesServiceClient().rpc("vw_hub_event_totals", { p_since: since, p_workspace: null });
  if (error) return bad("Couldn't load the funnel.", 500);
  const got = new Map(((data ?? []) as { event: string; n: number | string }[]).map((r) => [r.event, Number(r.n)]));
  return ok({ days, since, tracking_since: TRACKING_START_MONTH, events: Object.fromEntries(FUNNEL_EVENTS.map((e) => [e, got.get(e) ?? 0])) });
}

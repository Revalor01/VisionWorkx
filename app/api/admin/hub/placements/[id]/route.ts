import type { NextRequest } from "next/server";
import { modulesServiceClient } from "@/lib/modules/supabase";
import { bad, hubAdminGate, ok } from "@/lib/hub/adminServer";

// Hub admin API — see HUB_ADMIN_API.md.
// PATCH /api/admin/hub/placements/<id>  { end: true } ends it now, or { ends_at: <ISO> } moves the end.
// Placements are never deleted, so the history stays for billing and reports.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await hubAdminGate(req);
  if (denied) return denied;
  const id = (await params).id;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return bad("No placement with that id.", 404);
  let b: { end?: unknown; ends_at?: unknown };
  try {
    b = await req.json();
  } catch {
    return bad("Invalid JSON");
  }
  const db = modulesServiceClient();
  const { data: cur } = await db.from("vw_hub_placements").select("starts_at, ends_at").eq("id", id).maybeSingle();
  if (!cur) return bad("No placement with that id.", 404);
  const now = new Date().toISOString();
  if (cur.ends_at <= now) return bad("That placement has already ended. Create a new one instead.", 409);
  let ends_at: string;
  let starts_at: string | undefined;
  if (b.end === true) {
    ends_at = now;
    // Not started yet: pull the start just before now so it never shows.
    if (cur.starts_at >= now) starts_at = new Date(Date.parse(now) - 1000).toISOString();
  } else if (typeof b.ends_at === "string" && Number.isFinite(Date.parse(b.ends_at))) {
    ends_at = new Date(Date.parse(b.ends_at)).toISOString();
    if (ends_at <= cur.starts_at) return bad("ends_at must be after starts_at.");
    if (Date.parse(ends_at) - Date.parse(cur.starts_at) > 366 * 864e5) return bad("A placement can run 366 days at most.");
  } else return bad('Send { "end": true } or { "ends_at": "<ISO 8601>" }.');
  const { data, error } = await db.from("vw_hub_placements").update(starts_at ? { starts_at, ends_at } : { ends_at }).eq("id", id).select("id, type, starts_at, ends_at").single();
  if (error || !data) return bad("Couldn't update the placement.", 500);
  return ok({ placement: { ...data, live: data.starts_at <= now && now < data.ends_at } });
}

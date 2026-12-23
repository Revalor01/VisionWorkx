import "server-only";
// Records Revalor Hub usage events (service role). Best effort: a failed write is logged
// and ignored, so tracking can never break a signup, a payment or a page.

import { modulesConfigured, modulesServiceClient } from "@/lib/modules/supabase";
import type { HubEvent } from "./events";

export async function recordHubEvent(event: HubEvent, opts: { workspaceId?: string | null; source?: string | null } = {}): Promise<void> {
  if (!modulesConfigured()) return;
  try {
    const db = modulesServiceClient();
    if (opts.workspaceId) {
      // QA workspaces never count.
      const { data: ws } = await db.from("vw_workspaces").select("is_test").eq("id", opts.workspaceId).maybeSingle();
      if (ws?.is_test) return;
    }
    const { error } = await db.from("vw_hub_events").insert({ event, workspace_id: opts.workspaceId ?? null, source: opts.source ?? null });
    if (error) console.error("[hub/events]", event, error.code);
  } catch (err) {
    console.error("[hub/events]", event, err instanceof Error ? err.message : err);
  }
}

export interface ListingTotals {
  views: number;
  calls: number;
  directions: number;
  website: number;
}

/** One listing's counts over the last `days` days, or null if they can't be read. */
export async function listingTotals(workspaceId: string, days = 30): Promise<ListingTotals | null> {
  if (!modulesConfigured()) return null;
  const since = new Date(Date.now() - days * 864e5).toISOString();
  const { data, error } = await modulesServiceClient().rpc("vw_hub_event_totals", { p_since: since, p_workspace: workspaceId });
  if (error) return null;
  const n = new Map(((data ?? []) as { event: string; n: number | string }[]).map((r) => [r.event, Number(r.n)]));
  return { views: n.get("hub_profile_view") ?? 0, calls: n.get("hub_call_click") ?? 0, directions: n.get("hub_directions_click") ?? 0, website: n.get("hub_website_click") ?? 0 };
}

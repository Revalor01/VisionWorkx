import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireWorkspace } from "./workspace";
import { applyDemoView, computeAccess, DEMO_VIEW_COOKIE, isDemoWorkspace, parseDemoView, type AccessMap, type DemoView, type Feature } from "./entitlements";

/** The menu for a workspace: real entitlements, or the chosen demo view on the demo workspace. */
export async function loadAccess(
  supabase: SupabaseClient,
  workspace: { id: string; slug: string },
  role: "owner" | "staff",
): Promise<{ access: AccessMap; demo: DemoView | null; real: AccessMap }> {
  const [{ data: ws }, { count: bookingModules }, { count: anyModules }, { count: hubListings }] = await Promise.all([
    supabase.from("vw_workspaces").select("billing_status").eq("id", workspace.id).maybeSingle(),
    supabase.from("vw_modules").select("id", { count: "exact", head: true }).eq("workspace_id", workspace.id).eq("type", "booking"),
    supabase.from("vw_modules").select("id", { count: "exact", head: true }).eq("workspace_id", workspace.id),
    // Members can read their own listing (RLS), so this only finds one they're in.
    supabase.from("vw_hub_listings").select("workspace_id", { count: "exact", head: true }).eq("workspace_id", workspace.id),
  ]);
  const real = computeAccess({
    billingStatus: (ws as { billing_status?: string } | null)?.billing_status,
    inHub: (hubListings ?? 0) > 0,
    isOwner: role === "owner",
    hasBookingModule: (bookingModules ?? 0) > 0,
    hasAnyModule: (anyModules ?? 0) > 0,
  });
  if (!isDemoWorkspace(workspace.slug) || role !== "owner") return { access: real, demo: null, real };
  const demo = parseDemoView((await cookies()).get(DEMO_VIEW_COOKIE)?.value);
  return { access: applyDemoView(demo), demo, real };
}

/**
 * requireWorkspace plus a page guard: a feature the workspace hasn't paid for sends
 * the visitor to its upgrade page (or to the Hub page, for a Hub-only customer's landing).
 */
export async function requireFeature(slug: string, feature: Feature) {
  const ctx = await requireWorkspace(slug);
  const { access } = await loadAccess(ctx.supabase, ctx.workspace, ctx.role);
  if (access[feature] === "locked") {
    redirect(feature === "submissions" && access.hub === "included" ? `/workspace/${slug}/hub` : `/workspace/${slug}/upgrade/${feature}`);
  }
  return ctx;
}

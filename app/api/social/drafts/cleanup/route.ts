import { NextRequest, NextResponse } from "next/server";
import { createServerClient, createServiceClient } from "@/lib/supabase";
import { isAdmin } from "@/lib/social/authGuard";
import { cleanableIds } from "@/lib/social/draftCleanup";

type Service = ReturnType<typeof createServiceClient>;

async function campaignPostIds(service: Service): Promise<Set<string>> {
  const { data, error } = (await service
    .from("renaissance_assets" as never)
    .select("handoff_id")
    .eq("handoff_table", "social_content")
    .not("handoff_id", "is", null)) as unknown as { data: { handoff_id: string }[] | null; error: { message: string } | null };
  if (error) throw new Error(`Couldn't read Renaissance posts: ${error.message}`);
  return new Set((data ?? []).map((a) => a.handoff_id));
}

async function owner() {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return isAdmin(user);
}

// GET: list the old drafts that could be cleared (nothing is changed).
export async function GET() {
  if (!(await owner())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const service = createServiceClient();
  try {
    const skip = await campaignPostIds(service);
    const { data, error } = await service
      .from("social_content")
      .select("id, brand_id, platform, status, hook, caption, scheduled_at, created_at, month_plan_id")
      .eq("status", "draft")
      .is("month_plan_id", null)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return NextResponse.json({ drafts: cleanableIds(data ?? [], skip) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 });
  }
}

// POST {ids}: delete the chosen drafts. Every id is re-checked here, so a plan draft, campaign post or
// already-approved post can never be deleted even if it is sent in.
export async function POST(req: NextRequest) {
  if (!(await owner())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { ids?: unknown } | null;
  const ids = Array.isArray(body?.ids) ? body.ids.filter((x): x is string => typeof x === "string") : [];
  if (!ids.length) return NextResponse.json({ error: "Nothing chosen." }, { status: 400 });
  if (ids.length > 500) return NextResponse.json({ error: "Too many at once (500 max)." }, { status: 400 });

  const service = createServiceClient();
  try {
    const skip = await campaignPostIds(service);
    const { data, error } = await service.from("social_content").select("id, status, month_plan_id").in("id", ids);
    if (error) throw new Error(error.message);
    const safe = cleanableIds(data ?? [], skip).map((r) => r.id);
    if (safe.length) {
      const { error: delErr } = await service.from("social_content").delete().in("id", safe).eq("status", "draft").is("month_plan_id", null);
      if (delErr) throw new Error(delErr.message);
    }
    return NextResponse.json({ ok: true, deleted: safe.length, kept: ids.length - safe.length });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { createServerClient, createServiceClient } from "@/lib/supabase";
import { isAdminOrEditor } from "@/lib/social/authGuard";
import { buildPlanWeek } from "@/lib/social/monthPlanBuild";

export const runtime = "nodejs";
export const maxDuration = 120;

// Writes ONE week of a saved plan as scheduled drafts. The Plan tab calls this week by week (with progress)
// so each request stays well inside the time limit. Never deletes or publishes anything.
export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!(await isAdminOrEditor(user))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: { week?: number };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const week = Number(body.week);
  if (!Number.isInteger(week) || week < 0 || week > 5) return NextResponse.json({ error: "Invalid week" }, { status: 400 });

  const service = createServiceClient();
  const { data: plan } = await service.from("social_month_plans").select("*").eq("id", params.id).maybeSingle();
  if (!plan) return NextResponse.json({ error: "Plan not found" }, { status: 404 });

  try {
    return NextResponse.json({ result: await buildPlanWeek(service, plan, week) });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}

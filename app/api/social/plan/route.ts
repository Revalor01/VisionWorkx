import { NextRequest, NextResponse } from "next/server";
import { createServerClient, createServiceClient } from "@/lib/supabase";
import { isAdminOrEditor } from "@/lib/social/authGuard";
import { configProblem, monthWeeks, parseMonth } from "@/lib/social/monthPlan";
import { loadPlannerContext, normalizeForContext } from "@/lib/social/monthPlanBuild";

// Save (create or replace) the monthly plan for Revalor LLC. The plan only holds the owner's choices;
// posts are written week by week by POST /api/social/plan/[id]/build.
export async function PUT(req: NextRequest) {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!(await isAdminOrEditor(user))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: { month?: string; config?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const month = body.month ?? "";
  if (!parseMonth(month)) return NextResponse.json({ error: "Pick a month." }, { status: 400 });
  const thisMonth = new Date().toISOString().slice(0, 7);
  if (month < thisMonth) return NextResponse.json({ error: "That month is already over." }, { status: 400 });

  const service = createServiceClient();
  let ctx;
  try {
    ctx = await loadPlannerContext(service);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 503 });
  }
  if (!ctx) return NextResponse.json({ error: "The Revalor LLC brand wasn't found." }, { status: 404 });

  const { config, droppedProducts } = normalizeForContext(body.config, ctx);
  const problem = configProblem(config);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });

  const { data: plan, error } = await service
    .from("social_month_plans")
    .upsert({ brand_id: ctx.brand.id, month, config: config as unknown as Record<string, unknown>, updated_at: new Date().toISOString() }, { onConflict: "brand_id,month" })
    .select("*")
    .single();
  if (error || !plan) return NextResponse.json({ error: error?.message ?? "Couldn't save the plan." }, { status: 500 });

  return NextResponse.json({ plan, weeks: monthWeeks(month).length, droppedProducts });
}

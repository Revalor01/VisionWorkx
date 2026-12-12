import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient, createServiceClient } from "@/lib/supabase";
import { ADMIN_EMAIL, isAdmin, isAdminOrEditor } from "@/lib/social/authGuard";
import { ADMIN_SSO_COOKIE, verifySessionCookie } from "@/lib/adminSso";
import { buildLog, type LogRow } from "@/lib/social/postingLog";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const COLS = "id, brand_id, platform, status, hook, caption, posted_at, updated_at, failure_reason";

export async function GET(req: NextRequest) {
  const supabase = await createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  const cookieStore = await cookies();
  const isSso = verifySessionCookie(cookieStore.get(ADMIN_SSO_COOKIE)?.value, ADMIN_EMAIL);
  if (!(isSso || isAdmin(user) || (await isAdminOrEditor(user)))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const service = createServiceClient();
  const daysParam = Number(req.nextUrl.searchParams.get("days"));
  const days = [7, 30, 90].includes(daysParam) ? daysParam : 30;
  const brandId = req.nextUrl.searchParams.get("brandId") || null;
  const since = new Date(Date.now() - days * 864e5).toISOString();

  let posted = service.from("social_content").select(COLS).eq("status", "posted").gte("posted_at", since).order("posted_at", { ascending: false }).limit(300);
  let failed = service.from("social_content").select(COLS).eq("status", "failed").gte("updated_at", since).order("updated_at", { ascending: false }).limit(300);
  if (brandId) { posted = posted.eq("brand_id", brandId); failed = failed.eq("brand_id", brandId); }
  const [p, f] = await Promise.all([posted, failed]);
  if (p.error || f.error) return NextResponse.json({ error: (p.error ?? f.error)!.message }, { status: 500 });

  const entries = buildLog([...(p.data ?? []), ...(f.data ?? [])] as LogRow[], 300);
  return NextResponse.json({
    entries,
    counts: { posted: entries.filter((e) => e.outcome === "posted").length, failed: entries.filter((e) => e.outcome === "failed").length },
    fetchedAt: new Date().toISOString(),
  });
}

import { NextResponse, type NextRequest } from "next/server";
import { requireWorkspace } from "@/lib/modules/workspace";
import { DEMO_VIEW_COOKIE, FEATURES, isDemoWorkspace, parseDemoView, serializeDemoView, type Feature } from "@/lib/modules/entitlements";

// Sets the demo "View as" choice (a cookie; display only). Demo workspace + owner only.
export async function GET(req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const { role } = await requireWorkspace(slug);
  if (!isDemoWorkspace(slug) || role !== "owner") return new NextResponse("Not found", { status: 404 });

  const q = req.nextUrl.searchParams;
  const masked = q.getAll("hide").filter((f): f is Feature => (FEATURES as readonly string[]).includes(f));
  const view = q.get("view") === "custom" ? parseDemoView(`custom:${masked.join(".")}`) : parseDemoView(q.get("view"));
  const base = `/workspace/${slug}`;
  const next = q.get("next") ?? base;
  const safeNext = next === base || next.startsWith(`${base}/`) ? next : base; // never redirect off the workspace
  const res = NextResponse.redirect(new URL(safeNext, req.url));
  res.cookies.set(DEMO_VIEW_COOKIE, serializeDemoView(view), { path: `/workspace/${slug}`, httpOnly: true, sameSite: "lax", secure: true, maxAge: 60 * 60 * 24 * 30 });
  return res;
}

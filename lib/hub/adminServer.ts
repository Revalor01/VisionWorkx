import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { isOperator } from "@/lib/modules/adminGuard";
import { modulesConfigured } from "@/lib/modules/supabase";
import { hasAdminSecret } from "./admin";

/**
 * Gate for every /api/admin/hub route: revalor-admin's server with
 * `Authorization: Bearer <HUB_ADMIN_SECRET>`, or the Revalor operator signed in
 * (shared admin SSO cookie). Returns an error response, or null when allowed.
 */
export async function hubAdminGate(req: NextRequest): Promise<NextResponse | null> {
  const viaSecret = hasAdminSecret(req.headers.get("authorization"), process.env.HUB_ADMIN_SECRET);
  if (!viaSecret) {
    if (!(await isOperator())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    // Cookie (browser) path: changes must come from our own pages as JSON, so another
    // site — even one on a sibling subdomain — can't make the operator's browser send them.
    if (req.method !== "GET" && !sameOriginJson(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!modulesConfigured()) return NextResponse.json({ error: "Modules database isn't configured." }, { status: 503 });
  return null;
}

function sameOriginJson(req: NextRequest): boolean {
  const type = (req.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  const origin = req.headers.get("origin");
  return type === "application/json" && !!origin && origin === req.nextUrl.origin;
}

export const noStore = { headers: { "Cache-Control": "no-store" } };

export function bad(error: string, status = 400) {
  return NextResponse.json({ error }, { status, ...noStore });
}
export function ok(body: unknown, status = 200) {
  return NextResponse.json(body, { status, ...noStore });
}

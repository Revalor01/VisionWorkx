import type { NextRequest } from "next/server";
import { modulesServiceClient } from "@/lib/modules/supabase";
import { bad, hubAdminGate, ok } from "@/lib/hub/adminServer";
import { getTenant } from "@/lib/hub/adminData";
import { parseReviewAction } from "@/lib/hub/review";
import { reviewTenant } from "@/lib/hub/reviewServer";

// Hub admin API — see HUB_ADMIN_API.md.
// POST /api/admin/hub/tenants/<slug>/review  { action: "approve" } | { action: "send_back", note }
// approve: review_status approved + status active (live). send_back: needs_changes + note. Owners are emailed.

type Ctx = { params: Promise<{ slug: string }> };

export async function POST(req: NextRequest, { params }: Ctx) {
  const denied = await hubAdminGate(req);
  if (denied) return denied;
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return bad("Invalid JSON");
  }
  const a = parseReviewAction(raw);
  if (!a.ok) return bad(a.error);
  const t = await getTenant(modulesServiceClient(), (await params).slug);
  if (!t) return bad("No tenant with that slug.", 404);
  const r = await reviewTenant(t, a.value);
  if (!r.ok) return bad(r.error, r.status);
  return ok({ tenant: r.tenant, emailed: r.emailed });
}

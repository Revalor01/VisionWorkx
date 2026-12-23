import type { NextRequest } from "next/server";
import { modulesServiceClient } from "@/lib/modules/supabase";
import { bad, hubAdminGate, ok } from "@/lib/hub/adminServer";
import { getTenant } from "@/lib/hub/adminData";
import { parseUpgrade } from "@/lib/hub/upgrade";
import { createUpgrade } from "@/lib/hub/upgradeServer";

// Hub admin API — see HUB_ADMIN_API.md.
// POST /api/admin/hub/tenants/<slug>/upgrade-link  { plan: "page"|"plus"|"pro", billing?: "monthly"|"yearly" }
// Emails the listing's owner a payment link for that plan (approved at once). Paying raises THIS
// listing's tier; nothing changes and nothing is charged until they pay.
export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const denied = await hubAdminGate(req);
  if (denied) return denied;
  const p = parseUpgrade(await req.json().catch(() => null));
  if (!p.ok) return bad(p.error);
  const t = await getTenant(modulesServiceClient(), (await params).slug);
  if (!t) return bad("No tenant with that slug.", 404);
  const r = await createUpgrade({ workspaceId: t.workspace_id, plan: p.value.plan, billing: p.value.billing, by: "admin" });
  if (!r.ok) return bad(r.error, r.status);
  return ok({ signup_id: r.signupId, pay_url: r.payUrl, emailed: r.emailed }, 201);
}

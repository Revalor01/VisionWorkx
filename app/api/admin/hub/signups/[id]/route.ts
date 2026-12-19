import type { NextRequest } from "next/server";
import { bad, hubAdminGate, ok } from "@/lib/hub/adminServer";
import { approveSignup, declineSignup, getSignup, startBuild } from "@/lib/hub/signupServer";

// PATCH /api/admin/hub/signups/<id>  { action: "approve" | "decline" | "start_build" }
//  approve      emails the customer their payment link (and returns it)
//  start_build  stamps build_started_at: after this the 48-hour refund no longer applies
const ID_RE = /^[0-9a-f-]{36}$/;

export async function PATCH(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const denied = await hubAdminGate(req);
  if (denied) return denied;
  const { id } = await props.params;
  if (!ID_RE.test(id)) return bad("No such signup.", 404);
  let body: { action?: unknown };
  try {
    body = await req.json();
  } catch {
    return bad("Invalid JSON");
  }
  if (body.action === "approve") {
    const r = await approveSignup(id);
    return r.ok ? ok({ ok: true, pay_url: r.payUrl, emailed: r.emailed }) : bad(r.error, r.status);
  }
  if (body.action === "decline") {
    if (!(await getSignup(id))) return bad("No such signup.", 404);
    return (await declineSignup(id)) ? ok({ ok: true }) : bad("Couldn't save that.", 500);
  }
  if (body.action === "start_build") {
    const r = await startBuild(id);
    return r.ok ? ok({ ok: true, build_started_at: r.at }) : bad(r.error, r.status);
  }
  return bad('action must be "approve", "decline" or "start_build".');
}

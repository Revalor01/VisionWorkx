import { NextRequest, NextResponse } from "next/server";
import { requireOwner } from "@/lib/modules/ownerApi";
import { cancelSignup, getSignupForWorkspace, previewCancel } from "@/lib/hub/signupServer";

// Hub plan for the signed-in workspace owner.
//   GET  -> what cancelling would do right now (amount, end date)
//   POST { expectedCharge } -> cancel. expectedCharge is the dollar amount the page showed; if it has
//   changed since, nothing happens and the new figure is returned to confirm again.
const noStore = { headers: { "Cache-Control": "no-store" } };

export async function GET(_req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const auth = await requireOwner((await props.params).slug);
  if ("error" in auth) return auth.error;
  const s = await getSignupForWorkspace(auth.workspace.id);
  if (!s) return NextResponse.json({ error: "No Hub plan on this workspace." }, { status: 404, ...noStore });
  const o = previewCancel(s);
  return NextResponse.json(
    { status: s.status, tier: s.tier, billing: s.billing, endsAt: s.ends_at, cancel: o && { kind: o.kind, charge: o.kind === "minimum_term" ? o.charge : 0, endsAt: o.endsAt, message: o.message } },
    noStore,
  );
}

export async function POST(req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const auth = await requireOwner((await props.params).slug);
  if ("error" in auth) return auth.error;
  const origin = req.headers.get("origin");
  if (origin && origin !== req.nextUrl.origin) return NextResponse.json({ error: "Forbidden" }, { status: 403, ...noStore });
  let body: { expectedCharge?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400, ...noStore });
  }
  if (typeof body.expectedCharge !== "number" || !Number.isFinite(body.expectedCharge)) {
    return NextResponse.json({ error: "Please confirm the amount shown." }, { status: 400, ...noStore });
  }
  const s = await getSignupForWorkspace(auth.workspace.id);
  if (!s) return NextResponse.json({ error: "No Hub plan on this workspace." }, { status: 404, ...noStore });
  const r = await cancelSignup(s.id, body.expectedCharge);
  if (!r.ok) {
    const changed = r.changedOutcome ? { charge: r.changedOutcome.kind === "minimum_term" ? r.changedOutcome.charge : 0, message: r.changedOutcome.message } : null;
    return NextResponse.json({ error: r.error, changed }, { status: changed ? 409 : 400, ...noStore });
  }
  return NextResponse.json({ ok: true, kind: r.outcome.kind, endsAt: r.outcome.endsAt, message: r.outcome.message, manualRefundNeeded: !!r.manualRefundNeeded }, noStore);
}

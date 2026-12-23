import { NextRequest, NextResponse } from "next/server";
import { requireOwner } from "@/lib/modules/ownerApi";
import { parseUpgrade } from "@/lib/hub/upgrade";
import { createUpgrade } from "@/lib/hub/upgradeServer";

// Owner asks to upgrade their Hub listing to a paid plan. Nothing is charged here: Revalor
// approves it, then the owner gets a payment link, reviews the Terms and pays on Stripe.
export async function POST(req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const origin = req.headers.get("origin");
  if (origin && origin !== req.nextUrl.origin) return NextResponse.json({ error: "Bad origin" }, { status: 403 });
  const auth = await requireOwner((await props.params).slug);
  if ("error" in auth) return auth.error;
  const p = parseUpgrade(await req.json().catch(() => null));
  if (!p.ok) return NextResponse.json({ error: p.error }, { status: 400 });
  const r = await createUpgrade({ workspaceId: auth.workspace.id, plan: p.value.plan, billing: p.value.billing, by: "owner", ownerEmail: auth.user.email ?? undefined });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true });
}

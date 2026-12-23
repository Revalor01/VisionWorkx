import "server-only";
// Paid upgrades of an EXISTING Hub listing. Owner "Upgrade" (request; Revalor approves, then the
// owner gets the payment link) and admin "Send upgrade payment link" (approved straight away).
// Either way the customer reviews the Terms and pays on the existing /pay/<token> page; nothing
// is charged until then. On payment the webhook raises THIS listing's tier (signupServer).

import { modulesServiceClient } from "@/lib/modules/supabase";
import { isQaEmail } from "@/lib/modules/testWorkspaces";
import { membersByWorkspace } from "./adminData";
import { planById, type Billing, type PlanId } from "./getListed";
import { sendHubMail, TEAM_EMAIL } from "./mail";
import { approveSignup, SIGNUP_COLUMNS, type SignupRow } from "./signupServer";
import { recordHubEvent } from "./eventsServer";
import { isStepUp, OPEN_SIGNUP } from "./upgrade";
import type { HubTier } from "./types";

export type UpgradeResult =
  | { ok: true; signupId: string; payUrl?: string; emailed?: boolean }
  | { ok: false; error: string; status: number };

/** The newest paid signup tied to this listing that is still under way, if any. */
export async function openSignupFor(workspaceId: string): Promise<Pick<SignupRow, "id" | "status" | "tier" | "billing" | "kind" | "approved_at"> | null> {
  const { data } = await modulesServiceClient()
    .from("vw_hub_signups")
    .select("id, status, tier, billing, kind, approved_at")
    .eq("workspace_id", workspaceId)
    .in("status", OPEN_SIGNUP as string[])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as Pick<SignupRow, "id" | "status" | "tier" | "billing" | "kind" | "approved_at"> | null) ?? null;
}

export async function createUpgrade(p: { workspaceId: string; plan: PlanId; billing: Billing; by: "owner" | "admin"; ownerEmail?: string }): Promise<UpgradeResult> {
  const db = modulesServiceClient();
  const { data: l } = await db.from("vw_hub_listings").select("business_name, phone, tier, slug").eq("workspace_id", p.workspaceId).maybeSingle();
  if (!l) return { ok: false, error: "This workspace isn't in the Hub.", status: 404 };
  if (!isStepUp(l.tier as HubTier, p.plan)) return { ok: false, error: "That plan isn't an upgrade from the current one.", status: 400 };
  const open = await openSignupFor(p.workspaceId);
  if (open) {
    const what = open.status === "active" || open.status === "canceling" ? "already has a paid plan; changing plans is done by Revalor" : "already has an upgrade waiting for payment";
    return { ok: false, error: `This listing ${what}.`, status: 409 };
  }

  // Bill the owner: the owner who asked, or (admin) the first owner on the workspace.
  let email = p.ownerEmail ?? null;
  if (!email) email = ((await membersByWorkspace(db, [p.workspaceId])).get(p.workspaceId) ?? []).find((m) => m.role === "owner" && m.email)?.email ?? null;
  if (!email) return { ok: false, error: "This listing has no owner login to send the payment link to.", status: 409 };

  const { data: row, error } = await db
    .from("vw_hub_signups")
    .insert({ kind: "upgrade", workspace_id: p.workspaceId, name: l.business_name, business: l.business_name, email, phone: l.phone, tier: p.plan, billing: p.billing, addon: "none" })
    .select(SIGNUP_COLUMNS)
    .single();
  if (error || !row) return error?.code === "23505" ? { ok: false, error: "An upgrade is already waiting for payment.", status: 409 } : { ok: false, error: "Couldn't start the upgrade.", status: 500 };
  const s = row as unknown as SignupRow;
  if (!isQaEmail(email)) await recordHubEvent("hub_upgrade_started", { workspaceId: p.workspaceId, source: p.by === "owner" ? "owner" : "admin" });

  if (p.by === "admin") {
    const a = await approveSignup(s.id); // emails the payment link
    if (!a.ok) return a;
    return { ok: true, signupId: s.id, payUrl: a.payUrl, emailed: a.emailed };
  }
  const plan = planById(p.plan)!;
  if (!isQaEmail(email)) await sendHubMail({
    to: TEAM_EMAIL,
    replyTo: email,
    subject: `Hub upgrade request: ${l.business_name} → ${plan.name}`,
    text: [
      `${l.business_name} (${email}) asked to upgrade their Hub listing to ${plan.name}, billed ${p.billing}.`, "",
      `Listing: ${l.slug}`, `Signup id: ${s.id}`, "",
      "Approve it in the Hub admin (Signups) to email them the payment link. Paying raises their existing listing's plan.",
    ].join("\n") + "\n",
  });
  return { ok: true, signupId: s.id };
}

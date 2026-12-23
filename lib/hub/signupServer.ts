import "server-only";
import { randomBytes } from "crypto";
import type Stripe from "stripe";
import type { SupabaseClient } from "@supabase/supabase-js";
import { stripe } from "@/lib/modules/billing";
import { modulesServiceClient } from "@/lib/modules/supabase";
import { parseCreate } from "./admin";
import { createTenant } from "./adminServer";
import { planById, usd, type Billing, type PlanId } from "./getListed";
import { hubUrl } from "./host";
import { sendHubMail, TEAM_EMAIL } from "./mail";
import { recordHubEvent } from "./eventsServer";
import { cancelOutcome, cancellationEmail, checkoutConfigured, dollarsToCents, hubPriceId, setupPriceId, type CancelOutcome } from "./subscription";
import { CURRENT_TERMS_VERSION } from "./legal";
import { orderFacts, orderSummary } from "./terms";

// Paid Hub signups: enquiry -> approved (payment link) -> active (Stripe Checkout) -> cancelled.
// Table: vw_hub_signups (modules project). Server only.

export type SignupStatus = "enquiry" | "approved" | "active" | "canceling" | "ended" | "refunded" | "declined";

export interface SignupRow {
  id: string;
  created_at: string;
  name: string;
  business: string;
  email: string;
  phone: string | null;
  tier: PlanId;
  billing: Billing;
  addon: string;
  acceptance_id: string | null;
  status: SignupStatus;
  pay_token: string | null;
  approved_at: string | null;
  workspace_id: string | null;
  /** new = a new customer (paying creates the listing); upgrade = raises an existing listing's tier. */
  kind: "new" | "upgrade";
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  signup_at: string | null;
  build_started_at: string | null;
  minimum_term_ends: string | null;
  cancel_requested_at: string | null;
  ends_at: string | null;
  charge_log: ChargeLogEntry[];
}
export interface ChargeLogEntry { at: string; type: "refund" | "refund_failed" | "minimum_term_charge"; amount_cents: number; stripe_id?: string; note?: string }

export const SIGNUP_COLUMNS = "id, created_at, kind, name, business, email, phone, tier, billing, addon, acceptance_id, status, pay_token, approved_at, workspace_id, stripe_customer_id, stripe_subscription_id, signup_at, build_started_at, minimum_term_ends, cancel_requested_at, ends_at, charge_log";

const db = () => modulesServiceClient();

export async function createSignup(p: { name: string; business: string; email: string; phone: string; tier: PlanId; billing: Billing; addon: string; ready: string[]; acceptanceId: string }): Promise<string> {
  const { data, error } = await db()
    .from("vw_hub_signups")
    .insert({ name: p.name, business: p.business, email: p.email, phone: p.phone || null, tier: p.tier, billing: p.billing, addon: p.addon, checklist_ready: p.ready, acceptance_id: p.acceptanceId })
    .select("id")
    .single();
  if (error || !data) throw new Error(`signup not saved: ${error?.message ?? "no row"}`);
  return data.id as string;
}

export async function getSignup(id: string): Promise<SignupRow | null> {
  const { data } = await db().from("vw_hub_signups").select(SIGNUP_COLUMNS).eq("id", id).maybeSingle();
  return (data as SignupRow | null) ?? null;
}
export async function getSignupByToken(token: string): Promise<SignupRow | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const { data } = await db().from("vw_hub_signups").select(SIGNUP_COLUMNS).eq("pay_token", token).maybeSingle();
  return (data as SignupRow | null) ?? null;
}
export async function getSignupForWorkspace(workspaceId: string): Promise<SignupRow | null> {
  const { data } = await db().from("vw_hub_signups").select(SIGNUP_COLUMNS).eq("workspace_id", workspaceId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  return (data as SignupRow | null) ?? null;
}

export const payUrl = (token: string) => hubUrl(`/pay/${token}`);

/** Revalor approves an enquiry: makes (or reuses) the payment link and emails it. */
export async function approveSignup(id: string): Promise<{ ok: true; payUrl: string; emailed: boolean } | { ok: false; error: string; status: number }> {
  const s = await getSignup(id);
  if (!s) return { ok: false, error: "No such signup.", status: 404 };
  if (s.tier === "listing") return { ok: false, error: "Hub Listing is free: there is nothing to pay. Create the tenant instead.", status: 400 };
  if (s.status !== "enquiry" && s.status !== "approved") return { ok: false, error: `This signup is already ${s.status}.`, status: 409 };
  const token = s.pay_token ?? randomBytes(24).toString("base64url");
  const { error } = await db().from("vw_hub_signups").update({ status: "approved", pay_token: token, approved_at: new Date().toISOString() }).eq("id", id).in("status", ["enquiry", "approved"]);
  if (error) return { ok: false, error: "Couldn't save the approval.", status: 500 };
  const plan = planById(s.tier)!;
  const url = payUrl(token);
  const emailed = await sendHubMail({
    to: s.email,
    subject: `You’re approved for ${plan.name}: complete your signup`,
    text: [
      `Hi ${s.name},`,
      "",
      `Good news: we’re ready to build your ${plan.name} for ${s.business}.`,
      "",
      "To get started, review the plan and the Terms, then pay securely through Stripe:",
      url,
      "",
      "Nothing is charged until you complete that page. Questions? Reply to this email.",
      "",
      "Revalor LLC",
    ].join("\n"),
  });
  return { ok: true, payUrl: url, emailed };
}

export async function declineSignup(id: string): Promise<boolean> {
  const { error } = await db().from("vw_hub_signups").update({ status: "declined" }).eq("id", id).in("status", ["enquiry", "approved"]);
  return !error;
}

/** "Start build": the moment after which the 48-hour refund no longer applies. */
export async function startBuild(id: string): Promise<{ ok: true; at: string } | { ok: false; error: string; status: number }> {
  const s = await getSignup(id);
  if (!s) return { ok: false, error: "No such signup.", status: 404 };
  if (s.status !== "active") return { ok: false, error: "Only an active (paid) signup can start its build.", status: 409 };
  if (s.build_started_at) return { ok: true, at: s.build_started_at };
  const at = new Date().toISOString();
  const { error } = await db().from("vw_hub_signups").update({ build_started_at: at }).eq("id", id).is("build_started_at", null);
  if (error) return { ok: false, error: "Couldn't save that.", status: 500 };
  return { ok: true, at };
}

/** Stripe Checkout for an approved signup. Returns the hosted-page URL. */
export async function createCheckout(s: SignupRow): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  if (s.status !== "approved" || !s.pay_token) return { ok: false, error: "This payment link isn’t active." };
  if (!checkoutConfigured(s.tier, s.billing)) return { ok: false, error: "Online payment isn’t switched on yet. We’ll be in touch to finish your signup." };
  const plan = planById(s.tier)!;
  const lines: Stripe.Checkout.SessionCreateParams.LineItem[] = [{ price: hubPriceId(s.tier, s.billing)!, quantity: 1 }];
  if (s.billing === "monthly" && plan.setup > 0) lines.push({ price: setupPriceId()!, quantity: 1 });
  const session = await stripe().checkout.sessions.create({
    mode: "subscription",
    customer_email: s.email,
    line_items: lines,
    client_reference_id: s.id,
    metadata: { vw_hub_signup_id: s.id },
    subscription_data: { metadata: { vw_hub_signup_id: s.id } },
    success_url: `${payUrl(s.pay_token)}?paid=1`,
    cancel_url: payUrl(s.pay_token),
  });
  if (!session.url) return { ok: false, error: "Couldn’t start checkout. Please try again." };
  return { ok: true, url: session.url };
}

const HUB_TIER = { listing: "listing", page: "microsite", plus: "microsite", pro: "pro" } as const;

/** Webhook: a Hub Checkout was paid. Idempotent: safe to run again for the same session. */
export async function completeHubCheckout(session: Stripe.Checkout.Session): Promise<void> {
  const id = session.metadata?.vw_hub_signup_id;
  if (!id || typeof session.subscription !== "string") return;
  if (session.payment_status === "unpaid") return; // activate only once the money is in
  const s = await getSignup(id);
  if (!s) throw new Error(`hub signup ${id} not found`);
  const sub = await stripe().subscriptions.retrieve(session.subscription);
  const signupAt = new Date(sub.start_date * 1000);

  if (s.status === "approved" || s.status === "enquiry") {
    const plan = planById(s.tier)!;
    const f = orderFacts(plan, s.billing, signupAt);
    const { error } = await db().from("vw_hub_signups").update({
      status: "active",
      stripe_customer_id: typeof sub.customer === "string" ? sub.customer : sub.customer.id,
      stripe_subscription_id: sub.id,
      signup_at: signupAt.toISOString(),
      minimum_term_ends: f.minimumTermEnds,
    }).eq("id", id);
    if (error) throw new Error(`hub signup ${id} not updated: ${error.message}`);
    s.status = "active";
    await recordHubEvent("hub_upgrade_completed", { workspaceId: s.kind === "upgrade" ? s.workspace_id ?? undefined : undefined, source: s.tier });
    const summary = orderSummary(plan, f);
    await sendHubMail({
      to: s.email,
      subject: `Payment received: your ${plan.name} plan`,
      text: [
        `Hi ${s.name},`, "", `Thanks, your payment went through and your ${plan.name} plan is active.`, "",
        ...summary.lines.map((l) => `${l.label}: ${l.value}`), "",
        ...(summary.renewal ? [summary.renewal, ""] : []), ...(summary.minimum ? [summary.minimum, ""] : []),
        `Terms you accepted (version ${CURRENT_TERMS_VERSION}): ${hubUrl(`/terms/${CURRENT_TERMS_VERSION}`)}`, "",
        s.kind === "upgrade"
          ? "Your existing listing has been moved to this plan. Sign in to your VisionWorkx workspace to use the new features; we’ll be in touch about your build."
          : "Next: you’ll get a separate email to set up your login. We’ll start your build and be in touch.",
        "", "Revalor LLC",
      ].join("\n"),
    });
  }

  if (!s.workspace_id) await createWorkspaceFor(s);
  else if (s.kind === "upgrade") await applyPaidTier(s);
}

/** An upgrade was paid: raise the existing listing to the plan's tier. */
async function applyPaidTier(s: SignupRow): Promise<void> {
  const { error } = await db().from("vw_hub_listings").update({ tier: HUB_TIER[s.tier] }).eq("workspace_id", s.workspace_id!);
  if (error) {
    console.error("[hub signup] couldn't apply the paid tier for", s.id, error.code);
    await sendHubMail({ to: TEAM_EMAIL, subject: `Hub upgrade needs manual setup: ${s.business}`, text: `${s.business} (${s.email}) paid for ${s.tier}, but their listing's tier couldn't be raised automatically. Signup id: ${s.id}. Set the tier in the Hub admin.\n` });
  }
}

/** A paid plan ended: an upgraded listing drops back to the free tier; a paid-only listing is hidden. */
export async function endPlanOnListing(client: SupabaseClient, s: Pick<SignupRow, "kind" | "workspace_id">): Promise<void> {
  if (!s.workspace_id) return;
  if (s.kind === "upgrade") await client.from("vw_hub_listings").update({ tier: "listing" }).eq("workspace_id", s.workspace_id);
  else await client.from("vw_hub_listings").update({ status: "paused" }).eq("workspace_id", s.workspace_id);
}

async function createWorkspaceFor(s: SignupRow): Promise<void> {
  const client = db();
  for (let attempt = 0; attempt < 3; attempt++) {
    const parsed = parseCreate({
      business_name: s.business,
      slug: attempt === 0 ? undefined : `${s.business.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40)}-${randomBytes(2).toString("hex")}`,
      tier: HUB_TIER[s.tier],
      owner_email: s.email,
      email: s.email,
      phone: s.phone ?? undefined,
    });
    if (!parsed.ok) break;
    const made = await createTenant(client, parsed.value, `${(process.env.NEXT_PUBLIC_APP_URL || "https://vision-workx.vercel.app").replace(/\/$/, "")}/workspace/auth/confirm`);
    if (made.ok) {
      await client.from("vw_hub_signups").update({ workspace_id: made.workspaceId }).eq("id", s.id);
      return;
    }
    if (made.status !== 409) break;
  }
  console.error("[hub signup] couldn't create the workspace for", s.id);
  await sendHubMail({ to: TEAM_EMAIL, subject: `Hub signup needs manual setup: ${s.business}`, text: `${s.business} (${s.email}) paid for ${s.tier}, but their workspace could not be created automatically. Signup id: ${s.id}. Create the tenant in the Hub admin and link it.\n` });
}

/** Webhook: keep our row in step with the Stripe subscription. */
export async function syncHubSubscription(sub: Stripe.Subscription): Promise<void> {
  const id = sub.metadata?.vw_hub_signup_id;
  if (!id) return;
  const s = await getSignup(id);
  if (!s) return;
  if (sub.status === "canceled") {
    if (s.status === "refunded" || s.status === "ended") return;
    await db().from("vw_hub_signups").update({ status: "ended", ends_at: s.ends_at ?? new Date().toISOString() }).eq("id", id);
    await endPlanOnListing(db(), s); // hidden, or back to the free tier for an upgrade
    return;
  }
  if (sub.cancel_at_period_end && s.status === "active") {
    const end = sub.items.data[0]?.current_period_end;
    await db().from("vw_hub_signups").update({ status: "canceling", ends_at: end ? new Date(end * 1000).toISOString() : s.ends_at }).eq("id", id);
  }
}

function factsOf(s: SignupRow) {
  return { tier: s.tier, billing: s.billing, signupAt: new Date(s.signup_at!), buildStartedAt: s.build_started_at ? new Date(s.build_started_at) : null };
}

export function previewCancel(s: SignupRow, now = new Date()): CancelOutcome | null {
  if (s.status !== "active" || !s.signup_at || s.tier === "listing") return null;
  return cancelOutcome(factsOf(s), now);
}

async function appendLog(client: SupabaseClient, s: SignupRow, e: ChargeLogEntry) {
  const log = [...(s.charge_log ?? []), e];
  s.charge_log = log;
  await client.from("vw_hub_signups").update({ charge_log: log }).eq("id", s.id);
}

export type CancelResult =
  | { ok: true; outcome: CancelOutcome; manualRefundNeeded?: boolean }
  | { ok: false; error: string; changedOutcome?: CancelOutcome };

/**
 * Cancels for the customer. `expectedCharge` is the dollar amount the page showed them: if what we'd charge
 * now is different (a refund window closed, a month rolled over) nothing happens and they must confirm again.
 */
export async function cancelSignup(signupId: string, expectedCharge: number, now = new Date()): Promise<CancelResult> {
  const client = db();
  const s = await getSignup(signupId);
  if (!s || s.status !== "active" || !s.signup_at || !s.stripe_subscription_id || !s.stripe_customer_id) return { ok: false, error: "There’s no active plan to cancel." };
  const outcome = cancelOutcome(factsOf(s), now);
  const charge = outcome.kind === "minimum_term" ? outcome.charge : 0;
  if (charge !== expectedCharge) return { ok: false, error: "The amount changed, so please review it and confirm again.", changedOutcome: outcome };

  // Claim the cancellation so a double click can't charge twice.
  const { data: claimed } = await client.from("vw_hub_signups").update({ cancel_requested_at: now.toISOString() }).eq("id", s.id).eq("status", "active").is("cancel_requested_at", null).select("id").maybeSingle();
  if (!claimed) return { ok: false, error: "A cancellation is already in progress." };
  const release = () => client.from("vw_hub_signups").update({ cancel_requested_at: null }).eq("id", s.id);
  const st = stripe();
  const plan = planById(s.tier)!;

  try {
    if (outcome.kind === "refund") {
      await st.subscriptions.cancel(s.stripe_subscription_id, { prorate: false, invoice_now: false });
      await client.from("vw_hub_signups").update({ status: "refunded", ends_at: now.toISOString() }).eq("id", s.id);
      await endPlanOnListing(client, s);
      let manual = false;
      try {
        const charges = await st.charges.list({ customer: s.stripe_customer_id, limit: 10 });
        const first = charges.data.filter((c) => c.paid && !c.refunded).sort((a, b) => a.created - b.created)[0];
        if (!first) throw new Error("no paid charge found");
        const refund = await st.refunds.create({ charge: first.id, amount: first.amount - first.amount_refunded, metadata: { vw_hub_signup_id: s.id } }, { idempotencyKey: `hub-refund-${s.id}` });
        await appendLog(client, s, { at: now.toISOString(), type: "refund", amount_cents: refund.amount, stripe_id: refund.id, note: "48-hour refund: setup fee and first payment" });
      } catch (err) {
        manual = true;
        const note = err instanceof Error ? err.message : "refund failed";
        await appendLog(client, s, { at: now.toISOString(), type: "refund_failed", amount_cents: dollarsToCents(outcome.refundTotal), note });
        await sendHubMail({ to: TEAM_EMAIL, subject: `ACTION: refund ${usd(outcome.refundTotal)} for ${s.business}`, text: `The plan was cancelled inside the 48-hour window but the automatic refund failed (${note}). Refund ${usd(outcome.refundTotal)} in Stripe for customer ${s.stripe_customer_id}. Signup ${s.id}.\n` });
      }
      await notifyCancelled(s, plan.name, outcome);
      return { ok: true, outcome, manualRefundNeeded: manual };
    }

    if (outcome.kind === "minimum_term") {
      const sub = await st.subscriptions.retrieve(s.stripe_subscription_id);
      const pm = typeof sub.default_payment_method === "string" ? sub.default_payment_method : sub.default_payment_method?.id;
      const cents = dollarsToCents(outcome.charge);
      await st.invoiceItems.create({ customer: s.stripe_customer_id, amount: cents, currency: "usd", description: `Remaining ${outcome.periodsOwed} month${outcome.periodsOwed === 1 ? "" : "s"} of 3-month minimum (${plan.name})`, metadata: { vw_hub_signup_id: s.id } }, { idempotencyKey: `hub-min-item-${s.id}` });
      const inv = await st.invoices.create({ customer: s.stripe_customer_id, collection_method: "charge_automatically", auto_advance: false, pending_invoice_items_behavior: "include", ...(pm ? { default_payment_method: pm } : {}), metadata: { vw_hub_signup_id: s.id } }, { idempotencyKey: `hub-min-inv-${s.id}` });
      const paid = await st.invoices.pay(inv.id!);
      if (paid.status !== "paid") throw new Error("payment not completed");
      await appendLog(client, s, { at: now.toISOString(), type: "minimum_term_charge", amount_cents: cents, stripe_id: inv.id!, note: `${outcome.periodsOwed} remaining month(s) of the minimum term` });
    }

    const updated = await st.subscriptions.update(s.stripe_subscription_id, { cancel_at_period_end: true });
    const end = updated.items.data[0]?.current_period_end;
    const endsAt = end ? new Date(end * 1000) : outcome.endsAt;
    await client.from("vw_hub_signups").update({ status: "canceling", ends_at: endsAt.toISOString() }).eq("id", s.id);
    const final = { ...outcome, endsAt } as CancelOutcome;
    await notifyCancelled(s, plan.name, final);
    return { ok: true, outcome: final };
  } catch (err) {
    console.error("[hub cancel]", err instanceof Error ? err.message : err);
    await release();
    return { ok: false, error: outcome.kind === "minimum_term" ? "We couldn’t charge your card for the remaining minimum term, so your plan was not cancelled. Please update your card or email info@revalorllc.com." : "We couldn’t cancel just now. Please try again or email info@revalorllc.com." };
  }
}

async function notifyCancelled(s: SignupRow, planName: string, outcome: CancelOutcome) {
  const mail = cancellationEmail({ name: s.name, planName, outcome });
  await sendHubMail({ to: s.email, ...mail });
  await sendHubMail({ to: TEAM_EMAIL, subject: `Hub cancellation: ${s.business} (${planName})`, text: `${s.business} (${s.email}) cancelled ${planName}. Outcome: ${outcome.kind}. ${outcome.message}\nSignup ${s.id}\n` });
}

// Hub subscription rules: which Stripe prices a plan uses, when a plan renews, and what cancelling does
// (48-hour refund, 3-month minimum-term charge, or a plain end at the period close). Pure functions,
// shared by the account page, the cancel API and the tests.
import { planById, planPrice, usd, type Billing, type PlanId } from "./getListed";
import { MIN_TERM_MONTHS, REFUND_WINDOW_HOURS, addMonths, longDate } from "./terms";

export type PaidTier = Exclude<PlanId, "listing">;

/** Stripe price ids come from env vars, so nothing sells until you create them (see docs/revalor-hub.md). */
export function priceEnvName(tier: PaidTier, billing: Billing): string {
  return `STRIPE_HUB_${tier.toUpperCase()}_${billing === "yearly" ? "YEARLY" : "MONTHLY"}_PRICE_ID`;
}
export const SETUP_PRICE_ENV = "STRIPE_HUB_SETUP_PRICE_ID";

export function hubPriceId(tier: PlanId, billing: Billing, env: Record<string, string | undefined> = process.env): string | null {
  if (tier === "listing") return null;
  return env[priceEnvName(tier, billing)]?.trim() || null;
}
export function setupPriceId(env: Record<string, string | undefined> = process.env): string | null {
  return env[SETUP_PRICE_ENV]?.trim() || null;
}
/** True when every price this order needs is configured. */
export function checkoutConfigured(tier: PlanId, billing: Billing, env: Record<string, string | undefined> = process.env): boolean {
  const plan = planById(tier);
  if (!plan || tier === "listing") return false;
  if (!hubPriceId(tier, billing, env)) return false;
  const needsSetup = billing === "monthly" && plan.setup > 0;
  return !needsSetup || !!setupPriceId(env);
}

export interface SubFacts {
  tier: PlanId;
  billing: Billing;
  signupAt: Date;
  buildStartedAt: Date | null;
}

/** End of the billing period the customer is in now. */
export function currentPeriodEnd(signupAt: Date, billing: Billing, now: Date): Date {
  const step = billing === "yearly" ? 12 : 1;
  let i = 1;
  while (addMonths(signupAt, step * i) <= now && i < 600) i++;
  return addMonths(signupAt, step * i);
}

export type CancelOutcome =
  | { kind: "refund"; refundSetup: number; refundFirstPayment: number; refundTotal: number; endsAt: Date; message: string }
  | { kind: "minimum_term"; charge: number; periodsOwed: number; endsAt: Date; message: string }
  | { kind: "period_end"; charge: 0; endsAt: Date; message: string };

/** What happens, in dollars and dates, if the customer cancels at `now`. */
export function cancelOutcome(s: SubFacts, now: Date): CancelOutcome {
  const plan = planById(s.tier);
  if (!plan || s.tier === "listing") throw new Error("Only paid plans can be cancelled here");
  const price = planPrice(plan, s.billing);
  const setupPaid = s.billing === "monthly" ? plan.setup : 0;

  const withinWindow = now.getTime() - s.signupAt.getTime() < REFUND_WINDOW_HOURS * 3600_000;
  if (withinWindow && !s.buildStartedAt) {
    const total = setupPaid + price;
    return {
      kind: "refund",
      refundSetup: setupPaid,
      refundFirstPayment: price,
      refundTotal: total,
      endsAt: now,
      message: `You’re inside the ${REFUND_WINDOW_HOURS}-hour window and your build hasn’t started, so we’ll refund ${usd(total)} (${setupPaid ? `${usd(setupPaid)} setup and ` : ""}your first payment) and end your plan now.`,
    };
  }

  const endsAt = currentPeriodEnd(s.signupAt, s.billing, now);
  if (s.billing === "monthly") {
    let elapsed = 0;
    for (let i = 1; i <= MIN_TERM_MONTHS; i++) if (addMonths(s.signupAt, i) <= now) elapsed++;
    const owed = Math.max(0, MIN_TERM_MONTHS - (elapsed + 1));
    if (elapsed < MIN_TERM_MONTHS && owed > 0) {
      const charge = owed * price;
      return {
        kind: "minimum_term",
        charge,
        periodsOwed: owed,
        endsAt,
        message: `Cancelling now will charge ${usd(charge)} for the rest of your ${MIN_TERM_MONTHS}-month minimum (${owed} more month${owed === 1 ? "" : "s"} at ${usd(price)}). Your plan then ends on ${longDate(endsAt)}.`,
      };
    }
  }
  return { kind: "period_end", charge: 0, endsAt, message: `Your plan will end on ${longDate(endsAt)}. You keep access until then and won’t be charged again.` };
}

export const dollarsToCents = (n: number) => Math.round(n * 100);

export function cancellationEmail(p: { name: string; planName: string; outcome: CancelOutcome }): { subject: string; text: string } {
  const o = p.outcome;
  const lines = [`Hi ${p.name},`, "", `We’ve cancelled your ${p.planName} plan.`, ""];
  if (o.kind === "refund") lines.push(`Refund: ${usd(o.refundTotal)} is on its way to your card (it can take 5–10 business days to show). Your plan has ended and your site will be unpublished.`);
  else if (o.kind === "minimum_term") lines.push(`Minimum term: we charged ${usd(o.charge)} to your card on file for the rest of your ${MIN_TERM_MONTHS}-month minimum.`, `Your plan ends on ${longDate(o.endsAt)}. You keep access until then and won’t be billed again.`);
  else lines.push(`Your plan ends on ${longDate(o.endsAt)}. You keep access until then and won’t be billed again.`);
  lines.push("", "After your plan ends we keep your content for 30 days. Email info@revalorllc.com in that time if you want a copy.", "", "Revalor LLC");
  return { subject: `Your ${p.planName} plan is cancelled`, text: lines.join("\n") + "\n" };
}

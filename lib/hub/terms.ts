// Clickwrap rules for Revalor Hub signup: the checkbox text, the order summary the customer sees,
// the minimum term and the 48-hour refund window. Pure functions, shared by the page, the server
// action and the tests, so the text a customer saw is the text that is stored.
import { planPrice, setupDue, usd, type Billing, type Plan, type PlanId } from "./getListed";
import { CURRENT_PRIVACY_VERSION, CURRENT_TERMS_VERSION } from "./legal";

/** Config values (also saved on every acceptance row). */
export const MIN_TERM_MONTHS = 3;
export const REFUND_WINDOW_HOURS = 48;

/** The label the customer sees, as plain text. The links are added around the named phrases. */
export const CHECKBOX_TEXT =
  "I have read and agree to the Terms of Service and Privacy Policy, including the automatic renewal, 3-month minimum term on monthly plans, no-refund policy (except a full refund if you cancel within 48 hours and before your build begins), and binding arbitration and class-action waiver. The Terms include our Prohibited Businesses Policy.";

/** For the free listing: nothing about renewal, minimum term or refunds applies. */
export const FREE_CHECKBOX_TEXT =
  "I have read and agree to the Terms of Service and Privacy Policy, including binding arbitration and class-action waiver. The Terms include our Prohibited Businesses Policy.";

/** The one-line summary shown under the plan prices. */
export function planTermsLine(billing: Billing): string {
  const terms = billing === "yearly"
    ? "Yearly plans: auto-renews each year, fees non-refundable."
    : "Monthly plans: 3-month minimum, auto-renews, fees non-refundable.";
  return `${terms} Cancel within 48 hours of signing up, before we build, for a full refund. Nothing charged today; you pay by emailed link before we build.`;
}

export function addMonths(d: Date, n: number): Date {
  const out = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1, d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()));
  const last = new Date(Date.UTC(out.getUTCFullYear(), out.getUTCMonth() + 1, 0)).getUTCDate();
  out.setUTCDate(Math.min(d.getUTCDate(), last));
  return out;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export function longDate(d: Date): string {
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}
export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export interface OrderFacts {
  tier: PlanId;
  billing: Billing;
  paid: boolean;
  price: number;
  setupFee: number;
  minimumTermMonths: number;
  /** ISO date (UTC), or null when no minimum term applies. */
  minimumTermEnds: string | null;
  /** The most the customer could owe if they cancel on day one of a minimum term. */
  minimumTermMax: number;
  refundWindowHours: number;
  /** ISO date of the first renewal, or null for the free plan. */
  renewsOn: string | null;
}

/** What the order summary shows, worked out from the plan and the signup moment. */
export function orderFacts(plan: Plan, billing: Billing, now: Date): OrderFacts {
  const bill: Billing = billing === "yearly" && plan.yearly !== null ? "yearly" : "monthly";
  const paid = plan.monthly > 0;
  const price = paid ? planPrice(plan, bill) : 0;
  const minimum = paid && bill === "monthly";
  return {
    tier: plan.id,
    billing: bill,
    paid,
    price,
    setupFee: setupDue(plan, bill),
    minimumTermMonths: minimum ? MIN_TERM_MONTHS : 0,
    minimumTermEnds: minimum ? isoDate(addMonths(now, MIN_TERM_MONTHS)) : null,
    minimumTermMax: minimum ? price * MIN_TERM_MONTHS : 0,
    refundWindowHours: REFUND_WINDOW_HOURS,
    renewsOn: paid ? isoDate(bill === "yearly" ? addMonths(now, 12) : addMonths(now, 1)) : null,
  };
}

export interface OrderSummary {
  lines: { label: string; value: string }[];
  renewal: string | null;
  /** Shown in bold. */
  minimum: string | null;
}

const parseIso = (s: string) => new Date(`${s}T00:00:00Z`);

export function orderSummary(plan: Plan, f: OrderFacts): OrderSummary {
  const per = f.billing === "yearly" ? "year" : "month";
  const lines = [
    { label: "Plan", value: plan.name },
    { label: "Billing", value: f.paid ? (f.billing === "yearly" ? "Yearly" : "Monthly") : "None" },
    { label: "Price", value: f.paid ? `${usd(f.price)} per ${per}` : "Free" },
  ];
  if (f.paid) lines.push({ label: "Setup fee", value: f.setupFee ? usd(f.setupFee) : plan.setup ? "Waived (yearly billing)" : "None" });
  if (f.renewsOn) lines.push({ label: "First renewal", value: longDate(parseIso(f.renewsOn)) });
  const renewal = f.paid
    ? `Your plan renews automatically every ${per} at ${usd(f.price)} until you cancel. You can cancel anytime in your account settings; cancellation takes effect at the end of the current billing period${f.billing === "monthly" ? ", and any 3-month minimum still applies" : ""}. Fees are non-refundable, except for a full refund if you cancel within ${f.refundWindowHours} hours and before your build begins.`
    : null;
  const minimum = f.minimumTermEnds
    ? `3-month minimum: if you cancel before ${longDate(parseIso(f.minimumTermEnds))}, you will owe the remaining months (up to ${usd(f.minimumTermMax)}).`
    : null;
  return { lines, renewal, minimum };
}

export type AcceptanceCheck = { ok: true } | { ok: false; error: string };

/** Server-side gate: the box was ticked and the customer saw the current versions. */
export function checkAcceptance(raw: unknown): AcceptanceCheck {
  const b = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (b.acceptedTerms !== true) return { ok: false, error: "Please agree to the Terms of Service and Privacy Policy to continue." };
  if (b.termsVersion !== CURRENT_TERMS_VERSION || b.privacyVersion !== CURRENT_PRIVACY_VERSION) {
    return { ok: false, error: "Our Terms were updated. Please reload this page, review them and agree again." };
  }
  return { ok: true };
}

/** Plain-text receipt emailed to the customer straight after they agree. */
export function confirmationEmail(p: { name: string; plan: Plan; facts: OrderFacts; acceptedAt: Date; termsUrl: string; privacyUrl: string; termsVersion: string }): { subject: string; text: string } {
  const s = orderSummary(p.plan, p.facts);
  const lines = [
    `Hi ${p.name},`,
    "",
    "Thanks for choosing Revalor Hub. This email is your record of what you agreed to.",
    "",
    `Agreed on: ${longDate(p.acceptedAt)} (UTC)`,
    ...s.lines.map((l) => `${l.label}: ${l.value}`),
    "",
    `Terms of Service you accepted (version ${p.termsVersion}): ${p.termsUrl}`,
    `Privacy Policy: ${p.privacyUrl}`,
    "",
  ];
  if (s.renewal) lines.push(s.renewal, "");
  if (s.minimum) lines.push(s.minimum, "");
  lines.push(
    "Refunds: fees are non-refundable, except for a full refund if you cancel within 48 hours and before your build begins.",
    "To cancel: email info@revalorllc.com. Cancellation takes effect at the end of your current billing period.",
    "",
    "No payment has been taken yet. We’ll email you within one business day to confirm your plan and collect your files.",
    "",
    "Revalor LLC",
  );
  return { subject: `Your Revalor Hub plan and the Terms you agreed to`, text: lines.join("\n") + "\n" };
}

import { randomBytes } from "node:crypto";
import type Stripe from "stripe";
import { expect, qa, test } from "../../lib/qa";
import { modulesAdmin, signIn, target } from "../../lib/modules";
import { deleteTestCustomer, hubPriceFor, stripeTest, stripeTestReady } from "../../lib/stripe";

// Revalor Hub paid signups against the Stripe SANDBOX (test mode): the checkout hand-off, the 48-hour
// refund and the 3-month minimum term. Preview deployments only, with Stripe's published test
// cards -- no real card and no live money, ever. Everything a test creates (Stripe customer,
// signup row, workspace, invited owner) is removed afterwards.
//
// Needs the same setup as billing.qa.ts (QA_TARGET_ENV=preview, STRIPE_TEST_SECRET_KEY, sandbox
// webhooks forwarded to the preview) plus the sandbox Hub prices (lookup keys hub_page_monthly,
// hub_setup_once ...) and STRIPE_HUB_* price IDs in the preview's env.

test.beforeEach(() => {
  const ready = stripeTestReady();
  test.skip(!ready.ok, ready.ok ? "" : ready.reason);
});

const DAY = 86_400_000;

interface SignupRow { id: string; status: string; workspace_id: string | null; stripe_customer_id: string | null; stripe_subscription_id: string | null; minimum_term_ends: string | null; ends_at: string | null; charge_log: { type: string; amount_cents: number }[] }
const COLS = "id, status, workspace_id, stripe_customer_id, stripe_subscription_id, minimum_term_ends, ends_at, charge_log";

async function addSignup(extra: Record<string, unknown> = {}): Promise<{ id: string; token: string; email: string }> {
  const tag = randomBytes(4).toString("hex");
  const email = `qa+hub${tag}@example.com`;
  const token = `qa-${randomBytes(18).toString("base64url")}`;
  const { data, error } = await modulesAdmin()
    .from("vw_hub_signups")
    .insert({ name: "QA Tester", business: `QA Hub Pay ${tag}`, email, tier: "page", billing: "monthly", status: "approved", pay_token: token, approved_at: new Date().toISOString(), ...extra })
    .select("id")
    .single();
  if (error || !data) throw new Error(`QA signup: ${error?.message}`);
  return { id: data.id as string, token, email };
}

async function signup(id: string): Promise<SignupRow> {
  const { data, error } = await modulesAdmin().from("vw_hub_signups").select(COLS).eq("id", id).single();
  if (error || !data) throw new Error(`signup ${id}: ${error?.message}`);
  return data as SignupRow;
}

/** Removes everything a test made: Stripe customer, workspace (and its invited owner), signup row. */
async function cleanup(id: string | null) {
  if (!id) return;
  const db = modulesAdmin();
  const s = await signup(id).catch(() => null);
  await deleteTestCustomer(s?.stripe_customer_id);
  if (s?.workspace_id) {
    const { data: members } = await db.from("vw_workspace_members").select("user_id").eq("workspace_id", s.workspace_id);
    await db.from("vw_workspaces").delete().eq("id", s.workspace_id).eq("is_test", true);
    for (const m of members ?? []) await db.auth.admin.deleteUser(m.user_id as string).catch(() => undefined);
  }
  await db.from("vw_hub_signups").delete().eq("id", id);
}

// Stripe's hosted checkout shows a human-verification challenge (hCaptcha) to automated browsers, so card
// entry can't be driven from CI and these tests don't try to get past it. They check what can be checked:
// the pay page hands off to Stripe Checkout for the right plan and price. Paying with 4242 (and the declined
// 4000 0000 0000 0002) is a manual check -- see docs/qa-suite.md. Activation after payment, the refund and
// the minimum-term charge are covered by the cancel tests below and by the Stripe webhook route.
qa(
  { id: "visionworkx/hub-pay/pay-page-opens-stripe-checkout", area: "Hub payments", title: "The pay page hands off to Stripe Checkout for the right plan and price", requires: ["stripe-test"] },
  async ({ page }) => {
    test.setTimeout(2 * 60_000);
    const s = await addSignup();
    try {
      await page.goto(`/hub/pay/${s.token}`);
      await expect(page.getByText("Online payment isn’t switched on yet.")).toHaveCount(0);
      await page.getByRole("checkbox").first().check();
      await page.getByRole("button", { name: "Continue to secure payment" }).click();
      await page.waitForURL(/checkout\.stripe\.com/, { timeout: 30_000 });
      await expect(page.getByText("Revalor Hub - Page").first()).toBeVisible({ timeout: 30_000 });
      await expect(page.getByText("$29.00").first()).toBeVisible();
      // Nothing is charged or activated by merely opening checkout.
      const r = await signup(s.id);
      expect(r.status).toBe("approved");
      expect(r.stripe_subscription_id).toBeNull();
    } finally {
      await cleanup(s.id);
    }
  },
);

/** An active Hub signup (Page monthly unless told otherwise) tied to the QA workspace, with a real sandbox subscription. */
async function activeSignup(workspaceId: string, paidDaysAgo: number, plan: { tier: string; billing: string; lookup: string } = { tier: "page", billing: "monthly", lookup: "hub_page_monthly" }) {
  const st = stripeTest();
  const created = await addSignup({ status: "active", workspace_id: workspaceId, tier: plan.tier, billing: plan.billing });
  const customer = await st.customers.create({ name: "QA Hub", email: created.email, metadata: { qa: "true", vw_hub_signup_id: created.id } });
  const pm = await st.paymentMethods.attach("pm_card_visa", { customer: customer.id });
  await st.customers.update(customer.id, { invoice_settings: { default_payment_method: pm.id } });
  const sub: Stripe.Subscription = await st.subscriptions.create({
    customer: customer.id,
    items: [{ price: await hubPriceFor(plan.lookup) }],
    metadata: { vw_hub_signup_id: created.id },
    default_payment_method: pm.id,
  });
  const paidAt = new Date(Date.now() - paidDaysAgo * DAY);
  await modulesAdmin().from("vw_hub_signups").update({
    stripe_customer_id: customer.id,
    stripe_subscription_id: sub.id,
    signup_at: paidAt.toISOString(),
    minimum_term_ends: plan.billing === "monthly" ? new Date(paidAt.getTime() + 90 * DAY).toISOString().slice(0, 10) : null,
  }).eq("id", created.id);
  return created;
}

qa(
  { id: "visionworkx/hub-pay/cancel-in-48h-refunds", area: "Hub payments", title: "Cancelling inside 48 hours with no build started refunds the payment in full", requires: ["stripe-test"] },
  async ({ page, context, qaWorkspace }) => {
    test.setTimeout(3 * 60_000);
    const s = await activeSignup(qaWorkspace.id, 0);
    await signIn(context, qaWorkspace.owner);
    const api = page.request;
    try {
      const preview = await (await api.get(`${target()}/api/workspace/${qaWorkspace.slug}/hub/plan`)).json();
      expect(preview.cancel.kind).toBe("refund");
      const res = await api.post(`${target()}/api/workspace/${qaWorkspace.slug}/hub/plan`, { data: { expectedCharge: 0 }, headers: { Origin: target() } });
      expect(res.status(), await res.text()).toBe(200);
      const r = await signup(s.id);
      expect(r.status).toBe("refunded");
      const refund = r.charge_log.find((e) => e.type === "refund");
      expect(refund, JSON.stringify(r.charge_log)).toBeTruthy();
      const sandbox = await stripeTest().refunds.list({ limit: 20 });
      expect(sandbox.data.some((x) => x.metadata?.vw_hub_signup_id === s.id)).toBe(true);
    } finally {
      await cleanup(s.id);
    }
  },
);

qa(
  { id: "visionworkx/hub-pay/cancel-in-term-charges-remainder", area: "Hub payments", title: "Cancelling a monthly plan inside the 3-month minimum charges the remaining months", requires: ["stripe-test"] },
  async ({ page, context, qaWorkspace }) => {
    test.setTimeout(3 * 60_000);
    const s = await activeSignup(qaWorkspace.id, 10); // past the 48-hour window, inside the minimum term
    await signIn(context, qaWorkspace.owner);
    const api = page.request;
    try {
      const preview = await (await api.get(`${target()}/api/workspace/${qaWorkspace.slug}/hub/plan`)).json();
      expect(preview.cancel.kind).toBe("minimum_term");
      expect(preview.cancel.charge).toBeGreaterThan(0);
      const res = await api.post(`${target()}/api/workspace/${qaWorkspace.slug}/hub/plan`, { data: { expectedCharge: preview.cancel.charge }, headers: { Origin: target() } });
      expect(res.status(), await res.text()).toBe(200);
      const r = await signup(s.id);
      const charge = r.charge_log.find((e) => e.type === "minimum_term_charge");
      expect(charge?.amount_cents).toBe(Math.round(preview.cancel.charge * 100));
    } finally {
      await cleanup(s.id);
    }
  },
);

qa(
  { id: "visionworkx/hub-pay/stale-amount-is-refused", area: "Hub payments", title: "Cancel refuses when the confirmed amount no longer matches", requires: ["stripe-test"] },
  async ({ page, context, qaWorkspace }) => {
    test.setTimeout(3 * 60_000);
    const s = await activeSignup(qaWorkspace.id, 10);
    await signIn(context, qaWorkspace.owner);
    const api = page.request;
    try {
      const res = await api.post(`${target()}/api/workspace/${qaWorkspace.slug}/hub/plan`, { data: { expectedCharge: 0 }, headers: { Origin: target() } });
      expect(res.status()).toBe(409);
      expect((await signup(s.id)).status).toBe("active");
    } finally {
      await cleanup(s.id);
    }
  },
);

// ---- Yearly plans: no setup fee, one up-front payment, and no minimum term to charge for ----

const PLUS_YEARLY = { tier: "plus", billing: "yearly", lookup: "hub_plus_yearly" };

qa(
  { id: "visionworkx/hub-pay/yearly-checkout-has-no-setup-fee", area: "Hub payments", title: "A yearly Plus signup goes to Stripe at $855 a year with the $199 setup fee waived", requires: ["stripe-test"] },
  async ({ page }) => {
    test.setTimeout(2 * 60_000);
    const s = await addSignup({ tier: "plus", billing: "yearly" });
    try {
      await page.goto(`/hub/pay/${s.token}`);
      await expect(page.getByText("Online payment isn’t switched on yet.")).toHaveCount(0);
      await page.getByRole("checkbox").first().check();
      await page.getByRole("button", { name: "Continue to secure payment" }).click();
      await page.waitForURL(/checkout\.stripe\.com/, { timeout: 30_000 });
      await expect(page.getByText("Revalor Hub - Plus").first()).toBeVisible({ timeout: 30_000 });
      await expect(page.getByText("$855.00").first()).toBeVisible();
      await expect(page.getByText(/per year|yearly/i).first()).toBeVisible();
      await expect(page.getByText("$199.00")).toHaveCount(0); // setup fee waived on yearly
      expect((await signup(s.id)).status).toBe("approved");
    } finally {
      await cleanup(s.id);
    }
  },
);

qa(
  { id: "visionworkx/hub-pay/yearly-cancel-in-48h-refunds-the-year", area: "Hub payments", title: "Cancelling a yearly plan inside 48 hours refunds the full year (no setup fee to refund)", requires: ["stripe-test"] },
  async ({ page, context, qaWorkspace }) => {
    test.setTimeout(3 * 60_000);
    const s = await activeSignup(qaWorkspace.id, 0, PLUS_YEARLY);
    await signIn(context, qaWorkspace.owner);
    const api = page.request;
    try {
      const preview = await (await api.get(`${target()}/api/workspace/${qaWorkspace.slug}/hub/plan`)).json();
      expect(preview.cancel.kind).toBe("refund");
      // The API returns the sentence the customer sees: the full year, and no setup fee in it.
      expect(preview.cancel.message).toContain("$855");
      expect(preview.cancel.message).not.toMatch(/setup/i);
      const res = await api.post(`${target()}/api/workspace/${qaWorkspace.slug}/hub/plan`, { data: { expectedCharge: 0 }, headers: { Origin: target() } });
      expect(res.status(), await res.text()).toBe(200);
      const r = await signup(s.id);
      expect(r.status).toBe("refunded");
      const refund = r.charge_log.find((e) => e.type === "refund");
      expect(refund?.amount_cents, JSON.stringify(r.charge_log)).toBe(85_500);
    } finally {
      await cleanup(s.id);
    }
  },
);

qa(
  { id: "visionworkx/hub-pay/yearly-cancel-later-costs-nothing-more", area: "Hub payments", title: "Cancelling a yearly plan after 48 hours charges nothing and ends at the end of the year", requires: ["stripe-test"] },
  async ({ page, context, qaWorkspace }) => {
    test.setTimeout(3 * 60_000);
    const s = await activeSignup(qaWorkspace.id, 10, PLUS_YEARLY);
    await signIn(context, qaWorkspace.owner);
    const api = page.request;
    try {
      const preview = await (await api.get(`${target()}/api/workspace/${qaWorkspace.slug}/hub/plan`)).json();
      expect(preview.cancel.kind).toBe("period_end");
      expect(preview.cancel.charge).toBe(0);
      const res = await api.post(`${target()}/api/workspace/${qaWorkspace.slug}/hub/plan`, { data: { expectedCharge: 0 }, headers: { Origin: target() } });
      expect(res.status(), await res.text()).toBe(200);
      const r = await signup(s.id);
      expect(r.status).toBe("canceling");
      expect(r.charge_log.some((e) => e.type === "minimum_term_charge" || e.type === "refund")).toBe(false);
      // The access runs to the end of the paid year, roughly 11 months from now.
      expect(Date.parse(r.ends_at as string) - Date.now()).toBeGreaterThan(300 * DAY);
    } finally {
      await cleanup(s.id);
    }
  },
);

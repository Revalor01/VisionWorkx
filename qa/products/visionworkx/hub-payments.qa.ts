import { randomBytes } from "node:crypto";
import type Stripe from "stripe";
import { expect, qa, test } from "../../lib/qa";
import { modulesAdmin, signIn, target, waitFor } from "../../lib/modules";
import { deleteTestCustomer, hubPriceFor, stripeTest, stripeTestReady } from "../../lib/stripe";

// Revalor Hub paid signups against the Stripe SANDBOX (test mode): pay, decline, the 48-hour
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

const WEBHOOK_WAIT = 60_000; // Stripe -> stripe listen -> preview -> database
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

async function openCheckout(page: import("@playwright/test").Page, token: string) {
  // The run adds Vercel's protection-bypass headers to every request. Stripe's checkout calls its own API
  // from the browser and a foreign header can block those calls (blank payment form), so keep them off
  // anything bound for Stripe.
  await page.context().route(/^https:\/\/[^/]*stripe\.(com|network)\//, (route) => {
    const headers = { ...route.request().headers() };
    delete headers["x-vercel-protection-bypass"];
    delete headers["x-vercel-set-bypass-cookie"];
    return route.continue({ headers });
  });
  const problems: string[] = [];
  page.on("requestfailed", (r) => problems.push(`failed ${r.url().split("?")[0].slice(0, 90)} ${r.failure()?.errorText ?? ""}`));
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(`console ${m.text().slice(0, 140)}`);
  });
  await page.goto(`/hub/pay/${token}`);
  await expect(page.getByText("Online payment isn’t switched on yet.")).toHaveCount(0);
  await page.getByRole("checkbox").first().check();
  await page.getByRole("button", { name: "Continue to secure payment" }).click();
  await page.waitForURL(/checkout\.stripe\.com/, { timeout: 30_000 });
  // Stripe shows either a payment-method accordion (pick Card) or the card fields straight away.
  const card = page.locator("#payment-method-accordion-item-title-card");
  const number = page.locator("#cardNumber");
  try {
    await expect(card.or(number)).toBeVisible({ timeout: 40_000 });
  } catch {
    const text = (await page.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 400);
    throw new Error(`Stripe checkout showed no card option at ${page.url().split("?")[0]}: ${text} | ${problems.slice(-6).join(" | ")}`);
  }
  if (await card.isVisible().catch(() => false)) await card.check({ force: true });
  const saveInfo = page.getByRole("checkbox", { name: /Save my information/ });
  if (await saveInfo.isChecked({ timeout: 3_000 }).catch(() => false)) await saveInfo.uncheck();
}

async function fillCard(page: import("@playwright/test").Page, number: string) {
  await page.locator("#cardNumber").fill(number);
  await page.locator("#cardExpiry").fill("12 / 34");
  await page.locator("#cardCvc").fill("123");
  await page.locator("#billingName").fill("QA Tester");
  const zip = page.locator("#billingPostalCode");
  if (await zip.isVisible().catch(() => false)) await zip.fill("10001");
  await page.locator('[data-testid="hosted-payment-submit-button"]').click();
}

qa(
  { id: "visionworkx/hub-pay/monthly-checkout-activates", area: "Hub payments", title: "Paying the Page plan with the test card activates the signup and creates the workspace", requires: ["stripe-test"] },
  async ({ page }) => {
    test.setTimeout(4 * 60_000);
    const s = await addSignup();
    try {
      await openCheckout(page, s.token);
      await fillCard(page, "4242 4242 4242 4242");
      await page.waitForURL(/\/pay\/.*paid=1/, { timeout: 60_000 });
      const active = await waitFor(async () => {
        const r = await signup(s.id);
        return r.status === "active" && r.workspace_id ? r : null;
      }, "signup active with a workspace", WEBHOOK_WAIT);
      expect(active.stripe_subscription_id).toMatch(/^sub_/);
      // Monthly plans carry a 3-month minimum from the payment date.
      const months = (new Date(active.minimum_term_ends!).getTime() - Date.now()) / (30 * DAY);
      expect(months).toBeGreaterThan(2.5);
      expect(months).toBeLessThan(3.5);
    } finally {
      await cleanup(s.id);
    }
  },
);

qa(
  { id: "visionworkx/hub-pay/declined-card-stays-unpaid", area: "Hub payments", title: "A declined test card leaves the signup approved and unpaid", requires: ["stripe-test"] },
  async ({ page }) => {
    test.setTimeout(3 * 60_000);
    const s = await addSignup();
    try {
      await openCheckout(page, s.token);
      await fillCard(page, "4000 0000 0000 0002"); // Stripe's published "card declined" number
      await expect(page.getByText(/declined/i).first()).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(5_000);
      const r = await signup(s.id);
      expect(r.status).toBe("approved");
      expect(r.stripe_subscription_id).toBeNull();
    } finally {
      await cleanup(s.id);
    }
  },
);

/** An active Page monthly signup tied to the QA workspace, with a real sandbox subscription. */
async function activeSignup(workspaceId: string, paidDaysAgo: number) {
  const st = stripeTest();
  const created = await addSignup({ status: "active", workspace_id: workspaceId });
  const customer = await st.customers.create({ name: "QA Hub", email: created.email, metadata: { qa: "true", vw_hub_signup_id: created.id } });
  const pm = await st.paymentMethods.attach("pm_card_visa", { customer: customer.id });
  await st.customers.update(customer.id, { invoice_settings: { default_payment_method: pm.id } });
  const sub: Stripe.Subscription = await st.subscriptions.create({
    customer: customer.id,
    items: [{ price: await hubPriceFor("hub_page_monthly") }],
    metadata: { vw_hub_signup_id: created.id },
    default_payment_method: pm.id,
  });
  const paidAt = new Date(Date.now() - paidDaysAgo * DAY);
  await modulesAdmin().from("vw_hub_signups").update({
    stripe_customer_id: customer.id,
    stripe_subscription_id: sub.id,
    signup_at: paidAt.toISOString(),
    minimum_term_ends: new Date(paidAt.getTime() + 90 * DAY).toISOString().slice(0, 10),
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

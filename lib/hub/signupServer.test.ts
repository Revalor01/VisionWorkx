import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

let row: Record<string, unknown>;
const updates: Record<string, unknown>[] = [];
const st = {
  subscriptions: {
    cancel: vi.fn(async () => ({})),
    retrieve: vi.fn(async () => ({ default_payment_method: "pm_1" })),
    update: vi.fn(async () => ({ items: { data: [{ current_period_end: 1_800_000_000 }] } })),
  },
  charges: { list: vi.fn(async () => ({ data: [{ id: "ch_1", paid: true, refunded: false, created: 1, amount: 28800, amount_refunded: 0 }] })) },
  refunds: { create: vi.fn(async () => ({ id: "re_1", amount: 28800 })) },
  invoiceItems: { create: vi.fn(async () => ({})) },
  invoices: { create: vi.fn(async () => ({ id: "in_1" })), pay: vi.fn(async () => ({ status: "paid" })) },
};
vi.mock("@/lib/modules/billing", () => ({ stripe: () => st }));
vi.mock("./mail", () => ({ sendHubMail: vi.fn(async () => true), TEAM_EMAIL: "team@x.test" }));
vi.mock("@/lib/modules/supabase", () => ({
  modulesServiceClient: () => ({
    from: () => {
      const q: Record<string, unknown> = {};
      let patch: Record<string, unknown> | null = null;
      const self = {
        select: () => self,
        update: (p: Record<string, unknown>) => { patch = p; updates.push(p); return self; },
        eq: () => self, is: () => self, in: () => self, order: () => self, limit: () => self,
        maybeSingle: async () => ({ data: patch ? { id: row.id } : row, error: null }),
        then: (res: (v: unknown) => void) => res({ error: null }),
      };
      void q;
      return self;
    },
  }),
}));

import { cancelSignup } from "./signupServer";

const base = () => ({
  id: "11111111-1111-1111-1111-111111111111", name: "Sam", business: "Sam Co", email: "s@x.test", tier: "plus", billing: "monthly", status: "active",
  signup_at: "2026-12-19T15:00:00.000Z", build_started_at: null, stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1", workspace_id: null, cancel_requested_at: null, charge_log: [],
});
const NOW = (s: string) => new Date(s);

beforeEach(() => {
  updates.length = 0;
  Object.values(st).forEach((g) => Object.values(g).forEach((f) => (f as ReturnType<typeof vi.fn>).mockClear?.()));
  st.invoices.pay.mockResolvedValue({ status: "paid" });
});

describe("cancelSignup", () => {
  it("inside 48h with no build: cancels now, refunds in full, charges no minimum term", async () => {
    row = base();
    const r = await cancelSignup(row.id as string, 0, NOW("2026-12-20T10:00:00Z"));
    expect(r.ok).toBe(true);
    expect(st.subscriptions.cancel).toHaveBeenCalledOnce();
    expect(st.refunds.create).toHaveBeenCalledWith(expect.objectContaining({ charge: "ch_1", amount: 28800 }), expect.anything());
    expect(st.invoiceItems.create).not.toHaveBeenCalled();
    expect(updates.some((u) => u.status === "refunded")).toBe(true);
  });
  it("inside 48h but build started: no refund, the remaining minimum term is charged, plan ends at period close", async () => {
    row = { ...base(), build_started_at: "2026-12-19T18:00:00.000Z" };
    const r = await cancelSignup(row.id as string, 178, NOW("2026-12-20T10:00:00Z"));
    expect(r.ok).toBe(true);
    expect(st.refunds.create).not.toHaveBeenCalled();
    expect(st.invoiceItems.create).toHaveBeenCalledWith(expect.objectContaining({ amount: 17800 }), expect.anything());
    expect(st.invoices.pay).toHaveBeenCalled();
    expect(st.subscriptions.update).toHaveBeenCalledWith("sub_1", { cancel_at_period_end: true });
    expect(updates.some((u) => u.status === "canceling")).toBe(true);
  });
  it("monthly plan in month 2 charges the one remaining month", async () => {
    row = { ...base(), tier: "page" };
    const r = await cancelSignup(row.id as string, 29, NOW("2027-02-05T00:00:00Z"));
    expect(r.ok).toBe(true);
    expect(st.invoiceItems.create).toHaveBeenCalledWith(expect.objectContaining({ amount: 2900 }), expect.anything());
  });
  it("a yearly plan charges nothing extra", async () => {
    row = { ...base(), billing: "yearly" };
    const r = await cancelSignup(row.id as string, 0, NOW("2027-02-05T00:00:00Z"));
    expect(r.ok).toBe(true);
    expect(st.invoiceItems.create).not.toHaveBeenCalled();
    expect(st.refunds.create).not.toHaveBeenCalled();
    expect(st.subscriptions.update).toHaveBeenCalled();
  });
  it("refuses, and does nothing, when the amount the customer saw is no longer right", async () => {
    row = { ...base(), tier: "page" };
    const r = await cancelSignup(row.id as string, 58, NOW("2027-02-05T00:00:00Z")); // now only 29 is owed
    expect(r).toMatchObject({ ok: false });
    expect(st.invoiceItems.create).not.toHaveBeenCalled();
    expect(st.subscriptions.update).not.toHaveBeenCalled();
  });
  it("does not cancel when the minimum-term charge fails", async () => {
    row = { ...base(), tier: "page" };
    st.invoices.pay.mockRejectedValueOnce(new Error("card_declined"));
    const r = await cancelSignup(row.id as string, 29, NOW("2027-02-05T00:00:00Z"));
    expect(r.ok).toBe(false);
    expect(st.subscriptions.update).not.toHaveBeenCalled();
  });
});

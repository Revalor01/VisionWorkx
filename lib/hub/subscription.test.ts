import { describe, expect, it } from "vitest";
import { cancelOutcome, checkoutConfigured, currentPeriodEnd, hubPriceId, priceEnvName } from "./subscription";

const T0 = new Date("2026-12-19T15:00:00Z");
const at = (s: string) => new Date(s);
const facts = (tier: "page" | "plus" | "pro", billing: "monthly" | "yearly", build: Date | null = null) => ({ tier, billing, signupAt: T0, buildStartedAt: build });

describe("48-hour refund", () => {
  it("refunds setup and first payment inside 48h with no build, and charges no minimum term", () => {
    const o = cancelOutcome(facts("plus", "monthly"), at("2026-12-20T10:00:00Z"));
    expect(o).toMatchObject({ kind: "refund", refundSetup: 199, refundFirstPayment: 89, refundTotal: 288 });
  });
  it("yearly Plus has no setup to refund, only the first year", () => {
    expect(cancelOutcome(facts("plus", "yearly"), at("2026-12-20T10:00:00Z"))).toMatchObject({ kind: "refund", refundSetup: 0, refundTotal: 855 });
  });
  it("no refund once the build has started, and the minimum term applies", () => {
    const o = cancelOutcome(facts("plus", "monthly", at("2026-12-19T18:00:00Z")), at("2026-12-20T10:00:00Z"));
    expect(o).toMatchObject({ kind: "minimum_term", charge: 178, periodsOwed: 2 });
  });
  it("no refund after 48 hours", () => {
    expect(cancelOutcome(facts("page", "monthly"), at("2026-12-21T15:00:01Z")).kind).toBe("minimum_term");
    expect(cancelOutcome(facts("page", "monthly"), at("2026-12-21T14:59:59Z")).kind).toBe("refund");
  });
});

describe("minimum term", () => {
  it("month 1 owes 2 more months, month 2 owes 1, month 3 owes nothing", () => {
    expect(cancelOutcome(facts("page", "monthly"), at("2027-01-05T00:00:00Z"))).toMatchObject({ kind: "minimum_term", charge: 58, periodsOwed: 2 });
    expect(cancelOutcome(facts("page", "monthly"), at("2027-02-05T00:00:00Z"))).toMatchObject({ kind: "minimum_term", charge: 29, periodsOwed: 1 });
    expect(cancelOutcome(facts("page", "monthly"), at("2027-03-05T00:00:00Z"))).toMatchObject({ kind: "period_end", charge: 0 });
    expect(cancelOutcome(facts("page", "monthly"), at("2027-06-05T00:00:00Z"))).toMatchObject({ kind: "period_end", charge: 0 });
  });
  it("the message names the exact amount", () => {
    const o = cancelOutcome(facts("pro", "monthly"), at("2027-01-05T00:00:00Z"));
    expect(o.message).toContain("Cancelling now will charge $318 for the rest of your 3-month minimum");
  });
  it("a yearly plan charges nothing extra and ends at the year's close", () => {
    const o = cancelOutcome(facts("pro", "yearly"), at("2027-01-05T00:00:00Z"));
    expect(o).toMatchObject({ kind: "period_end", charge: 0 });
    expect(o.endsAt.toISOString().slice(0, 10)).toBe("2027-12-19");
  });
});

describe("period end", () => {
  it("monthly: the next monthly anniversary", () => {
    expect(currentPeriodEnd(T0, "monthly", at("2027-01-19T14:00:00Z")).toISOString().slice(0, 10)).toBe("2027-01-19");
    expect(currentPeriodEnd(T0, "monthly", at("2027-01-19T15:00:00Z")).toISOString().slice(0, 10)).toBe("2027-02-19");
  });
});

describe("Stripe price ids", () => {
  it("env names", () => expect(priceEnvName("plus", "yearly")).toBe("STRIPE_HUB_PLUS_YEARLY_PRICE_ID"));
  it("not configured until the ids are set", () => {
    expect(hubPriceId("page", "monthly", {})).toBeNull();
    expect(checkoutConfigured("page", "monthly", {})).toBe(false);
    expect(checkoutConfigured("page", "monthly", { STRIPE_HUB_PAGE_MONTHLY_PRICE_ID: "price_1" })).toBe(true);
  });
  it("monthly Plus also needs the setup price; yearly does not", () => {
    const env = { STRIPE_HUB_PLUS_MONTHLY_PRICE_ID: "price_m", STRIPE_HUB_PLUS_YEARLY_PRICE_ID: "price_y" };
    expect(checkoutConfigured("plus", "monthly", env)).toBe(false);
    expect(checkoutConfigured("plus", "monthly", { ...env, STRIPE_HUB_SETUP_PRICE_ID: "price_s" })).toBe(true);
    expect(checkoutConfigured("plus", "yearly", env)).toBe(true);
  });
  it("the free plan is never checked out", () => expect(checkoutConfigured("listing", "monthly", {})).toBe(false));
});

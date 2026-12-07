import { describe, expect, it, vi } from "vitest";
vi.mock("./supabase", () => ({ modulesServiceClient: vi.fn() }));
import { billingAllowsService, chatCostCeilingUsd, COST_ALERT_FRACTION, COST_CEILING_FRACTION, decideNewChat, gateChatCost, gateSubmission, limitsFor, PLAN_LIMITS, PLAN_PRICE } from "./plans";
import { billingStatusFrom, planFromPriceId, trialDaysForNewSubscription } from "./billing";

describe("plan limits", () => {
  it("has no free tier and falls back to Starter", () => {
    expect(Object.keys(PLAN_LIMITS)).toEqual(["starter", "growth", "pro"]);
    expect(limitsFor("free")).toEqual(PLAN_LIMITS.starter);
    expect(limitsFor(undefined)).toEqual(PLAN_LIMITS.starter);
  });
  it("gives at least 2 emails per included submission (confirmation + alert)", () => {
    for (const l of Object.values(PLAN_LIMITS)) expect(l.emailsPerMonth).toBeGreaterThanOrEqual(2 * l.submissionsPerMonth);
  });
});

describe("submission soft limit (Starter: 500 included)", () => {
  it("warns once at 75% and at 100%", () => {
    // 75% of 500 = 375, so the warning fires as the 375th is accepted (countBefore 374).
    expect(gateSubmission(373, 500)).toEqual({ allow: true, alert: null });
    expect(gateSubmission(374, 500)).toEqual({ allow: true, alert: "submissions_75" });
    expect(gateSubmission(499, 500)).toEqual({ allow: true, alert: "submissions_100" });
    expect(gateSubmission(500, 500)).toEqual({ allow: true, alert: null });
  });
  it("keeps accepting up to 150%, then pauses", () => {
    expect(gateSubmission(749, 500).allow).toBe(true);
    expect(gateSubmission(750, 500)).toEqual({ allow: false, alert: "submissions_150" });
  });
});

describe("chat cost circuit-breaker", () => {
  it("ceiling is 40% of the plan's monthly list price, Starter when unknown", () => {
    expect(COST_CEILING_FRACTION).toBe(0.4);
    expect(chatCostCeilingUsd("pro")).toBe(PLAN_PRICE.pro.monthly * COST_CEILING_FRACTION);
    expect(chatCostCeilingUsd("growth")).toBe(PLAN_PRICE.growth.monthly * COST_CEILING_FRACTION);
    expect(chatCostCeilingUsd("starter")).toBe(PLAN_PRICE.starter.monthly * COST_CEILING_FRACTION);
    expect(chatCostCeilingUsd(null)).toBe(PLAN_PRICE.starter.monthly * COST_CEILING_FRACTION);
    expect(chatCostCeilingUsd("free")).toBe(PLAN_PRICE.starter.monthly * COST_CEILING_FRACTION);
    expect(chatCostCeilingUsd("starter")).toBeGreaterThan(0);
  });
  it("alerts the operator at 75% of the ceiling, pauses at the ceiling", () => {
    expect(COST_ALERT_FRACTION).toBe(0.75);
    expect(gateChatCost(0, 20)).toEqual({ allow: true, alert: null });
    expect(gateChatCost(14.99, 20)).toEqual({ allow: true, alert: null });
    expect(gateChatCost(15, 20)).toEqual({ allow: true, alert: "chat_cost_75" });
    expect(gateChatCost(19.99, 20)).toEqual({ allow: true, alert: "chat_cost_75" });
    expect(gateChatCost(20, 20)).toEqual({ allow: false, alert: "chat_cost_100" });
    expect(gateChatCost(25, 20)).toEqual({ allow: false, alert: "chat_cost_100" });
  });
});

describe("decideNewChat (count + cost combined)", () => {
  const base = { includedChats: 300, costCeiling: 20 };
  it("allows with no alerts when under both", () => {
    expect(decideNewChat({ ...base, chatCountBefore: 0, chatCostBefore: 0 })).toEqual({ action: "allow", countAlert: null, operatorAlert: null });
  });
  it("surfaces the count 75% warning", () => {
    expect(decideNewChat({ ...base, chatCountBefore: 224, chatCostBefore: 0 })).toEqual({ action: "allow", countAlert: "chats_75", operatorAlert: null });
  });
  it("surfaces the operator cost alert at 75% of the ceiling", () => {
    expect(decideNewChat({ ...base, chatCountBefore: 0, chatCostBefore: 15 })).toEqual({ action: "allow", countAlert: null, operatorAlert: "chat_cost_75" });
  });
  it("pauses on the count cap (no operator alert)", () => {
    expect(decideNewChat({ ...base, chatCountBefore: 450, chatCostBefore: 0 })).toEqual({ action: "paused", ownerNudge: true, operatorAlert: null });
  });
  it("pauses on the cost ceiling with the same paused action, operator alerted", () => {
    expect(decideNewChat({ ...base, chatCountBefore: 0, chatCostBefore: 20 })).toEqual({ action: "paused", ownerNudge: true, operatorAlert: "chat_cost_100" });
  });
});

describe("billing", () => {
  it("only runs forms for trialing/active/past_due/comped", () => {
    expect(["trialing", "active", "past_due", "comped"].every(billingAllowsService)).toBe(true);
    expect(["none", "canceled", undefined, "free"].some((s) => billingAllowsService(s as string))).toBe(false);
  });
  it("maps Stripe statuses", () => {
    expect(billingStatusFrom("trialing")).toBe("trialing");
    expect(billingStatusFrom("unpaid")).toBe("past_due");
    expect(billingStatusFrom("incomplete")).toBe("none");
    expect(billingStatusFrom("incomplete_expired")).toBe("canceled");
    expect(billingStatusFrom("canceled")).toBe("canceled");
  });
  it("gives the 14-day trial once per workspace", () => {
    expect(trialDaysForNewSubscription({ stripe_subscription_id: null, billing_status: "none" })).toBe(14);
    expect(trialDaysForNewSubscription({ stripe_subscription_id: "sub_1", billing_status: "canceled" })).toBeUndefined();
  });
  it("maps price ids to plans", () => {
    vi.stubEnv("STRIPE_GROWTH_ANNUAL_PRICE_ID", "price_growth_yr");
    expect(planFromPriceId("price_growth_yr")).toBe("growth");
    expect(planFromPriceId("price_unknown")).toBeNull();
    vi.unstubAllEnvs();
  });
  it("still maps retired Starter prices to Starter", () => {
    vi.stubEnv("STRIPE_STARTER_PRICE_ID", "price_starter_49");
    vi.stubEnv("STRIPE_STARTER_LEGACY_PRICE_IDS", "price_starter_59, price_starter_566");
    expect(planFromPriceId("price_starter_49")).toBe("starter");
    expect(planFromPriceId("price_starter_59")).toBe("starter");
    expect(planFromPriceId("price_starter_566")).toBe("starter");
    expect(planFromPriceId("price_unknown")).toBeNull();
    vi.unstubAllEnvs();
  });
});

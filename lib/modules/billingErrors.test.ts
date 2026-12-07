import { describe, expect, it } from "vitest";
import { BillingNotConfiguredError, billingLogLine, describeBillingError, isMissingCustomer } from "./billingErrors";

const stripeErr = (type: string, extra: Record<string, unknown> = {}) => Object.assign(new Error((extra.message as string) ?? type), { type, ...extra });

describe("describeBillingError", () => {
  it("never gives an empty message (the old 'Couldn't open billing' bug)", () => {
    for (const err of [undefined, null, "x", new Error("boom"), stripeErr("StripeCardError"), {}]) {
      const f = describeBillingError(err);
      expect(f.error.length).toBeGreaterThan(20);
      expect(f.status).toBeGreaterThanOrEqual(400);
    }
  });

  it("missing secret key → not configured", () => {
    expect(describeBillingError(new BillingNotConfiguredError("STRIPE_SECRET_KEY"))).toMatchObject({ status: 503, cause: "not_configured" });
  });

  it("bad or restricted key → stripe_auth", () => {
    expect(describeBillingError(stripeErr("StripeAuthenticationError")).cause).toBe("stripe_auth");
    expect(describeBillingError(stripeErr("StripePermissionError")).cause).toBe("stripe_auth");
  });

  it("price id that doesn't exist in this Stripe mode → price_missing", () => {
    const err = stripeErr("StripeInvalidRequestError", { code: "resource_missing", param: "line_items[0][price]", message: "No such price: 'price_123'" });
    expect(describeBillingError(err)).toMatchObject({ status: 503, cause: "price_missing" });
  });

  it("customer id that doesn't exist → customer_missing", () => {
    const err = stripeErr("StripeInvalidRequestError", { code: "resource_missing", param: "customer", message: "No such customer: 'cus_123'" });
    expect(describeBillingError(err).cause).toBe("customer_missing");
    expect(isMissingCustomer(err)).toBe(true);
    expect(isMissingCustomer(stripeErr("StripeAuthenticationError"))).toBe(false);
  });

  it("network trouble → try again", () => {
    expect(describeBillingError(stripeErr("StripeConnectionError"))).toMatchObject({ status: 502, cause: "connection" });
    expect(describeBillingError(stripeErr("StripeRateLimitError"))).toMatchObject({ status: 429, cause: "rate_limit" });
  });

  it("other invalid requests → invalid_request", () => {
    expect(describeBillingError(stripeErr("StripeInvalidRequestError", { code: "parameter_invalid_integer" })).cause).toBe("invalid_request");
  });
});

describe("billingLogLine", () => {
  it("includes the Stripe details the operator needs", () => {
    const err = stripeErr("StripeInvalidRequestError", { code: "resource_missing", param: "line_items[0][price]", requestId: "req_1", statusCode: 400, message: "No such price: 'price_123'" });
    const line = billingLogLine("checkout", "ws-1", err);
    expect(line).toContain("[billing:checkout] workspace=ws-1");
    expect(line).toContain("cause=price_missing");
    expect(line).toContain("code=resource_missing");
    expect(line).toContain("request=req_1");
  });
});

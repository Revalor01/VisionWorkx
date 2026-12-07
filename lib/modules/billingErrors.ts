// Turns a failed Stripe call in the owner billing routes (checkout, portal) into a
// plain message the owner can act on, instead of an unhandled 500 that the Billing
// page can only show as "Couldn't open billing". Pure: no Stripe import, so it is
// easy to test. The full error (type, code, param, request id; never keys) is logged
// so the operator can see the real cause in the Vercel logs.

export type BillingFailure = {
  status: number;
  error: string;
  /** What the operator should look at (logged, never shown to the owner). */
  cause: "not_configured" | "stripe_auth" | "price_missing" | "customer_missing" | "connection" | "rate_limit" | "invalid_request" | "unknown";
};

type StripeLike = { type?: unknown; code?: unknown; param?: unknown; message?: unknown; requestId?: unknown; statusCode?: unknown };

const CONTACT = "If it keeps happening, email info@revalorllc.com.";

export function describeBillingError(err: unknown): BillingFailure {
  const e = (err && typeof err === "object" ? err : {}) as StripeLike;
  const type = typeof e.type === "string" ? e.type : "";
  const code = typeof e.code === "string" ? e.code : "";
  const param = typeof e.param === "string" ? e.param : "";
  const message = typeof e.message === "string" ? e.message : "";

  if (err instanceof BillingNotConfiguredError) {
    return { status: 503, cause: "not_configured", error: `Billing isn't set up yet on our side, so a plan can't be started right now. ${CONTACT}` };
  }
  if (type === "StripeAuthenticationError" || type === "StripePermissionError") {
    return { status: 503, cause: "stripe_auth", error: `Billing isn't set up correctly on our side, so a plan can't be started right now. ${CONTACT}` };
  }
  if (type === "StripeConnectionError" || type === "StripeAPIError") {
    return { status: 502, cause: "connection", error: "We couldn't reach our payment provider. Please try again in a minute." };
  }
  if (type === "StripeRateLimitError") {
    return { status: 429, cause: "rate_limit", error: "Our payment provider is busy. Please try again in a minute." };
  }
  if (type === "StripeInvalidRequestError" && code === "resource_missing") {
    if (/price/i.test(param) || /no such price/i.test(message)) {
      return { status: 503, cause: "price_missing", error: `This plan isn't available to buy right now (a billing setup problem on our side). ${CONTACT}` };
    }
    if (/customer/i.test(param) || /no such customer/i.test(message)) {
      return { status: 409, cause: "customer_missing", error: `Your billing account couldn't be found. ${CONTACT}` };
    }
  }
  if (type === "StripeInvalidRequestError") {
    return { status: 400, cause: "invalid_request", error: `Billing couldn't be opened (the payment provider rejected the request). ${CONTACT}` };
  }
  return { status: 500, cause: "unknown", error: `Something went wrong opening billing. Please try again. ${CONTACT}` };
}

/** Is this Stripe saying the saved customer id doesn't exist (e.g. a test-mode id under live keys)? */
export function isMissingCustomer(err: unknown): boolean {
  return describeBillingError(err).cause === "customer_missing";
}

/** One log line with what the operator needs: no keys, no card data, no email addresses. */
export function billingLogLine(where: string, workspaceId: string, err: unknown): string {
  const e = (err && typeof err === "object" ? err : {}) as StripeLike;
  const f = describeBillingError(err);
  const bits = [
    `[billing:${where}] workspace=${workspaceId}`,
    `cause=${f.cause}`,
    typeof e.type === "string" ? `type=${e.type}` : null,
    typeof e.code === "string" ? `code=${e.code}` : null,
    typeof e.param === "string" ? `param=${e.param}` : null,
    typeof e.statusCode === "number" ? `status=${e.statusCode}` : null,
    typeof e.requestId === "string" ? `request=${e.requestId}` : null,
    typeof e.message === "string" ? `message=${e.message.slice(0, 300)}` : null,
  ];
  return bits.filter(Boolean).join(" ");
}

export class BillingNotConfiguredError extends Error {
  constructor(what: string) {
    super(`${what} is not set`);
    this.name = "BillingNotConfiguredError";
  }
}

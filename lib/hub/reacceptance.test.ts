import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/modules/supabase", () => ({ modulesServiceClient: () => ({}), modulesConfigured: () => true }));
import { CURRENT_TERMS_VERSION, MIN_ACCEPTED_TERMS_VERSION, TERMS_VERSIONS, legalText, needsReacceptance } from "./legal";
import { assembleRecord, renderRecordHtml, type AcceptanceRow } from "./acceptanceRecord";
import { acceptanceRow, likeEmail, reacceptanceRequired, sha256 } from "./acceptanceServer";
import type { SignupRow } from "./signupServer";

describe("re-acceptance rule", () => {
  it("nobody is asked today: the contact-only 12-20 change keeps 12-19 acceptances valid", () => {
    expect(MIN_ACCEPTED_TERMS_VERSION <= CURRENT_TERMS_VERSION).toBe(true);
    expect(needsReacceptance("2026-12-19")).toBe(false);
    expect(needsReacceptance("2026-12-20")).toBe(false);
  });
  it("asks when the latest accepted version is older than the minimum, missing or malformed", () => {
    expect(needsReacceptance("2026-12-18")).toBe(true);
    expect(needsReacceptance(null)).toBe(true);
    expect(needsReacceptance("")).toBe(true);
    expect(needsReacceptance("latest")).toBe(true);
  });
  it("the minimum version is a real published version", () => {
    expect(Object.keys(TERMS_VERSIONS)).toContain(MIN_ACCEPTED_TERMS_VERSION);
  });
  it("only active customers are asked", () => {
    expect(reacceptanceRequired("active", "2026-12-18")).toBe(true);
    for (const s of ["enquiry", "approved", "canceling", "ended", "refunded", "declined"]) expect(reacceptanceRequired(s, "2026-12-18")).toBe(false);
    expect(reacceptanceRequired("active", "2026-12-20")).toBe(false);
  });
  it("a reacceptance row is a full row with the server's own plan, price and checkbox text", () => {
    const row = acceptanceRow({ email: "a@b.co", tier: "plus", billing: "monthly", ip: "203.0.113.9", userAgent: "ua", source: "reacceptance", customerId: "ws-1", now: new Date("2027-01-05T10:00:00Z") });
    expect(row).toMatchObject({ source: "reacceptance", customer_id: "ws-1", terms_version: CURRENT_TERMS_VERSION, tier: "plus", billing_period: "monthly", price_shown: 89, setup_fee_shown: 199, minimum_term_months: 3 });
    expect(row.terms_hash).toBe(sha256(legalText("terms", CURRENT_TERMS_VERSION)!));
    expect(row.checkbox_text).toContain("binding arbitration");
  });
  it("escapes LIKE wildcards in an email", () => {
    expect(likeEmail(" a_b%c@x.co ")).toBe("a\\_b\\%c@x.co");
  });
});

const signup = {
  id: "11111111-1111-1111-1111-111111111111", created_at: "2026-12-19T10:00:00Z", name: "Sam", business: "Sam's <Plumbing>", email: "Sam@Example.com", phone: null,
  tier: "page", billing: "monthly", addon: "none", acceptance_id: "a1", status: "active", pay_token: "SECRET-PAY-TOKEN", approved_at: null, workspace_id: "ws-1",
  stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1", signup_at: "2026-12-19T12:00:00Z", build_started_at: null, minimum_term_ends: "2027-03-19",
  cancel_requested_at: null, ends_at: null, charge_log: [],
} as unknown as SignupRow;

function accRow(over: Partial<AcceptanceRow> = {}): AcceptanceRow {
  const text = legalText("terms", "2026-12-19")!;
  return {
    id: "a1", customer_id: null, email: "sam@example.com", terms_version: "2026-12-19", terms_hash: sha256(text), privacy_version: "2026-12-19",
    accepted_at: "2026-12-19T12:00:00Z", ip_address: "203.0.113.9", user_agent: "Mozilla/5.0 <script>", tier: "page", billing_period: "monthly",
    price_shown: 29, setup_fee_shown: 0, minimum_term_months: 3, minimum_term_ends: "2027-03-19", refund_window_hours: 48, checkbox_text: "I have read and agree", source: "signup", ...over,
  };
}

describe("acceptance record export", () => {
  it("includes this customer's acceptances oldest first, matches hashes and attaches the exact text", () => {
    const rec = assembleRecord(signup, [
      accRow({ id: "a2", accepted_at: "2027-02-01T09:00:00Z", terms_version: "2026-12-20", terms_hash: sha256(legalText("terms", "2026-12-20")!), source: "reacceptance" }),
      accRow(),
    ]);
    expect(rec.acceptances.map((a) => a.id)).toEqual(["a1", "a2"]);
    expect(rec.acceptances.every((a) => a.terms_text_matches_hash === true)).toBe(true);
    expect(Object.keys(rec.documents.terms)).toEqual(["2026-12-19", "2026-12-20"]);
    expect(rec.documents.terms["2026-12-19"]).toBe(legalText("terms", "2026-12-19"));
    expect(rec.acceptances[0].order_summary?.some((l) => l.value.includes("$29"))).toBe(true);
  });
  it("flags a hash that does not match and a version we hold no text for", () => {
    const rec = assembleRecord(signup, [accRow({ terms_hash: "0".repeat(64) }), accRow({ id: "a3", terms_version: "2026-01-01" })]);
    expect(rec.acceptances[0].terms_text_matches_hash).toBe(false);
    expect(rec.acceptances[1].terms_text_matches_hash).toBeNull();
  });
  it("never includes another customer's rows or the pay token", () => {
    const rec = assembleRecord(signup, [accRow(), accRow({ id: "other", email: "someone-else@example.com" })]);
    expect(rec.acceptances.map((a) => a.id)).toEqual(["a1"]);
    expect(JSON.stringify(rec)).not.toContain("SECRET-PAY-TOKEN");
    expect(renderRecordHtml(rec)).not.toContain("SECRET-PAY-TOKEN");
  });
  it("the printable page escapes customer-supplied text", () => {
    const html = renderRecordHtml(assembleRecord(signup, [accRow()]));
    expect(html).toContain("Sam&#39;s &lt;Plumbing&gt;");
    expect(html).toContain("Mozilla/5.0 &lt;script&gt;");
    expect(html).not.toContain("<script>");
    expect(html).toContain("Revalor Hub Terms of Service");
  });
  it("says so when no acceptance is on file", () => {
    expect(renderRecordHtml(assembleRecord(signup, []))).toContain("No acceptance rows were found");
  });
});

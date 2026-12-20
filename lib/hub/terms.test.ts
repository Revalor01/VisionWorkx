import { describe, expect, it } from "vitest";
import { planById } from "./getListed";
import { CURRENT, CURRENT_PRIVACY_VERSION, CURRENT_TERMS_VERSION, legalText, legalVersions, placeholders } from "./legal";
import { addMonths, checkAcceptance, confirmationEmail, orderFacts, orderSummary } from "./terms";
import { acceptanceRow, clientIp, sha256 } from "./acceptanceServer";

const NOW = new Date("2026-12-19T15:00:00Z");
const plan = (id: string) => planById(id)!;

describe("minimum term and order summary", () => {
  it("monthly Page owes up to 3 x $29 until 3 months out", () => {
    const f = orderFacts(plan("page"), "monthly", NOW);
    expect(f.minimumTermMonths).toBe(3);
    expect(f.minimumTermEnds).toBe("2027-03-19");
    expect(f.minimumTermMax).toBe(87);
    expect(f.renewsOn).toBe("2027-01-19");
    const s = orderSummary(plan("page"), f);
    expect(s.minimum).toContain("March 19, 2027");
    expect(s.minimum).toContain("$87");
    expect(s.renewal).toContain("renews automatically every month at $29");
    expect(s.renewal).toContain("48 hours");
  });
  it("Plus and Pro monthly carry the setup fee and a 3x minimum", () => {
    expect(orderFacts(plan("plus"), "monthly", NOW)).toMatchObject({ setupFee: 199, minimumTermMax: 267 });
    expect(orderFacts(plan("pro"), "monthly", NOW)).toMatchObject({ setupFee: 199, minimumTermMax: 477 });
  });
  it("yearly has no minimum term, waives setup and renews in a year", () => {
    const f = orderFacts(plan("plus"), "yearly", NOW);
    expect(f).toMatchObject({ price: 855, setupFee: 0, minimumTermMonths: 0, minimumTermEnds: null, renewsOn: "2027-12-19" });
    expect(orderSummary(plan("plus"), f).minimum).toBeNull();
  });
  it("free Listing has no price, renewal or minimum lines", () => {
    const f = orderFacts(plan("listing"), "monthly", NOW);
    const s = orderSummary(plan("listing"), f);
    expect(f).toMatchObject({ paid: false, price: 0, minimumTermMonths: 0, renewsOn: null });
    expect(s.renewal).toBeNull();
    expect(s.minimum).toBeNull();
    expect(s.lines.map((l) => l.label)).toEqual(["Plan", "Billing", "Price"]);
  });
  it("addMonths clamps to the end of a short month", () => {
    expect(addMonths(new Date("2027-01-31T00:00:00Z"), 1).toISOString().slice(0, 10)).toBe("2027-02-28");
  });
});

describe("server acceptance check", () => {
  const ok = { acceptedTerms: true, termsVersion: CURRENT_TERMS_VERSION, privacyVersion: CURRENT_PRIVACY_VERSION };
  it("accepts the current versions", () => expect(checkAcceptance(ok)).toEqual({ ok: true }));
  it("rejects a missing or false acceptance", () => {
    expect(checkAcceptance({ ...ok, acceptedTerms: false }).ok).toBe(false);
    expect(checkAcceptance({ ...ok, acceptedTerms: "true" }).ok).toBe(false);
    expect(checkAcceptance({}).ok).toBe(false);
    expect(checkAcceptance(null).ok).toBe(false);
  });
  it("rejects a stale terms or privacy version", () => {
    expect(checkAcceptance({ ...ok, termsVersion: "2020-01-01" }).ok).toBe(false);
    expect(checkAcceptance({ ...ok, privacyVersion: "2020-01-01" }).ok).toBe(false);
  });
});

describe("acceptance row", () => {
  const row = acceptanceRow({ email: "a@b.co", tier: "plus", billing: "monthly", ip: "203.0.113.9", userAgent: "UA", now: NOW });
  it("fills every field", () => {
    for (const [k, v] of Object.entries(row)) {
      if (k === "customer_id") continue; // no accounts yet
      expect(v, k).not.toBeNull();
      expect(v, k).not.toBe("");
    }
    expect(row).toMatchObject({ terms_version: "2026-12-20", privacy_version: "2026-12-20", tier: "plus", billing_period: "monthly", price_shown: 89, setup_fee_shown: 199, minimum_term_months: 3, minimum_term_ends: "2027-03-19", refund_window_hours: 48, source: "signup", accepted_at: "2026-12-19T15:00:00.000Z" });
  });
  it("hashes the exact text of the version shown", () => {
    expect(row.terms_hash).toBe(sha256(legalText("terms", "2026-12-20")!));
    expect(row.terms_hash).toMatch(/^[0-9a-f]{64}$/);
  });
  it("stores the checkbox words", () => expect(row.checkbox_text).toContain("binding arbitration and class-action waiver"));
  it("free plan: billing none, no minimum term", () => {
    const r = acceptanceRow({ email: "a@b.co", tier: "listing", billing: "monthly", ip: null, userAgent: null, now: NOW });
    expect(r).toMatchObject({ billing_period: "none", price_shown: 0, minimum_term_months: 0, minimum_term_ends: null });
  });
  it("clientIp only returns a real address", () => {
    expect(clientIp("203.0.113.9, 10.0.0.1")).toBe("203.0.113.9");
    expect(clientIp("2001:db8::1")).toBe("2001:db8::1");
    expect(clientIp("unknown")).toBeNull();
    expect(clientIp(null)).toBeNull();
  });
});

describe("legal text", () => {
  it("every version has text, and links in the Terms are not placeholders", () => {
    expect(legalText("terms", CURRENT_TERMS_VERSION)).toContain("# Revalor Hub Terms of Service");
    expect(legalText("terms", "nope")).toBeNull();
    expect(legalText("terms", "__proto__")).toBeNull();
    expect(placeholders("see [Privacy Policy](/privacy) and [MAILING ADDRESS]")).toEqual(["[MAILING ADDRESS]"]);
  });
  it("no placeholders are open", () => {
    for (const k of ["terms", "privacy", "prohibited"] as const) {
      for (const v of legalVersions(k)) expect(placeholders(legalText(k, v)!), `${k} ${v}`).toEqual([]);
    }
  });
  it("the current Terms and Privacy Policy give the company, not a person, as the contact", () => {
    for (const k of ["terms", "privacy"] as const) {
      const text = legalText(k, CURRENT[k])!;
      expect(text, k).not.toMatch(/Stephen|Williams/);
      expect(text, k).toContain("600 N Broad Street");
    }
  });
  it("an older version stays exactly as a customer saw it", () => {
    expect(legalText("terms", "2026-12-19")).toContain("Stephen Williams");
  });
});

describe("confirmation email", () => {
  it("names the plan, price, renewal, the exact terms version and the refund and cancel lines", () => {
    const m = confirmationEmail({ name: "Sam", plan: plan("page"), facts: orderFacts(plan("page"), "monthly", NOW), acceptedAt: NOW, termsVersion: "2026-12-19", termsUrl: "https://x.test/terms/2026-12-19", privacyUrl: "https://x.test/privacy/2026-12-19" });
    expect(m.text).toContain("Hub Page");
    expect(m.text).toContain("$29 per month");
    expect(m.text).toContain("January 19, 2027");
    expect(m.text).toContain("https://x.test/terms/2026-12-19");
    expect(m.text).toContain("non-refundable");
    expect(m.text).toContain("To cancel");
  });
});

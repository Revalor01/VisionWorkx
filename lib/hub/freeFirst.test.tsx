import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/modules/supabase", () => ({ modulesServiceClient: () => ({}), modulesConfigured: () => true }));
vi.mock("@/app/hub/get-listed/actions", () => ({ submitEnquiry: vi.fn() }));
import GetListedClient from "@/app/hub/get-listed/GetListedClient";
import { isFreeOnly, initialPlan, PLANS } from "./getListed";
import { CHECKBOX_TEXT, FREE_CHECKBOX_TEXT, orderFacts, orderSummary, planTermsLine } from "./terms";
import { acceptanceRow } from "./acceptanceServer";

const legal = { terms: "/terms", privacy: "/privacy", prohibited: "/prohibited" };
const page = (plan?: string) => renderToStaticMarkup(<GetListedClient joinHref="/join" directoryHref="/" compareHref="/c" legal={legal} urlPlan={plan} />);

describe("free plan first", () => {
  it("starts on Free unless the visitor chose a plan", () => {
    expect(initialPlan(undefined, undefined)).toBe("listing");
    expect(initialPlan("plus", "pro")).toBe("plus");
    expect(initialPlan(undefined, "pro")).toBe("pro");
    expect(initialPlan("bogus", "bogus")).toBe("listing");
  });
  it("only a free listing with no add-on counts as free", () => {
    expect(isFreeOnly("listing", "none")).toBe(true);
    expect(isFreeOnly("listing", "starter")).toBe(false);
    expect(isFreeOnly("page", "none")).toBe(false);
  });
  it("a fresh page shows Free selected, $0, free terms and the free signup, with no paid consent", () => {
    const html = page();
    expect(html).toMatch(/data-testid="plan-listing".*?aria-pressed="true"/);
    expect(html).toMatch(/data-testid="gl-due">\$0</);
    expect(html).toContain("costs nothing and has no minimum term");
    expect(html).toContain('data-testid="gl-free-cta"');
    expect(html).not.toContain('id="gl-terms"');
  });
  it("a chosen paid plan shows its price and the paid consent", () => {
    const html = page("plus");
    expect(html).toContain('id="gl-terms"');
    expect(html).toContain("Due when you pay");
    expect(html).toMatch(/data-testid="gl-due">\$288</);
  });
});

describe("terms shown up front", () => {
  it("says the minimum, renewal, refund exception and when payment happens", () => {
    expect(planTermsLine("monthly")).toBe("Monthly plans: 3-month minimum, auto-renews, fees non-refundable. Cancel within 48 hours of signing up, before we build, for a full refund. Nothing charged today; you pay by emailed link before we build.");
    expect(planTermsLine("yearly")).not.toContain("3-month");
    expect(page()).toContain("Nothing charged today; you pay by emailed link before we build.");
    expect(page()).not.toContain("Pay at launch");
  });
  it("cancel anytime keeps the minimum in view on monthly only", () => {
    const plan = PLANS.find((p) => p.id === "page")!;
    const at = new Date("2027-01-05T00:00:00Z");
    expect(orderSummary(plan, orderFacts(plan, "monthly", at)).renewal).toContain("3-month minimum still applies");
    expect(orderSummary(plan, orderFacts(plan, "yearly", at)).renewal).not.toContain("3-month");
  });
  it("saves the wording the customer saw", () => {
    const row = (tier: "listing" | "page", addon?: string) => acceptanceRow({ email: "a@b.co", tier, billing: "monthly", ip: null, userAgent: null, addon }).checkbox_text;
    expect(CHECKBOX_TEXT).toContain("48 hours and before your build begins");
    expect(FREE_CHECKBOX_TEXT).not.toMatch(/renewal|3-month|refund/);
    expect(row("page")).toBe(CHECKBOX_TEXT);
    expect(row("listing")).toBe(FREE_CHECKBOX_TEXT);
    expect(row("listing", "starter")).toBe(CHECKBOX_TEXT);
  });
});

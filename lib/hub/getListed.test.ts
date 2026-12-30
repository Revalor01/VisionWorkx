import { describe, expect, it } from "vitest";
import { addonPrice, dueAtLaunch, enquiryEmail, parseEnquiry, planById, setupDue, visibleChecklist, priceSmallPrint } from "./getListed";

const base = { name: "Pat", business: "Harbor Line Plumbing", email: "Pat@Example.com", phone: "(302) 555-0142", plan: "plus", billing: "monthly", addon: "none", ready: ["name", "phone"] };

describe("Get listed pricing", () => {
  it("matches the approved Hub prices", () => {
    expect(planById("page")).toMatchObject({ monthly: 29, yearly: 279, setup: 0 });
    expect(planById("plus")).toMatchObject({ monthly: 89, yearly: 855, setup: 199 });
    expect(planById("pro")).toMatchObject({ monthly: 159, yearly: 1525, setup: 199 });
    expect(planById("listing")).toMatchObject({ monthly: 0, yearly: null });
  });
  it("waives setup on yearly billing", () => {
    const plus = planById("plus")!;
    expect(setupDue(plus, "monthly")).toBe(199);
    expect(setupDue(plus, "yearly")).toBe(0);
    expect(dueAtLaunch(plus, "monthly")).toBe(288);
    expect(dueAtLaunch(plus, "yearly")).toBe(855);
  });
  it("takes 20% off add-ons yearly", () => {
    expect(addonPrice({ id: "starter", name: "", monthly: 49, sub: "" }, "yearly")).toBe(470);
  });
});

describe("Checklist", () => {
  it("shows microsite items only on site plans and module items only when modules apply", () => {
    const ids = (p: string, a: "none" | "starter" = "none") => visibleChecklist(planById(p)!, a).map((i) => i.id);
    expect(ids("listing")).not.toContain("cover");
    expect(ids("page")).toContain("cover");
    expect(ids("page")).not.toContain("page2");
    expect(ids("plus")).toContain("page2");
    expect(ids("page")).not.toContain("forms");
    expect(ids("page", "starter")).toContain("forms");
    expect(ids("plus")).toContain("forms");
  });
});

describe("parseEnquiry", () => {
  it("accepts a good enquiry and lowercases the email", () => {
    const r = parseEnquiry(base);
    expect(r.ok && r.value.email).toBe("pat@example.com");
  });
  it("rejects missing names and bad emails", () => {
    expect(parseEnquiry({ ...base, business: "" }).ok).toBe(false);
    expect(parseEnquiry({ ...base, email: "nope" }).ok).toBe(false);
    expect(parseEnquiry({ ...base, plan: "free-lunch" }).ok).toBe(false);
  });
  it("drops yearly on the free plan, add-ons where modules are included, and unknown checklist ids", () => {
    const free = parseEnquiry({ ...base, plan: "listing", billing: "yearly" });
    expect(free.ok && free.value.billing).toBe("monthly");
    const plus = parseEnquiry({ ...base, addon: "growth" });
    expect(plus.ok && plus.value.addon).toBe("none");
    const ids = parseEnquiry({ ...base, ready: ["name", "name", "bogus"] });
    expect(ids.ok && ids.value.ready).toEqual(["name"]);
  });
});

describe("enquiryEmail", () => {
  it("summarises the plan, totals and checklist", () => {
    const r = parseEnquiry(base);
    if (!r.ok) throw new Error("bad");
    const { subject, text } = enquiryEmail(r.value);
    expect(subject).toContain("Harbor Line Plumbing");
    expect(text).toContain("Due at launch: $288");
    expect(text).toContain("[x] Business name");
    expect(text).toContain("2 of ");
  });
});

describe("plan card small print (monthly is always the headline)", () => {
  const card = (id: string) => priceSmallPrint(planById(id)!);
  it("says the free listing has no fee and no minimum", () => {
    expect(card("listing")).toEqual(["No setup fee, no minimum term."]);
  });
  it("shows the yearly price under Hub Page", () => {
    expect(card("page")).toEqual(["or $279/year ($23.25/mo, save $69). No setup fee."]);
  });
  it("shows the yearly price and keeps the monthly setup visible on Plus and Pro", () => {
    expect(card("plus")).toEqual(["$199 one-time setup on monthly.", "or $855/year ($71.25/mo, save $213, $199 setup waived yearly)."]);
    expect(card("pro")).toEqual(["$199 one-time setup on monthly.", "or $1,525/year ($127.08/mo, save $383, $199 setup waived yearly)."]);
  });
});

import { describe, expect, it } from "vitest";
import { joinSlugCandidates, parseJoin } from "./join";

const cats = new Set(["plumbing", "landscaping"]);
const good = { name: " Sam  Lee ", business: "Harbor Line Plumbing", email: "Sam@Example.com", phone: "302-555-0100", city: "Dover", region: "DE", category: "plumbing" };

describe("parseJoin", () => {
  it("cleans a valid signup", () => {
    const r = parseJoin(good, cats);
    expect(r).toEqual({ ok: true, value: { name: "Sam Lee", business: "Harbor Line Plumbing", email: "sam@example.com", phone: "302-555-0100", city: "Dover", region: "DE", category: "plumbing" } });
  });
  it("drops a category that isn't active", () => {
    const r = parseJoin({ ...good, category: "casino" }, cats);
    expect(r.ok && r.value.category).toBe("");
  });
  it("requires name, business, a real email and a town", () => {
    expect(parseJoin({ ...good, name: "" }, cats).ok).toBe(false);
    expect(parseJoin({ ...good, business: "  " }, cats).ok).toBe(false);
    expect(parseJoin({ ...good, email: "nope" }, cats).ok).toBe(false);
    expect(parseJoin({ ...good, city: "" }, cats).ok).toBe(false);
  });
  it("allows no phone but rejects a short one", () => {
    expect(parseJoin({ ...good, phone: "" }, cats).ok).toBe(true);
    expect(parseJoin({ ...good, phone: "123" }, cats).ok).toBe(false);
  });
  it("ignores non-string input", () => {
    expect(parseJoin(null, cats).ok).toBe(false);
    expect(parseJoin({ ...good, name: 42 }, cats).ok).toBe(false);
  });
});

describe("joinSlugCandidates", () => {
  it("tries the name, then name + town, then random suffixes", () => {
    let n = 0;
    const out = joinSlugCandidates("Harbor Line Plumbing", "Dover", () => `r${++n}`);
    expect(out).toEqual(["harbor-line-plumbing", "harbor-line-plumbing-dover", "harbor-line-plumbing-r1", "harbor-line-plumbing-r2"]);
  });
  it("copes with names too short for an address", () => {
    const out = joinSlugCandidates("AB", "Dover", () => "x1");
    expect(out[0]).toBe("ab-dover");
    expect(out.every((s) => /^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$/.test(s))).toBe(true);
  });
  it("copes with a name with no letters or numbers", () => {
    const out = joinSlugCandidates("&&", "", () => "x1");
    expect(out).toEqual(["business-x1"]);
  });
});

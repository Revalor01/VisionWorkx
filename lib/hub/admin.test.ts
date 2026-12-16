import { describe, expect, it } from "vitest";
import { checkSubdomain, hasAdminSecret, monthKeys, pageParams, parseCreate, parsePatch, parsePlacement, slugify } from "./admin";

const SECRET = "s".repeat(40);

describe("hasAdminSecret", () => {
  it("needs the exact bearer secret", () => {
    expect(hasAdminSecret(`Bearer ${SECRET}`, SECRET)).toBe(true);
    expect(hasAdminSecret(`bearer ${SECRET}`, SECRET)).toBe(true);
    expect(hasAdminSecret(`Bearer ${SECRET}x`, SECRET)).toBe(false);
    expect(hasAdminSecret(null, SECRET)).toBe(false);
    expect(hasAdminSecret(SECRET, SECRET)).toBe(false); // the "Bearer " prefix is required
    expect(hasAdminSecret("Bearer ", "")).toBe(false);
    expect(hasAdminSecret("Bearer short", "short")).toBe(false); // too-short secrets never count
    expect(hasAdminSecret(`Bearer ${SECRET}`, undefined)).toBe(false);
  });
});

describe("parseCreate", () => {
  it("fills sensible defaults", () => {
    const r = parseCreate({ business_name: "Joe's Plumbing & Heating", owner_email: "JOE@Example.com", categories: ["plumbing", "plumbing"] });
    expect(r).toEqual({
      ok: true,
      value: expect.objectContaining({ slug: "joes-plumbing-heating", tier: "listing", template_key: "trades", owner_email: "joe@example.com", categories: ["plumbing"], workspace_slug: null }),
    });
  });
  it("refuses bad input", () => {
    expect(parseCreate({}).ok).toBe(false);
    expect(parseCreate({ business_name: "A", slug: "Bad Slug" }).ok).toBe(false);
    expect(parseCreate({ business_name: "Acme", tier: "gold" }).ok).toBe(false);
    expect(parseCreate({ business_name: "Acme", template_key: "x" }).ok).toBe(false);
    expect(parseCreate({ business_name: "Acme", owner_email: "nope" }).ok).toBe(false);
    expect(parseCreate({ business_name: "Acme", categories: ["a", "b", "c", "d"] }).ok).toBe(false);
    expect(parseCreate({ business_name: "!!" }).ok).toBe(false); // nothing to make a slug from
  });
});

describe("parsePatch", () => {
  it("accepts the allowed fields only", () => {
    expect(parsePatch({ status: "paused", tier: "pro", subdomain: "Joes", veteran_owned: true })).toEqual({
      ok: true,
      value: { status: "paused", tier: "pro", subdomain: "joes", veteran_owned: true },
    });
    expect(parsePatch({ subdomain: null })).toEqual({ ok: true, value: { subdomain: null } });
    expect(parsePatch({ slug: "new" }).ok).toBe(false); // slug can't change
    expect(parsePatch({ status: "deleted" }).ok).toBe(false);
    expect(parsePatch({ subdomain: "admin" }).ok).toBe(false);
    expect(parsePatch({ subdomain: "a.b" }).ok).toBe(false);
    expect(parsePatch({ veteran_owned: "yes" }).ok).toBe(false);
  });
  it("checkSubdomain", () => {
    expect(checkSubdomain("joes-plumbing")).toBeNull();
    expect(checkSubdomain("-joes")).not.toBeNull();
    expect(checkSubdomain("www")).toMatch(/reserved/);
  });
});

describe("parsePlacement", () => {
  const now = new Date("2026-12-16T12:00:00Z");
  it("takes days or ends_at", () => {
    expect(parsePlacement({ slug: "acme", type: "featured", days: 30 }, now)).toEqual({
      ok: true,
      value: { slug: "acme", type: "featured", category_slug: null, starts_at: "2026-12-16T12:00:00.000Z", ends_at: "2027-01-15T12:00:00.000Z" },
    });
    expect(parsePlacement({ slug: "acme", type: "category_top", category_slug: "plumbing", ends_at: "2027-01-01" }, now).ok).toBe(true);
  });
  it("refuses bad placements", () => {
    expect(parsePlacement({ slug: "acme", type: "category_top", days: 7 }, now).ok).toBe(false);
    expect(parsePlacement({ slug: "acme", type: "banner", days: 7 }, now).ok).toBe(false);
    expect(parsePlacement({ slug: "acme", type: "featured" }, now).ok).toBe(false);
    expect(parsePlacement({ slug: "acme", type: "featured", ends_at: "2026-12-01" }, now).ok).toBe(false);
    expect(parsePlacement({ slug: "acme", type: "featured", days: 400 }, now).ok).toBe(false);
  });
});

describe("helpers", () => {
  it("slugify", () => expect(slugify("Café Délice")).toBe("cafe-delice"));
  it("pageParams", () => {
    expect(pageParams(new URLSearchParams("limit=500"))).toEqual({ limit: 50, before: null });
    expect(pageParams(new URLSearchParams("limit=10&before=2026-12-01"))).toEqual({ limit: 10, before: "2026-12-01T00:00:00.000Z" });
  });
  it("monthKeys", () => expect(monthKeys(3, new Date("2026-01-15T00:00:00Z"))).toEqual(["2025-11", "2025-12", "2026-01"]));
});

import { describe, expect, it } from "vitest";
import { draftFromLive, draftImages, mediaPrefix, ownMediaPath, validateDraft, type DraftContext } from "./editor";

const WS = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const PREFIX = mediaPrefix("https://db.test/");
const IMG = `${PREFIX}${WS}/33333333-3333-4333-8333-333333333333.jpg`;

const ctx = (over: Partial<DraftContext> = {}): DraftContext => ({
  tier: "microsite",
  workspaceId: WS,
  mediaPrefix: PREFIX,
  publishedImages: new Set(["https://cdn.example.com/old.jpg"]),
  categorySlugs: new Set(["plumbing", "hvac", "electrical", "retail"]),
  current: { template_key: "trades", theme: { preset: "established" }, veteran_owned: false },
  ...over,
});
const good = () => ({
  profile: { business_name: " Acme ", phone: "(302) 555-0100", email: "a@b.co", website_url: "acme.com", show_address: false, service_area: ["Dover", "Dover", "Camden"], socials: { facebook: "https://facebook.com/acme", evil: "https://x.y" }, logo_url: IMG, hero_url: "https://cdn.example.com/old.jpg" },
  hours: { mon: [["13:00", "17:00"], ["08:00", "12:00"]], sat: [] },
  template_key: "food_retail",
  theme: { preset: "bistro" },
  categories: ["hvac", "plumbing", "unknown"],
  sections: [{ type: "services", content: { items: [{ name: "Drains" }, { name: "" }] } }, { type: "gallery", visible: false, content: { images: [{ url: IMG, alt: "Van" }] } }, { type: "bogus" }],
});

describe("validateDraft", () => {
  it("tidies a good draft", () => {
    const r = validateDraft(good(), ctx());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.draft.profile.business_name).toBe("Acme");
    expect(r.draft.profile.website_url).toBe("https://acme.com");
    expect(r.draft.profile.service_area).toEqual(["Dover", "Camden"]);
    expect(r.draft.profile.socials).toEqual({ facebook: "https://facebook.com/acme" });
    expect(r.draft.hours).toEqual({ mon: [["08:00", "12:00"], ["13:00", "17:00"]] });
    expect(r.draft.categories).toEqual(["hvac", "plumbing"]);
    expect(validateDraft({ ...good(), profile: { ...good().profile, veteran_owned: true } }, ctx()).ok && r.draft.profile.veteran_owned).toBe(false);
    expect(r.draft.template_key).toBe("food_retail");
    expect(r.draft.theme).toEqual({ preset: "bistro" });
    expect(r.draft.sections.map((s) => [s.type, s.visible])).toEqual([["services", true], ["gallery", false]]);
    expect(r.draft.sections[0].content.items).toEqual([{ name: "Drains", description: "" }]);
  });

  it("rejects bad hours with a plain message", () => {
    const bad = (hours: unknown) => validateDraft({ ...good(), hours }, ctx());
    expect(bad({ tue: [["17:00", "09:00"]] })).toEqual({ ok: false, errors: ["Tuesday: closing time must be after opening time."] });
    expect(bad({ wed: [["09:00", "13:00"], ["12:00", "17:00"]] })).toMatchObject({ ok: false, errors: ["Wednesday: the two time ranges overlap."] });
    expect(bad({ thu: [["9am", "5pm"]] })).toMatchObject({ ok: false });
    expect(bad({ fri: [["08:00", "09:00"], ["10:00", "11:00"], ["12:00", "13:00"]] })).toMatchObject({ ok: false });
  });

  it("only accepts photos from the owner's own folder or already-live ones", () => {
    const withLogo = (logo_url: string) => validateDraft({ ...good(), profile: { ...good().profile, logo_url } }, ctx());
    expect(withLogo(`${PREFIX}${OTHER}/33333333-3333-4333-8333-333333333333.jpg`).ok).toBe(false);
    expect(withLogo("https://evil.example.com/x.jpg").ok).toBe(false);
    expect(withLogo(`${PREFIX}${WS}/../${OTHER}/x.jpg`).ok).toBe(false);
    expect(withLogo("").ok).toBe(true);
  });

  it("enforces the plan", () => {
    const r = validateDraft(good(), ctx({ tier: "listing" }));
    expect(r).toMatchObject({ ok: false });
    if (r.ok) return;
    expect(r.errors[0]).toMatch(/plan doesn't include a "gallery"/);
    const listing = validateDraft({ ...good(), sections: [] }, ctx({ tier: "listing" }));
    // Listing tier has no microsite: template/theme stay as they are.
    expect(listing.ok && listing.draft.template_key).toBe("trades");
    expect(listing.ok && listing.draft.theme).toEqual({ preset: "established" });
  });

  it("rejects junk", () => {
    expect(validateDraft({ ...good(), profile: { ...good().profile, business_name: "" } }, ctx()).ok).toBe(false);
    expect(validateDraft({ ...good(), profile: { ...good().profile, email: "nope" } }, ctx()).ok).toBe(false);
    expect(validateDraft({ ...good(), profile: { ...good().profile, website_url: "javascript:alert(1)" } }, ctx()).ok).toBe(false);
    expect(validateDraft({ ...good(), profile: { ...good().profile, socials: { facebook: "http://fb.com/x" } } }, ctx()).ok).toBe(false);
    expect(validateDraft({ ...good(), categories: ["hvac", "plumbing", "electrical", "retail"] }, ctx()).ok).toBe(false);
    expect(validateDraft({ ...good(), template_key: "nope" }, ctx()).ok).toBe(false);
    expect(validateDraft(null, ctx()).ok).toBe(false);
  });

  it("falls back to the template's first theme for a preset from another template", () => {
    const r = validateDraft({ ...good(), theme: { preset: "established" } }, ctx());
    expect(r.ok && r.draft.theme).toEqual({ preset: "bakery" });
  });
});

describe("helpers", () => {
  it("ownMediaPath only matches the workspace's own folder", () => {
    expect(ownMediaPath(IMG, { mediaPrefix: PREFIX, workspaceId: WS })).toBe(`${WS}/33333333-3333-4333-8333-333333333333.jpg`);
    expect(ownMediaPath(IMG, { mediaPrefix: PREFIX, workspaceId: OTHER })).toBeNull();
  });

  it("draftFromLive + draftImages", () => {
    const d = draftFromLive(
      { business_name: "A", tagline: null, about: null, phone: null, email: null, website_url: null, street: null, city: "Dover", region: "DE", postal_code: null, show_address: true, service_area: [], socials: {}, veteran_owned: false, logo_url: IMG, hero_url: null, hours: {}, template_key: "weird", theme: {} },
      [{ type: "gallery", visible: true, content: { images: [{ url: "https://x/y.jpg" }] }, position: 20 }, { type: "faq", visible: true, content: {}, position: 10 }],
      ["plumbing"],
    );
    expect(d.template_key).toBe("trades");
    expect(d.theme.preset).toBe("established");
    expect(d.sections.map((s) => s.type)).toEqual(["faq", "gallery"]);
    expect(draftImages(d)).toEqual([IMG, "https://x/y.jpg"]);
  });
});

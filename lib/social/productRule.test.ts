import { describe, expect, it } from "vitest";
import { applyProductRule, placeLink, productOfUrl, resolvePostProduct, withOpeningLine } from "@/lib/social/productRule";

const post = (o: Partial<{ link_url: string | null; hook: string | null; caption: string; video: boolean }> = {}) => ({ link_url: null, hook: null, caption: "", video: false, ...o });

describe("productOfUrl", () => {
  it("reads the products-site #fragment or a product subdomain", () => {
    expect(productOfUrl("https://products.revalorllc.com/wellness#sanctum")).toBe("sanctum");
    expect(productOfUrl("https://products.revalorllc.com/business#revalor_consulting")).toBe("consulting");
    expect(productOfUrl("https://sanctum.revalorllc.com/start")).toBe("sanctum");
    expect(productOfUrl("https://products.revalorllc.com/wellness")).toBeNull();
    expect(productOfUrl(null)).toBeNull();
  });
});

describe("resolvePostProduct", () => {
  it("prefers the link, then the brand's product named first, then the brand's only product", () => {
    expect(resolvePostProduct(post({ link_url: "https://products.revalorllc.com/wellness#elevate", caption: "Sanctum..." }), "Revalor Wellness")).toBe("elevate");
    expect(resolvePostProduct(post({ caption: "Elevate flips that. Unlike Sanctum..." }), "Revalor Wellness")).toBe("elevate");
    expect(resolvePostProduct(post({ caption: "Watch this." }), "VisionWorkx")).toBe("visionworkx");
  });
  it("can't tell when a multi-product brand names none", () => {
    expect(resolvePostProduct(post({ caption: "Some days the chatter doesn't stop." }), "Revalor Wellness")).toBeNull();
    expect(resolvePostProduct(post({ caption: "5 things to never paste into AI." }), "Revalor LLC")).toBeNull();
  });
});

describe("applyProductRule", () => {
  it("swaps a brand-page link for the product's page", () => {
    const r = applyProductRule(post({ link_url: "https://products.revalorllc.com/wellness", caption: "Sanctum gives you a few minutes a day." }), "Revalor Wellness");
    expect(r).toMatchObject({ ok: true, product: "sanctum", link: "https://products.revalorllc.com/wellness#sanctum" });
  });
  it("keeps a link that already points at the product", () => {
    const r = applyProductRule(post({ link_url: "https://sanctum.revalorllc.com/?src=fb", caption: "Sanctum is free." }), "Revalor Wellness");
    expect(r.ok && r.link).toBe("https://sanctum.revalorllc.com/?src=fb");
  });
  it("names the product in a video's title and the visible start of the caption", () => {
    const caption = "Here's what most resolutions get wrong: they ask you to change everything at once, all at the same time, forever and ever. Elevate works differently.";
    const r = applyProductRule(post({ link_url: "https://products.revalorllc.com/wellness#elevate", hook: "Self-improvement needs one short cycle.", caption, video: true }), "Revalor Wellness");
    expect(r.ok && r.hook).toBe("Elevate: Self-improvement needs one short cycle.");
    expect(r.ok && r.caption.startsWith("Elevate — try it free.\n\n")).toBe(true);
  });
  it("leaves copy alone when the product is already up front", () => {
    const r = applyProductRule(post({ hook: "Sanctum for veterans", caption: "Sanctum gives you a few minutes.", video: true }), "Revalor Wellness");
    expect(r).toMatchObject({ ok: true, hook: "Sanctum for veterans", caption: "Sanctum gives you a few minutes." });
  });
  it("blocks a post that promotes no product", () => {
    expect(applyProductRule(post({ caption: "Ever notice AI getting worse the longer a chat goes on?" }), "Revalor LLC").ok).toBe(false);
  });
});

describe("withOpeningLine", () => {
  const hook = "The hardest part of leading isn't the decision itself.";
  it("opens a Facebook post with its hook", () => {
    expect(withOpeningLine("Proactive gives you daily prompts.", hook, "proactive")).toBe(`${hook}\n\nProactive gives you daily prompts.`);
  });
  it("keeps the product in what people see first (the 2026-12-24 post that lost its opening line)", () => {
    const body = "That's what this does, one honest prompt a day, whether you run a congregation or a small team. Proactive is free.";
    const rule = applyProductRule(post({ link_url: "https://products.revalorllc.com/business#proactive", hook, caption: body }), "Revalor LLC");
    if (!rule.ok) throw new Error(rule.reason);
    expect(withOpeningLine(rule.caption, rule.hook, rule.product)).toBe(`Proactive — try it free.\n\n${hook}\n\n${body}`);
  });
  it("drops the added product line when the hook already names the product", () => {
    expect(withOpeningLine("Proactive — try it free.\n\nBody.", "Proactive helps you decide.", "proactive")).toBe("Proactive helps you decide.\n\nBody.");
  });
  it("never repeats a hook the caption already has, and copes with no hook", () => {
    expect(withOpeningLine(`${hook}\n\nProactive.`, hook, "proactive")).toBe(`${hook}\n\nProactive.`);
    expect(withOpeningLine("The hardest part of leading isn\u2019t the decision itself! Proactive.", hook.replace("'", "\u2019"), "proactive")).toBe("The hardest part of leading isn\u2019t the decision itself! Proactive.");
    expect(withOpeningLine("Proactive.", null, "proactive")).toBe("Proactive.");
    expect(withOpeningLine("Proactive.", "  ", "proactive")).toBe("Proactive.");
  });
});

describe("placeLink", () => {
  const go = "https://go.revalorllc.com/go/abc";
  it("adds the link at the end when the text has none", () => {
    expect(placeLink("Hello.\n\n#tag", go)).toBe(`Hello.\n\n#tag\n\n${go}`);
  });
  it("swaps a products-site link for the tracked one instead of adding a second", () => {
    expect(placeLink("Start: https://products.revalorllc.com/wellness#elevate.\n\n#tag", go)).toBe(`Start: ${go}.\n\n#tag`);
  });
  it("never overwrites the AI quiz or the site's other pages", () => {
    for (const url of ["https://products.revalorllc.com/ai-quiz?src=facebook", "https://products.revalorllc.com/business/blog", "https://products.revalorllc.com/visionworkx/waitlist"]) {
      expect(placeLink(`Try this: ${url}`, go)).toBe(`Try this: ${url}\n\n${go}`);
    }
  });
  it("takes the whole link, and only real links to the site", () => {
    expect(placeLink("Go https://products.revalorllc.com/business?c=a:b&next=/x#proactive now", go)).toBe(`Go ${go} now`);
    for (const text of ["hi@products.revalorllc.com", "https://example.com/?to=https://products.revalorllc.com/business"]) {
      expect(placeLink(text, go)).toBe(`${text}\n\n${go}`);
    }
  });
  it("keeps the characters around the link", () => {
    expect(placeLink("**https://products.revalorllc.com/business#proactive**", go)).toBe(`**${go}**`);
    expect(placeLink("Products.revalorllc.com/business#proactive\u2014free to start", go)).toBe(`${go}\u2014free to start`);
    expect(placeLink("(https://products.revalorllc.com/kids?utm_source=x#mindbit), now", go)).toBe(`(${go}), now`);
    expect(placeLink("Visit https://products.revalorllc.com.", go)).toBe(`Visit ${go}.`);
  });
  it("leaves links to other sites alone", () => {
    expect(placeLink("See https://directory.revalorllc.com/join", go)).toBe(`See https://directory.revalorllc.com/join\n\n${go}`);
  });
});

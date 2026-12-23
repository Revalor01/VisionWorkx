import { describe, expect, it } from "vitest";
import { hubHosts, hubHref, hubOrigin, hubRewritePath, hubUrl, isHubHost } from "./host";
import { can, sectionAllowed } from "./tiers";
import { cleanHours, formatTime, hasHours, hoursRows } from "./hours";
import { directionsHref, displayAddress, mailtoHref, safeHttpUrl, telHref } from "./format";
import { breadcrumbJsonLd, jsonLdScript, localBusinessJsonLd, schemaType } from "./jsonld";
import { parseSection, sectionsFor } from "./sections";
import { robotsTxt, sitemapXml } from "./sitemap";
import { cleanQuery, pinFirst, toListing } from "./data";
import type { HubListing, HubSection } from "./types";

const listing = (over: Partial<HubListing> = {}): HubListing => ({
  workspace_id: "w1",
  slug: "acme-plumbing",
  business_name: "Acme Plumbing",
  tier: "listing",
  status: "active",
  template_key: "trades",
  subdomain: null,
  theme: {},
  tagline: "Fast, friendly plumbing",
  about: null,
  phone: "(302) 555-0101",
  email: null,
  website_url: "https://acme.example",
  street: "1 Main St",
  city: "Dover",
  region: "DE",
  postal_code: "19901",
  show_address: true,
  service_area: ["Dover", "Smyrna"],
  hours: { mon: [["08:00", "17:00"]] },
  socials: { facebook: "https://facebook.com/acme" },
  logo_url: null,
  hero_url: null,
  veteran_owned: true,
  is_sample: false,
  updated_at: "2026-12-16T10:00:00Z",
  ...over,
});

describe("host routing", () => {
  it("defaults to directory.revalorllc.com and reads HUB_HOSTS", () => {
    expect(hubHosts(undefined)).toEqual(["directory.revalorllc.com"]);
    expect(hubHosts(" Hub.Example.com. , other.test ")).toEqual(["hub.example.com", "other.test"]);
    expect(isHubHost("directory.revalorllc.com", hubHosts(undefined))).toBe(true);
    expect(isHubHost("vision-workx.vercel.app", hubHosts(undefined))).toBe(false);
    expect(isHubHost(null)).toBe(false);
  });

  it("rewrites every Hub-host path under /hub", () => {
    expect(hubRewritePath("/")).toBe("/hub");
    expect(hubRewritePath("/b/acme")).toBe("/hub/b/acme");
    expect(hubRewritePath("/admin")).toBe("/hub/admin");
    expect(hubRewritePath("/hub/b/acme")).toBe("/hub/b/acme");
    expect(hubRewritePath("/hubcap")).toBe("/hub/hubcap");
  });

  it("builds links for either host", () => {
    expect(hubHref("/b/acme", true)).toBe("/b/acme");
    expect(hubHref("/b/acme", false)).toBe("/hub/b/acme");
    expect(hubHref("/", false)).toBe("/hub");
    expect(hubHref("/", true)).toBe("/");
  });

  it("canonical origin falls back on a bad value", () => {
    expect(hubOrigin(undefined)).toBe("https://directory.revalorllc.com");
    expect(hubOrigin("https://hub.example.com/")).toBe("https://hub.example.com");
    expect(hubOrigin("javascript:alert(1)")).toBe("https://directory.revalorllc.com");
    expect(hubUrl("/b/x", "https://h.test")).toBe("https://h.test/b/x");
    expect(hubUrl("/", "https://h.test")).toBe("https://h.test");
  });
});

describe("tiers", () => {
  it("matches the brief's feature table", () => {
    expect(can("listing", "profile")).toBe(true);
    expect(can("listing", "click_actions")).toBe(true);
    expect(can("listing", "microsite")).toBe(false);
    expect(can("listing", "contact_form")).toBe(false);
    expect(can("microsite", "microsite")).toBe(true);
    expect(can("microsite", "custom_domain")).toBe(false);
    expect(can("microsite", "included_module")).toBe(false);
    expect(can({ tier: "pro" }, "custom_domain")).toBe(true);
    expect(can({ tier: "pro" }, "included_module")).toBe(true);
  });

  it("gives Listing only the basic sections", () => {
    expect(sectionAllowed("listing", "services")).toBe(true);
    expect(sectionAllowed("listing", "faq")).toBe(true);
    expect(sectionAllowed("listing", "gallery")).toBe(false);
    expect(sectionAllowed("microsite", "gallery")).toBe(true);
  });
});

describe("hours", () => {
  it("drops malformed ranges", () => {
    expect(cleanHours({ mon: [["08:00", "17:00"], ["9", "5"], ["18:00", "07:00"]], tue: "x", xyz: [["01:00", "02:00"]] })).toEqual({
      mon: [["08:00", "17:00"]],
    });
    expect(cleanHours(null)).toEqual({});
    expect(hasHours({})).toBe(false);
  });

  it("formats for people", () => {
    expect(formatTime("08:00")).toBe("8:00 AM");
    expect(formatTime("00:30")).toBe("12:30 AM");
    expect(formatTime("12:00")).toBe("12:00 PM");
    expect(formatTime("17:45")).toBe("5:45 PM");
    const rows = hoursRows({ mon: [["08:00", "12:00"], ["13:00", "17:00"]] });
    expect(rows[0]).toEqual(["Monday", "8:00 AM – 12:00 PM, 1:00 PM – 5:00 PM"]);
    expect(rows[6]).toEqual(["Sunday", "Closed"]);
  });
});

describe("format", () => {
  it("makes tel links only from plausible numbers", () => {
    expect(telHref("(302) 555-0101")).toBe("tel:3025550101");
    expect(telHref("+1 302 555 0101")).toBe("tel:+13025550101");
    expect(telHref("call us")).toBeNull();
    expect(telHref(null)).toBeNull();
  });

  it("hides the street when show_address is off", () => {
    expect(displayAddress(listing())).toBe("1 Main St, Dover, DE 19901");
    expect(displayAddress(listing({ show_address: false }))).toBe("Dover, DE");
    expect(directionsHref(listing({ show_address: false }))).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=Dover%2C%20DE",
    );
    expect(directionsHref(listing({ street: null, city: null, region: null, postal_code: null }))).toBeNull();
  });

  it("only builds plain mailto links", () => {
    expect(mailtoHref("owner@acme.example")).toBe("mailto:owner@acme.example");
    expect(mailtoHref("a@b.com?body=hi")).toBeNull();
    expect(mailtoHref("not-an-email")).toBeNull();
  });

  it("only allows http(s) links", () => {
    expect(safeHttpUrl("javascript:alert(1)")).toBeNull();
    expect(safeHttpUrl("not a url")).toBeNull();
    expect(safeHttpUrl("https://x.test/a")).toBe("https://x.test/a");
  });
});

describe("JSON-LD", () => {
  it("builds a LocalBusiness Google can read", () => {
    const d = localBusinessJsonLd(listing(), [{ slug: "plumbing" }], "https://hub.test/b/acme-plumbing");
    expect(d["@type"]).toBe("Plumber");
    expect(d.name).toBe("Acme Plumbing");
    expect(d.telephone).toBe("(302) 555-0101");
    expect(d.address).toEqual({
      "@type": "PostalAddress",
      addressCountry: "US",
      streetAddress: "1 Main St",
      addressLocality: "Dover",
      addressRegion: "DE",
      postalCode: "19901",
    });
    expect(d.openingHoursSpecification).toEqual([
      { "@type": "OpeningHoursSpecification", dayOfWeek: "https://schema.org/Monday", opens: "08:00", closes: "17:00" },
    ]);
    expect(d.sameAs).toEqual(["https://acme.example/", "https://facebook.com/acme"]);
    expect(d.areaServed).toHaveLength(2);
  });

  it("leaves the street out when hidden and defaults the type", () => {
    const d = localBusinessJsonLd(listing({ show_address: false, socials: { x: "javascript:1" } }), [], "https://hub.test/b/a");
    expect(d["@type"]).toBe("LocalBusiness");
    expect(d.address).toEqual({ "@type": "PostalAddress", addressCountry: "US", addressLocality: "Dover", addressRegion: "DE" });
    expect(d.sameAs).toEqual(["https://acme.example/"]);
    expect(schemaType([{ slug: "unknown" }, { slug: "auto" }])).toBe("AutoRepair");
  });

  it("can't break out of its script tag", () => {
    expect(jsonLdScript({ name: "</script><script>alert(1)</script>" })).not.toContain("</script>");
    expect(breadcrumbJsonLd([{ name: "Hub", url: "https://h" }])).toMatchObject({ itemListElement: [{ position: 1 }] });
  });
});

describe("sections", () => {
  const s = (type: HubSection["type"], content: Record<string, unknown>, position = 0): HubSection => ({ id: type, type, position, content });

  it("parses and drops junk", () => {
    expect(parseSection(s("services", { items: [{ name: "Drains" }, { description: "no name" }, "x"] }))).toEqual({
      type: "services",
      title: "Services",
      items: [{ name: "Drains", description: "" }],
    });
    expect(parseSection(s("faq", { items: [{ question: "Q?" }] }))).toBeNull();
    expect(parseSection(s("gallery", { images: [{ url: "http://insecure" }, { url: "javascript:x" }, { url: "https://ok.test/a.jpg", alt: "A" }] }))).toEqual({
      type: "gallery",
      title: "Our work",
      images: [{ url: "https://ok.test/a.jpg", alt: "A" }],
    });
  });

  it("filters by tier and keeps order", () => {
    const all = [
      s("gallery", { images: [{ url: "https://ok.test/a.jpg" }] }, 1),
      s("faq", { items: [{ question: "Q?", answer: "A" }] }, 2),
      s("services", { items: [{ name: "Drains" }] }, 0),
    ];
    expect(sectionsFor("listing", all).map((x) => x.type)).toEqual(["services", "faq"]);
    expect(sectionsFor("pro", all).map((x) => x.type)).toEqual(["services", "gallery", "faq"]);
  });
});

describe("sitemap and robots", () => {
  it("lists home, search, categories and listings", () => {
    const xml = sitemapXml("https://hub.test", [{ slug: "a&b", updated_at: "2026-12-01T00:00:00Z" }], [{ slug: "plumbing" }]);
    expect(xml).toContain("<loc>https://hub.test</loc>");
    expect(xml).toContain("<loc>https://hub.test/c/plumbing</loc>");
    expect(xml).toContain("<loc>https://hub.test/for-business</loc>");
    expect(xml).toContain("<loc>https://hub.test/pricing</loc>");
    expect(xml).toContain("<loc>https://hub.test/join</loc>");
    expect(xml).toContain("<loc>https://hub.test/b/a&amp;b</loc><lastmod>2026-12-01</lastmod>");
    expect(robotsTxt("https://hub.test")).toContain("Sitemap: https://hub.test/sitemap.xml");
  });
});

describe("data helpers", () => {
  it("caps search text", () => {
    expect(cleanQuery("  plumber   dover ")).toBe("plumber dover");
    expect(cleanQuery(["a", "b"])).toBe("a");
    expect(cleanQuery(undefined)).toBe("");
    expect(cleanQuery("x".repeat(500))).toHaveLength(100);
  });

  it("puts placed listings first", () => {
    const rows = [{ workspace_id: "a" }, { workspace_id: "b" }, { workspace_id: "c" }];
    expect(pinFirst(rows, ["c"]).map((r) => r.workspace_id)).toEqual(["c", "a", "b"]);
  });

  it("flattens categories with the primary first", () => {
    const l = toListing({
      ...listing(),
      hours: { mon: [["bad", "x"]] },
      vw_hub_listing_categories: [
        { is_primary: false, vw_hub_categories: { id: "2", slug: "hvac", name: "HVAC", description: null, position: 2 } },
        { is_primary: true, vw_hub_categories: { id: "1", slug: "plumbing", name: "Plumbing", description: null, position: 1 } },
        { is_primary: false, vw_hub_categories: null },
      ],
    } as never);
    expect(l.categories.map((c) => c.slug)).toEqual(["plumbing", "hvac"]);
    expect(l.hours).toEqual({});
    expect("vw_hub_listing_categories" in l).toBe(false);
  });
});

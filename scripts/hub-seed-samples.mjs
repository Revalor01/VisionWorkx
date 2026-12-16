#!/usr/bin/env node
// Seeds Revalor Hub with sample listings so the directory isn't empty before real
// clients join. Every row is clearly fictional:
//   * workspace slugs start "hub-sample-", billing_status 'comped' (never billed)
//   * listings have is_sample = true → badged "Sample listing", noindex, left out of the sitemap
//   * phone numbers use the reserved 555-01xx fiction range; no emails, websites or photos
//
// Safe to re-run: it only creates what's missing and never deletes anything.
// Removing the samples later is a separate step that needs the owner's OK.
//
// Usage: node --env-file=.env.local scripts/hub-seed-samples.mjs   (Node 22+)
//        Add --dry-run to print what it would do.
//        --sites: also give the Microsite/Pro samples their microsite address and preset
//        theme (only rows with is_sample = true are ever updated).
import { createClient } from "@supabase/supabase-js";

const URL = process.env.MODULES_SUPABASE_URL ?? process.env.NEXT_PUBLIC_MODULES_SUPABASE_URL;
const SERVICE = process.env.MODULES_SUPABASE_SERVICE_ROLE_KEY;
if (!URL || !SERVICE) {
  console.error("Set MODULES_SUPABASE_URL (or NEXT_PUBLIC_MODULES_SUPABASE_URL) and MODULES_SUPABASE_SERVICE_ROLE_KEY");
  process.exit(2);
}
const DRY = process.argv.includes("--dry-run");
const db = createClient(URL, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });

const weekdays = (open, close) => Object.fromEntries(["mon", "tue", "wed", "thu", "fri"].map((d) => [d, [[open, close]]]));

const SAMPLES = [
  {
    slug: "harbor-line-plumbing", name: "Harbor Line Plumbing", tier: "microsite", veteran: true,
    categories: ["plumbing"], city: "Dover", postal: "19901", street: "100 Sample Way", phone: "(302) 555-0101",
    tagline: "Leaks, drains and water heaters — fixed right the first time.",
    about: "A sample listing showing how a trades business looks on Revalor Hub. Family-run plumbing serving Kent County with upfront pricing and same-day service.",
    area: ["Dover", "Camden", "Smyrna"], hours: { ...weekdays("07:00", "18:00"), sat: [["08:00", "12:00"]] },
    sections: [
      { type: "services", content: { items: [
        { name: "Drain cleaning", description: "Kitchen, bath and main-line clogs cleared." },
        { name: "Water heaters", description: "Repair and replacement, tank and tankless." },
        { name: "Leak repair", description: "Pipes, fixtures and slab leaks." },
        { name: "Emergency service", description: "Burst pipe? Call any time." },
      ] } },
      { type: "testimonials", content: { items: [{ quote: "Showed up on time and fixed it in an hour.", author: "Sample customer" }] } },
      { type: "faq", content: { items: [{ question: "Do you charge for estimates?", answer: "No — estimates are free in our service area." }] } },
      { type: "cta", content: { title: "Need a plumber today?", text: "Same-day appointments most weekdays." } },
    ],
    placements: [{ type: "featured" }, { type: "category_top", category: "plumbing" }],
  },
  {
    slug: "bright-current-electric", name: "Bright Current Electric", tier: "listing", veteran: true,
    categories: ["electrical", "contractors"], city: "Wilmington", postal: "19801", street: "200 Sample Ave", phone: "(302) 555-0102",
    tagline: "Licensed electricians for homes and small businesses.",
    about: "A sample listing. Panel upgrades, EV chargers, lighting and code corrections across New Castle County.",
    area: ["Wilmington", "Newark", "New Castle"], hours: weekdays("08:00", "17:00"),
    sections: [
      { type: "services", content: { items: [{ name: "Panel upgrades" }, { name: "EV charger installs" }, { name: "Lighting" }] } },
      // Listing tier shows only the basic sections, so this one stays hidden on the page.
      { type: "testimonials", content: { items: [{ quote: "Neat, quick and fairly priced.", author: "Sample customer" }] } },
    ],
    placements: [{ type: "featured" }],
  },
  {
    slug: "first-state-comfort-hvac", name: "First State Comfort HVAC", tier: "pro", veteran: false,
    categories: ["hvac"], city: "Newark", postal: "19711", street: "300 Sample Rd", phone: "(302) 555-0103",
    tagline: "Heating and cooling done right, all year round.",
    about: "A sample listing. Furnace and heat-pump installs, AC tune-ups and maintenance plans.",
    area: ["Newark", "Bear", "Glasgow"], hours: { ...weekdays("07:30", "17:30"), sat: [["09:00", "13:00"]] },
    sections: [
      { type: "services", content: { items: [{ name: "Heat pumps" }, { name: "Furnace repair" }, { name: "AC tune-ups" }, { name: "Maintenance plans" }] } },
      { type: "faq", content: { items: [{ question: "How often should I service my system?", answer: "Once a year for heating and once for cooling." }] } },
    ],
    placements: [],
  },
  {
    slug: "coastal-greens-landscaping", name: "Coastal Greens Landscaping", tier: "listing", veteran: true,
    categories: ["landscaping"], city: "Lewes", postal: "19958", street: null, showAddress: false, phone: "(302) 555-0104",
    tagline: "Lawn care, planting and hardscapes in eastern Sussex.",
    about: "A sample listing for a service-area business: it shows the town it's based in, not a street address.",
    area: ["Lewes", "Rehoboth Beach", "Milton"], hours: { ...weekdays("07:00", "16:00") },
    sections: [{ type: "services", content: { items: [{ name: "Weekly mowing" }, { name: "Mulch and planting" }, { name: "Patios and walkways" }] } }],
    placements: [],
  },
  {
    slug: "spotless-shore-cleaning", name: "Spotless Shore Cleaning", tier: "listing", veteran: false,
    categories: ["cleaning"], city: "Rehoboth Beach", postal: "19971", street: null, showAddress: false, phone: "(302) 555-0105",
    tagline: "Home and rental turnover cleaning.",
    about: "A sample listing. Weekly, deep and vacation-rental turnover cleans.",
    area: ["Rehoboth Beach", "Dewey Beach", "Lewes"], hours: { ...weekdays("08:00", "18:00"), sat: [["08:00", "16:00"]] },
    sections: [],
    placements: [],
  },
  {
    slug: "blue-hen-bookkeeping", name: "Blue Hen Bookkeeping", tier: "microsite", veteran: true,
    categories: ["professional-services"], city: "Middletown", postal: "19709", street: "400 Sample Ct", phone: "(302) 555-0106",
    tagline: "Monthly bookkeeping and payroll for small businesses.",
    about: "A sample listing for a professional-services business.",
    area: ["Middletown", "Odessa", "Townsend"], hours: weekdays("09:00", "17:00"),
    sections: [
      { type: "services", content: { items: [{ name: "Monthly bookkeeping" }, { name: "Payroll" }, { name: "Year-end prep" }] } },
      { type: "faq", content: { items: [{ question: "Do you work remotely?", answer: "Yes — most clients never need to visit the office." }] } },
    ],
    placements: [],
  },
  {
    slug: "sunrise-corner-bakery", name: "Sunrise Corner Bakery", tier: "microsite", veteran: false,
    categories: ["food-drink", "retail"], city: "Milford", postal: "19963", street: "500 Sample St", phone: "(302) 555-0107",
    tagline: "Fresh bread, pastries and coffee every morning.",
    about: "A sample listing for a food and retail business.",
    area: ["Milford"], hours: { tue: [["06:30", "14:00"]], wed: [["06:30", "14:00"]], thu: [["06:30", "14:00"]], fri: [["06:30", "14:00"]], sat: [["07:00", "13:00"]] },
    sections: [
      { type: "services", content: { title: "Menu highlights", items: [{ name: "Sourdough loaves" }, { name: "Cinnamon rolls" }, { name: "Drip and espresso" }] } },
      { type: "testimonials", content: { items: [{ quote: "Best cinnamon rolls in Sussex.", author: "Sample customer" }] } },
    ],
    placements: [],
  },
];

const must = (res, what) => {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data;
};

const cats = must(await db.from("vw_hub_categories").select("id, slug"), "categories");
const catId = Object.fromEntries(cats.map((c) => [c.slug, c.id]));
if (!cats.length) throw new Error("No categories — apply the vw_hub_directory migration first.");

const DAY = 24 * 3600 * 1000;
for (const s of SAMPLES) {
  const wsSlug = `hub-sample-${s.slug}`.slice(0, 48).replace(/-+$/, "");
  let ws = must(await db.from("vw_workspaces").select("id").eq("slug", wsSlug).maybeSingle(), `find ${wsSlug}`);
  if (!ws) {
    console.log(`${DRY ? "would create" : "creating"} workspace ${wsSlug}`);
    if (DRY) continue;
    ws = must(
      await db.from("vw_workspaces").insert({ name: `Sample: ${s.name}`, slug: wsSlug, billing_status: "comped" }).select("id").single(),
      `create ${wsSlug}`,
    );
  }

  const existing = must(await db.from("vw_hub_listings").select("workspace_id").eq("workspace_id", ws.id).maybeSingle(), "find listing");
  if (existing) {
    console.log(`skip ${s.slug} (listing exists)`);
    continue;
  }
  console.log(`${DRY ? "would create" : "creating"} listing ${s.slug}`);
  if (DRY) continue;

  must(
    await db.from("vw_hub_listings").insert({
      workspace_id: ws.id, slug: s.slug, business_name: s.name, tier: s.tier, status: "active",
      template_key: s.categories[0] === "food-drink" ? "food_retail" : s.categories[0] === "professional-services" ? "professional" : "trades",
      tagline: s.tagline, about: s.about, phone: s.phone, street: s.street, city: s.city, region: "DE",
      postal_code: s.postal, show_address: s.showAddress ?? true, service_area: s.area, hours: s.hours,
      veteran_owned: s.veteran, is_sample: true,
    }),
    `insert listing ${s.slug}`,
  );
  must(
    await db.from("vw_hub_listing_categories").insert(
      s.categories.map((c, i) => ({ workspace_id: ws.id, category_id: catId[c], is_primary: i === 0 })),
    ),
    `categories ${s.slug}`,
  );
  if (s.sections.length) {
    must(
      await db.from("vw_hub_sections").insert(s.sections.map((sec, i) => ({ workspace_id: ws.id, type: sec.type, position: i, content: sec.content }))),
      `sections ${s.slug}`,
    );
  }
  for (const p of s.placements) {
    must(
      await db.from("vw_hub_placements").insert({
        workspace_id: ws.id, type: p.type, category_id: p.category ? catId[p.category] : null,
        starts_at: new Date().toISOString(), ends_at: new Date(Date.now() + 365 * DAY).toISOString(),
      }),
      `placement ${s.slug}`,
    );
  }
}
// Phase 2: microsite addresses + preset themes for the Microsite/Pro samples.
const SITES = {
  "harbor-line-plumbing": { subdomain: "test", theme: { preset: "established" } },
  "first-state-comfort-hvac": { subdomain: "firststate", theme: { preset: "industrial" } },
  "blue-hen-bookkeeping": { subdomain: "bluehen", theme: { preset: "classic" } },
  "sunrise-corner-bakery": { subdomain: "sunrise", theme: { preset: "bakery" } },
};
if (process.argv.includes("--sites")) {
  for (const [slug, v] of Object.entries(SITES)) {
    console.log(`${DRY ? "would set" : "setting"} ${slug} → ${v.subdomain}.sites.revalorllc.com (${v.theme.preset})`);
    if (DRY) continue;
    must(await db.from("vw_hub_listings").update(v).eq("slug", slug).eq("is_sample", true), `site ${slug}`);
  }
}
console.log(DRY ? "Dry run done." : "Done.");

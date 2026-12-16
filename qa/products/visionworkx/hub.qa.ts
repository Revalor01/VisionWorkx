import { expect, qa } from "../../lib/qa";
import { modulesAdmin } from "../../lib/modules";

// Revalor Hub: the public directory of client businesses, served at /hub on the app
// host (and at the root of hub.revalorllc.com). Profiles are created on the qaWorkspace
// fixture (is_test, deleted after the test — the listing goes with it).

async function addListing(workspaceId: string, status: "active" | "draft", extra: Record<string, unknown> = {}) {
  const slug = `qa-hub-${status}-${Date.now().toString(36)}`;
  const { error } = await modulesAdmin().from("vw_hub_listings").insert({
    workspace_id: workspaceId,
    slug,
    business_name: `QA Hub ${status}`,
    status,
    tagline: "Automated QA listing — safe to ignore.",
    phone: "(302) 555-0199",
    street: "1 QA Way",
    city: "Dover",
    region: "DE",
    postal_code: "19901",
    hours: { mon: [["08:00", "17:00"]] },
    ...extra,
  });
  if (error) throw new Error(`QA hub listing: ${error.message}`);
  return slug;
}

qa({ id: "visionworkx/hub/home", area: "Revalor Hub", title: "Hub home shows search and categories", smoke: true, mobile: true }, async ({ page }) => {
  await page.goto("/hub");
  await expect(page.getByRole("search")).toBeVisible();
  await expect(page.getByTestId("hub-categories").getByRole("link").first()).toBeVisible();
});

qa({ id: "visionworkx/hub/profile", area: "Revalor Hub", title: "An active profile renders with call link and structured data" }, async ({ page, qaWorkspace }) => {
  const slug = await addListing(qaWorkspace.id, "active");
  await page.goto(`/hub/b/${slug}`);
  await expect(page.getByRole("heading", { level: 1, name: "QA Hub active" })).toBeVisible();
  await expect(page.getByTestId("hub-actions").getByRole("link", { name: /Call/ })).toHaveAttribute("href", "tel:3025550199");
  const ld = await page.locator('script[type="application/ld+json"]').allTextContents();
  const business = ld.map((t) => JSON.parse(t)).find((d) => d.name === "QA Hub active");
  expect(business?.address?.addressLocality).toBe("Dover");
  expect(business?.openingHoursSpecification?.[0]?.opens).toBe("08:00");
});

qa({ id: "visionworkx/hub/draft-hidden", area: "Revalor Hub", title: "A draft listing is not public" }, async ({ page, qaWorkspace }) => {
  const slug = await addListing(qaWorkspace.id, "draft");
  const res = await page.goto(`/hub/b/${slug}`);
  expect(res?.status()).toBe(404);
});

qa({ id: "visionworkx/hub/search", area: "Revalor Hub", title: "Search finds a listing by name" }, async ({ page, qaWorkspace }) => {
  const slug = await addListing(qaWorkspace.id, "active");
  await page.goto(`/hub/search?q=${encodeURIComponent("QA Hub active")}`);
  await expect(page.getByTestId("hub-results").locator(`a[href$="/b/${slug}"]`)).toBeVisible();
});

qa({ id: "visionworkx/hub/sitemap", area: "Revalor Hub", title: "Hub sitemap and robots are served" }, async ({ request }) => {
  const sm = await request.get("/hub/sitemap.xml");
  expect(sm.status()).toBe(200);
  expect(await sm.text()).toContain("<urlset");
  const rb = await request.get("/hub/robots.txt");
  expect(await rb.text()).toContain("Sitemap:");
});

qa({ id: "visionworkx/hub/microsite", area: "Revalor Hub", title: "A Microsite-tier business gets its one-page site", mobile: true }, async ({ page, qaWorkspace }) => {
  const sub = `qa${Date.now().toString(36)}`;
  const slug = await addListing(qaWorkspace.id, "active", { tier: "microsite", subdomain: sub, template_key: "food_retail", theme: { preset: "bistro" } });
  await page.goto(`/sites/${slug}`);
  await expect(page.getByTestId("microsite")).toHaveAttribute("data-template", "food_retail");
  await expect(page.getByRole("heading", { level: 1, name: "QA Hub active" })).toBeVisible();
  await expect(page.getByTestId("site-hero-call")).toHaveAttribute("href", "tel:3025550199");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://${sub}.sites.revalorllc.com`);
});

qa({ id: "visionworkx/hub/microsite-tier-gate", area: "Revalor Hub", title: "A Listing-tier business has no microsite" }, async ({ page, qaWorkspace }) => {
  const slug = await addListing(qaWorkspace.id, "active", { tier: "listing", subdomain: `qa${Date.now().toString(36)}` });
  const res = await page.goto(`/sites/${slug}`);
  expect(res?.status()).toBe(404);
});

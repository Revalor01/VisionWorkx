import { expect, qa, test } from "../../lib/qa";
import { createTestWorkspace, memberApi, modulesAdmin, signIn, target } from "../../lib/modules";

// The QA suite's own visits never count in Hub usage numbers (app/hub/e/route.ts skips this header).
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-revalor-qa": "1" });
});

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

qa({ id: "visionworkx/hub/nav-get-listed-free", area: "Revalor Hub", title: "Get Listed FREE is in the header on desktop and mobile; the menu opens", mobile: true }, async ({ page }) => {
  await page.goto("/hub");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your business deserves to be discovered.");
  const cta = page.getByTestId("hub-cta-get-listed");
  await expect(cta).toBeVisible();
  await expect(cta).toHaveAttribute("href", /\/join$/);
  const menu = page.getByRole("button", { name: "Open menu" });
  if (await menu.isVisible()) {
    await menu.click();
    await expect(page.getByRole("link", { name: "For Business" }).last()).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Open menu" })).toBeFocused();
  } else {
    await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Veteran-Owned" })).toBeVisible();
  }
});

qa({ id: "visionworkx/hub/for-business-pricing", area: "Revalor Hub", title: "For Business and Plans & Pricing pages show the live plan prices", mobile: true }, async ({ page }) => {
  await page.goto("/hub/for-business");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("deserves to be discovered");
  await page.goto("/hub/pricing");
  await expect(page.getByTestId("pricing-listing")).toContainText("Free");
  await expect(page.getByTestId("pricing-page")).toContainText("$29");
  await expect(page.getByTestId("pricing-plus")).toContainText("$855/year");
  await expect(page.getByTestId("pricing-pro")).toContainText("$159");
});

qa({ id: "visionworkx/hub/join-form", area: "Revalor Hub", title: "Free signup (/join) asks for the basics and won't send without the Terms box", mobile: true }, async ({ page }) => {
  // Never submits: a real signup creates an account and emails a sign-in link.
  await page.goto("/hub/join");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Get your business listed free.");
  const form = page.getByTestId("join-form");
  await form.getByLabel("Your name").fill("QA Tester");
  await form.getByLabel("Business name").fill("QA Hub Join");
  await form.getByLabel("Email").fill("qa-join@example.com");
  await form.getByLabel("Town or city").fill("Dover");
  await page.getByTestId("join-submit").click();
  await expect(form.getByRole("alert")).toContainText("agree to the Terms");
  await expect(form.getByRole("link", { name: "Terms of Service" })).toHaveAttribute("href", /\/terms$/);
  await expect(page.getByTestId("join-done")).toHaveCount(0);
});

qa({ id: "visionworkx/hub/usage-beacons", area: "Revalor Hub", title: "Usage counts: pricing view, Get Listed click and a profile's Call tap send a beacon (QA visits aren't stored)", mobile: true }, async ({ page }) => {
  const beacon = (event: string) =>
    page.waitForRequest((r) => /\/hub\/e$|\/e$/.test(new URL(r.url()).pathname) && r.method() === "POST" && (r.postData() ?? "").includes(`"${event}"`), { timeout: 10_000 });
  await Promise.all([beacon("hub_pricing_viewed"), page.goto("/hub/pricing")]);
  const view = beacon("hub_profile_view");
  await page.goto("/hub/b/harbor-line-plumbing");
  const sent = await view;
  expect(JSON.parse(sent.postData() ?? "{}")).toEqual({ event: "hub_profile_view", slug: "harbor-line-plumbing", source: "profile" });
  // Nothing personal goes out: just the event, the listing and where on the page.
  const res = await page.request.post("/hub/e", { data: { event: "hub_signup_completed" }, headers: { "x-revalor-qa": "1" } });
  expect(res.status()).toBe(204);
  await page.goto("/hub");
  const click = beacon("hub_cta_get_listed_click");
  await page.getByTestId("hub-hero-get-listed").click();
  expect(JSON.parse((await click).postData() ?? "{}")).toMatchObject({ event: "hub_cta_get_listed_click" });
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

qa({ id: "visionworkx/hub/designs", area: "Revalor Hub", title: "Each stored template shows its page design" }, async ({ page, qaWorkspace }) => {
  // trades -> Bold, professional -> Professional, food_retail -> Showcase. Unknown keys fall back to Classic (covered by unit tests).
  const slug = await addListing(qaWorkspace.id, "active", { template_key: "professional", tier: "microsite" });
  await page.goto(`/hub/b/${slug}`);
  await expect(page.locator("article[data-design]")).toHaveAttribute("data-design", "professional");
  await expect(page.getByRole("heading", { level: 1, name: "QA Hub active" })).toBeVisible();
});

qa(
  { id: "visionworkx/hub/free-look-preview", area: "Revalor Hub", title: "A free listing stays Standard, and its owner can preview a paid look" },
  async ({ page, context, qaWorkspace }) => {
    const slug = await addListing(qaWorkspace.id, "active", { template_key: "trades", tier: "listing" });
    await page.goto(`/hub/b/${slug}`);
    await expect(page.locator("article[data-design]")).toHaveAttribute("data-design", "classic");

    await signIn(context, qaWorkspace.owner);
    await page.goto(`${target()}/workspace/${qaWorkspace.slug}/hub`);
    await page.getByTestId("hub-tab-look").click();
    await expect(page.getByTestId("hub-look-locked")).toBeVisible();
    const href = await page.getByTestId("hub-look-try-trades-industrial").getAttribute("href");
    await page.goto(`${target()}${href}`);
    await expect(page.locator("article[data-design]")).toHaveAttribute("data-design", "bold");
    await expect(page.getByText("nothing is saved")).toBeVisible();

    await page.goto(`/hub/b/${slug}`);
    await expect(page.locator("article[data-design]")).toHaveAttribute("data-design", "classic");
  },
);

qa({ id: "visionworkx/hub/town-search", area: "Revalor Hub", title: "Home search box takes a service and a town", mobile: true }, async ({ page }) => {
  await page.goto("/hub");
  await page.getByLabel("Service or business").fill("plumber");
  await page.getByLabel("Town").fill("Dover");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page).toHaveURL(/q=plumber/);
  await expect(page).toHaveURL(/town=Dover/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("plumber Dover");
});

qa({ id: "visionworkx/hub/get-listed", area: "Revalor Hub", title: "Get listed page shows plans and totals", mobile: true }, async ({ page }) => {
  await page.goto("/hub/get-listed");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Get your business on Revalor Hub");
  await page.getByTestId("plan-plus").getByRole("button").click();
  await expect(page.getByTestId("gl-due")).toHaveText("$288");
  await page.getByRole("button", { name: /^Yearly/ }).click();
  await expect(page.getByTestId("gl-due")).toHaveText("$855");
});

qa({ id: "visionworkx/hub/microsite-vs-website", area: "Revalor Hub", title: "Microsite vs website page compares costs from live prices", mobile: true }, async ({ page }) => {
  await page.goto("/hub/microsite-vs-website");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("fraction of what a full website costs");
  await expect(page.getByTestId("mv-hero-hub")).toHaveText("$348");
  await expect(page.getByTestId("mv-save")).toContainText("$1,512");
  await page.getByRole("button", { name: "Over 3 years" }).click();
  await expect(page.getByTestId("mv-save")).toContainText("$1,536");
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

// ── Phase 3: the client editor ──────────────────────────────────────────────

/** A 1×1 PNG, enough for an upload. */
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");

async function removePhotos(workspaceId: string) {
  const bucket = modulesAdmin().storage.from("vw-hub-media");
  const { data } = await bucket.list(workspaceId, { limit: 1000 });
  if (data?.length) await bucket.remove(data.map((f) => `${workspaceId}/${f.name}`));
}

qa(
  { id: "visionworkx/hub/editor-hours-photos", area: "Revalor Hub", title: "A client updates their hours and photos alone, previews, then publishes", smoke: true },
  async ({ page, context, qaWorkspace }) => {
    const slug = await addListing(qaWorkspace.id, "active", { tier: "microsite", subdomain: `qa${Date.now().toString(36)}` });
    try {
      await signIn(context, qaWorkspace.owner);
      await page.goto(`${target()}/workspace/${qaWorkspace.slug}`);
      await page.getByTestId("nav-hub").click();
      await expect(page.getByTestId("hub-editor")).toBeVisible();

      await test.step("change Monday's hours and open Saturday", async () => {
        await page.getByTestId("hub-tab-hours").click();
        await page.getByTestId("hours-mon-from-0").fill("07:00");
        await page.getByTestId("hours-mon-to-0").fill("15:30");
        await page.getByTestId("hours-sat-open").check();
      });
      await test.step("upload a main photo and a gallery photo", async () => {
        await page.getByTestId("hub-tab-photos").click();
        await page.getByTestId("photo-hero-input").setInputFiles({ name: "van.png", mimeType: "image/png", buffer: PNG });
        await expect(page.getByTestId("photo-hero-img")).toHaveAttribute("src", /vw-hub-media/);
        await page.getByTestId("photo-gallery-input").setInputFiles({ name: "job.png", mimeType: "image/png", buffer: PNG });
        await expect(page.getByTestId("gallery-img")).toHaveCount(1);
      });
      await test.step("save a draft: visitors still see the old hours", async () => {
        await page.getByTestId("hub-save").click();
        await expect(page.getByTestId("hub-state")).toHaveText(/Draft saved/);
        const pub = await page.context().newPage();
        await pub.goto(`/hub/b/${slug}`);
        await expect(pub.getByText("8:00 AM – 5:00 PM")).toBeVisible();
        await pub.close();
      });
      await test.step("preview shows the draft", async () => {
        const pv = await page.context().newPage();
        await pv.goto(`${target()}/hub-preview/${qaWorkspace.slug}?view=site`);
        await expect(pv.getByTestId("microsite")).toBeVisible();
        await expect(pv.getByText("7:00 AM – 3:30 PM").first()).toBeVisible();
        await pv.close();
      });
      await test.step("publish: the public page updates", async () => {
        await page.getByTestId("hub-publish").click();
        await expect(page.getByTestId("hub-message")).toHaveText(/live now/);
        await page.goto(`/hub/b/${slug}`);
        await expect(page.getByText("7:00 AM – 3:30 PM")).toBeVisible();
        await expect(page.getByText("9:00 AM – 5:00 PM")).toBeVisible(); // Saturday
        await page.goto(`/sites/${slug}`);
        await expect(page.locator('img[src*="vw-hub-media"]').first()).toBeVisible();
      });
    } finally {
      await removePhotos(qaWorkspace.id);
    }
  },
);

qa({ id: "visionworkx/hub/editor-checks", area: "Revalor Hub", title: "The editor refuses bad hours, other plans' sections and other businesses" }, async ({ qaWorkspace }) => {
  const other = await createTestWorkspace(`hub-other-${Date.now()}`);
  const api = await memberApi(qaWorkspace.owner);
  try {
    await addListing(qaWorkspace.id, "active", { tier: "listing" });
    await addListing(other.id, "active");
    const base = { profile: { business_name: "QA" }, hours: {}, categories: [], sections: [] };
    const badHours = await api.put(`/api/workspace/${qaWorkspace.slug}/hub/draft`, { data: { ...base, hours: { mon: [["17:00", "09:00"]] } } });
    expect(badHours.status()).toBe(400);
    expect((await badHours.json()).error).toMatch(/Monday: closing time must be after opening time/);
    const gallery = await api.put(`/api/workspace/${qaWorkspace.slug}/hub/draft`, { data: { ...base, sections: [{ type: "gallery", content: {} }] } });
    expect(gallery.status()).toBe(400);
    const foreignPhoto = await api.put(`/api/workspace/${qaWorkspace.slug}/hub/draft`, {
      data: { ...base, profile: { business_name: "QA", logo_url: "https://evil.example.com/x.png" } },
    });
    expect(foreignPhoto.status()).toBe(400);
    const ok = await api.put(`/api/workspace/${qaWorkspace.slug}/hub/draft`, { data: base });
    expect(ok.status()).toBe(200);
    for (const path of ["draft", "publish", "upload"]) {
      const res = await api.fetch(`/api/workspace/${other.slug}/hub/${path}`, { method: path === "draft" ? "PUT" : "POST", data: base });
      expect([403, 404]).toContain(res.status());
    }
    const otherName = (await modulesAdmin().from("vw_hub_listings").select("business_name").eq("workspace_id", other.id).single()).data?.business_name;
    expect(otherName).toBe("QA Hub active");
  } finally {
    await api.dispose();
    await other.cleanup();
  }
});

qa({ id: "visionworkx/hub/terms-clickwrap", area: "Revalor Hub", title: "Get listed needs the Terms box ticked; legal pages are published", mobile: true }, async ({ page }) => {
  await page.goto("/hub/get-listed");
  const send = page.getByRole("button", { name: "Send to Revalor" });
  const box = page.getByLabel(/I have read and agree to the/);
  await expect(box).not.toBeChecked();
  await expect(send).toBeDisabled();
  await expect(page.getByTestId("gl-minimum")).toContainText("3-month minimum");
  await box.check();
  await expect(send).toBeEnabled();
  // Changing the plan clears the agreement: it was given for a different order.
  await page.getByTestId("plan-plus").getByRole("button").click();
  await expect(box).not.toBeChecked();
  await expect(send).toBeDisabled();
  await page.getByRole("button", { name: /^Yearly/ }).click();
  await expect(page.getByTestId("gl-minimum")).toHaveCount(0);
  for (const path of ["/hub/terms", "/hub/terms/2026-12-19", "/hub/privacy", "/hub/prohibited-businesses"]) {
    await page.goto(path);
    await expect(page.getByTestId("legal-body")).toBeVisible();
  }
  await page.goto("/hub/terms/1999-01-01");
  await expect(page.getByTestId("legal-body")).toHaveCount(0);
});

qa({ id: "visionworkx/hub/pay-unknown-token", area: "Revalor Hub", title: "A made-up payment link shows not found" }, async ({ page }) => {
  const res = await page.goto("/hub/pay/not-a-real-token-0000000000000000");
  expect(res?.status()).toBe(404);
});

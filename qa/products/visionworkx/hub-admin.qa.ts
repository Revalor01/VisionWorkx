import { request } from "@playwright/test";
import { expect, qa, test } from "../../lib/qa";
import { memberApi, modulesAdmin, signIn, target } from "../../lib/modules";

// The QA suite's own visits never count in Hub usage numbers (app/hub/e/route.ts skips this header).
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-revalor-qa": "1" });
});

// Revalor Hub admin API (HUB_ADMIN_API.md): bearer HUB_ADMIN_SECRET or the operator's
// admin sign-in. The tenant created here is marked is_test at once and deleted after.

const SECRET = process.env.HUB_ADMIN_SECRET ?? "";

async function adminApi(token = SECRET) {
  return request.newContext({ baseURL: target(), extraHTTPHeaders: { Authorization: `Bearer ${token}` } });
}

qa({ id: "visionworkx/hub/admin-api-auth", area: "Revalor Hub", title: "The Hub admin API refuses anyone without the admin key" }, async ({ qaWorkspace }) => {
  const anon = await request.newContext({ baseURL: target() });
  const wrong = await adminApi("x".repeat(48));
  const client = await memberApi(qaWorkspace.owner);
  try {
    for (const ctx of [anon, wrong, client]) {
      expect((await ctx.get("/api/admin/hub/tenants")).status()).toBe(401);
      expect((await ctx.post("/api/admin/hub/tenants", { data: { business_name: "Nope" } })).status()).toBe(401);
    }
  } finally {
    await Promise.all([anon.dispose(), wrong.dispose(), client.dispose()]);
  }
});

qa({ id: "visionworkx/hub/admin-api-lifecycle", area: "Revalor Hub", title: "Admin API: create, go live, change plan, feature, leads, analytics, pause" }, async ({ page }) => {
  test.skip(!SECRET, "HUB_ADMIN_SECRET isn't set for this run");
  const api = await adminApi();
  const slug = `qa-hub-admin-${Date.now().toString(36)}`;
  let workspaceId: string | null = null;
  try {
    await test.step("create (starts as not live)", async () => {
      const res = await api.post("/api/admin/hub/tenants", { data: { business_name: "QA Hub Admin", slug, tier: "microsite", categories: ["plumbing"], city: "Dover", region: "DE" } });
      expect(res.status()).toBe(201);
      const body = await res.json();
      workspaceId = body.tenant.workspace_id;
      await modulesAdmin().from("vw_workspaces").update({ is_test: true }).eq("id", workspaceId);
      expect(body.tenant.status).toBe("draft");
      expect((await api.post("/api/admin/hub/tenants", { data: { business_name: "Dup", slug } })).status()).toBe(409);
    });
    await test.step("list and detail", async () => {
      const list = await (await api.get(`/api/admin/hub/tenants?q=QA%20Hub%20Admin&tests=include`)).json();
      expect(list.tenants.some((t: { slug: string }) => t.slug === slug)).toBe(true);
      const d = await (await api.get(`/api/admin/hub/tenants/${slug}`)).json();
      expect(d.tenant.categories[0]).toMatchObject({ slug: "plumbing", primary: true });
      expect((await api.get("/api/admin/hub/tenants/qa-no-such-tenant")).status()).toBe(404);
    });
    await test.step("go live and change plan", async () => {
      const res = await api.patch(`/api/admin/hub/tenants/${slug}`, { data: { status: "active", tier: "pro" } });
      expect(res.status()).toBe(200);
      expect((await res.json()).tenant).toMatchObject({ status: "active", tier: "pro" });
      expect((await page.goto(`/hub/b/${slug}`))?.status()).toBe(200);
      expect((await api.patch(`/api/admin/hub/tenants/${slug}`, { data: { subdomain: "admin" } })).status()).toBe(400);
      expect((await api.patch(`/api/admin/hub/tenants/${slug}`, { data: { slug: "other" } })).status()).toBe(400);
    });
    await test.step("feature it, then end the placement", async () => {
      const res = await api.post("/api/admin/hub/placements", { data: { slug, type: "featured", days: 1 } });
      expect(res.status()).toBe(201);
      const { placement } = await res.json();
      expect(placement.live).toBe(true);
      const live = await (await api.get(`/api/admin/hub/placements?slug=${slug}`)).json();
      expect(live.placements).toHaveLength(1);
      const ended = await api.patch(`/api/admin/hub/placements/${placement.id}`, { data: { end: true } });
      expect((await ended.json()).placement.live).toBe(false);
      expect((await (await api.get(`/api/admin/hub/placements?slug=${slug}`)).json()).placements).toHaveLength(0);
    });
    await test.step("leads and analytics", async () => {
      const leads = await (await api.get(`/api/admin/hub/tenants/${slug}/leads`)).json();
      expect(leads).toEqual({ leads: [], next_before: null });
      const a = await (await api.get(`/api/admin/hub/tenants/${slug}/analytics?months=3`)).json();
      expect(a.months).toHaveLength(3);
      expect(a.tracking.page_events).toBe(true);
      // Months before tracking began are blank, never a made-up 0; tracked months are real counts.
      for (const m of a.months) {
        if (m.month < a.tracking.since) expect(m.views).toBeNull();
        else expect(typeof m.views).toBe("number");
      }
    });
    await test.step("pause hides it", async () => {
      await api.patch(`/api/admin/hub/tenants/${slug}`, { data: { status: "paused" } });
      expect((await page.goto(`/hub/b/${slug}`))?.status()).toBe(404);
    });
  } finally {
    if (workspaceId) await modulesAdmin().from("vw_workspaces").delete().eq("id", workspaceId);
    await api.dispose();
  }
});

qa({ id: "visionworkx/hub/review-flow", area: "Revalor Hub", title: "Free listing: owner submits, Revalor sends it back with a note, owner resubmits, Revalor approves and it goes live" }, async ({ page, context, qaWorkspace }) => {
  test.skip(!SECRET, "HUB_ADMIN_SECRET isn't set for this run");
  const api = await adminApi();
  const owner = await memberApi(qaWorkspace.owner);
  const slug = `qa-hub-review-${Date.now().toString(36)}`;
  try {
    // Shaped like a fresh /join signup: private draft, incomplete, no description or category yet.
    const { error } = await modulesAdmin().from("vw_hub_listings").insert({
      workspace_id: qaWorkspace.id, slug, business_name: "QA Hub Review", status: "draft", review_status: "incomplete", signup_source: "join", city: "Dover", region: "DE", phone: "(302) 555-0199",
    });
    if (error) throw new Error(error.message);

    await test.step("an unfinished listing can't be submitted and isn't public", async () => {
      const res = await owner.post(`/api/workspace/${qaWorkspace.slug}/hub/submit`, { data: {} });
      expect(res.status()).toBe(400);
      expect((await res.json()).gaps).toEqual(expect.arrayContaining(["A category"]));
      expect((await page.goto(`/hub/b/${slug}`))?.status()).toBe(404);
      expect((await api.post(`/api/admin/hub/tenants/${slug}/review`, { data: { action: "send_back", note: "x" } })).status()).toBe(409);
    });

    await test.step("owner finishes it and submits from the Hub tab", async () => {
      const { data: cat } = await modulesAdmin().from("vw_hub_categories").select("id").eq("slug", "plumbing").single();
      await modulesAdmin().from("vw_hub_listings").update({ about: "Automated QA listing used to test the review flow. Safe to ignore." }).eq("workspace_id", qaWorkspace.id);
      await modulesAdmin().from("vw_hub_listing_categories").insert({ workspace_id: qaWorkspace.id, category_id: cat!.id, is_primary: true });
      await signIn(context, qaWorkspace.owner);
      await page.goto(`${target()}/workspace/${qaWorkspace.slug}/hub`);
      await expect(page.getByTestId("hub-review-card")).toContainText("Finish your listing");
      await page.getByTestId("hub-submit-review").click();
      await expect(page.getByTestId("hub-review-card")).toContainText("Submitted for review");
      await expect(page.getByTestId("hub-submit-review")).toHaveCount(0);
      expect((await owner.post(`/api/workspace/${qaWorkspace.slug}/hub/submit`, { data: {} })).status()).toBe(409);
    });

    await test.step("the review queue lists it; Revalor sends it back with a note", async () => {
      const q = await (await api.get("/api/admin/hub/tenants?review=pending&tests=include")).json();
      expect(q.tenants.some((t: { slug: string }) => t.slug === slug)).toBe(true);
      expect((await api.post(`/api/admin/hub/tenants/${slug}/review`, { data: { action: "send_back" } })).status()).toBe(400);
      const res = await api.post(`/api/admin/hub/tenants/${slug}/review`, { data: { action: "send_back", note: "Please add your hours." } });
      expect(res.status()).toBe(200);
      expect((await res.json()).tenant.review_status).toBe("needs_changes");
      await page.reload();
      await expect(page.getByTestId("hub-review-card")).toContainText("Please add your hours.");
    });

    await test.step("usage numbers are real counts (0 for a new listing), never blanks for tracked months", async () => {
      const a = await (await api.get(`/api/admin/hub/tenants/${slug}/analytics?months=1`)).json();
      expect(a.tracking.page_events).toBe(true);
      expect(a.months[0]).toMatchObject({ views: 0, calls: 0, directions: 0, website_clicks: 0 });
      const f = await (await api.get("/api/admin/hub/funnel?days=7")).json();
      expect(Object.keys(f.events)).toContain("hub_signup_completed");
    });

    await test.step("owner resubmits; Revalor approves and it goes live", async () => {
      await page.getByTestId("hub-submit-review").click();
      await expect(page.getByTestId("hub-review-card")).toContainText("Submitted for review");
      const res = await api.post(`/api/admin/hub/tenants/${slug}/review`, { data: { action: "approve" } });
      expect(res.status()).toBe(200);
      expect((await res.json()).tenant).toMatchObject({ status: "active", review_status: "approved" });
      await page.reload();
      await expect(page.getByTestId("hub-review-card")).toContainText("Your listing is live");
      expect((await page.goto(`/hub/b/${slug}`))?.status()).toBe(200);
      expect((await api.post(`/api/admin/hub/tenants/${slug}/review`, { data: { action: "approve" } })).status()).toBe(409);
    });
  } finally {
    await Promise.all([api.dispose(), owner.dispose()]);
  }
});

qa({ id: "visionworkx/hub/upgrade-request", area: "Revalor Hub", title: "Owner asks to upgrade their existing listing: nothing is charged, nothing changes until they pay, and no duplicate requests" }, async ({ page, context, qaWorkspace }) => {
  test.skip(!SECRET, "HUB_ADMIN_SECRET isn't set for this run");
  const api = await adminApi();
  const owner = await memberApi(qaWorkspace.owner);
  const slug = `qa-hub-upgrade-${Date.now().toString(36)}`;
  try {
    const { error } = await modulesAdmin().from("vw_hub_listings").insert({
      workspace_id: qaWorkspace.id, slug, business_name: "QA Hub Upgrade", status: "active", review_status: "approved", tier: "listing", city: "Dover", region: "DE", phone: "(302) 555-0199",
    });
    if (error) throw new Error(error.message);

    await test.step("owner picks a plan on the Hub tab and sends the request", async () => {
      await signIn(context, qaWorkspace.owner);
      await page.goto(`/workspace/${qaWorkspace.slug}/hub`);
      const card = page.getByTestId("hub-upgrade");
      await expect(card).toContainText("Nothing is charged now");
      await card.getByRole("radio", { name: /Hub Plus/ }).click();
      await card.getByRole("button", { name: "Request upgrade" }).click();
      await expect(page.getByTestId("hub-upgrade-pending")).toContainText("Upgrade to Hub Plus");
      await page.reload();
      await expect(page.getByTestId("hub-upgrade-pending")).toBeVisible();
    });

    await test.step("the field-by-field guide opens from the Hub tab and marks what needs an upgrade", async () => {
      await page.getByTestId("hub-help-link").click();
      await expect(page.getByTestId("hub-guide")).toContainText("How your Hub listing works");
      for (const id of ["buttons", "profile", "hours", "photos", "sections", "section-controls", "plans"]) await expect(page.getByTestId(`guide-${id}`)).toBeVisible();
      await expect(page.getByTestId("guide-photos")).toContainText("Hub Page and up · upgrade");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });

    await test.step("it's recorded as an upgrade of THIS listing; the plan hasn't changed", async () => {
      const { data: rows } = await modulesAdmin().from("vw_hub_signups").select("kind, status, tier, workspace_id").eq("workspace_id", qaWorkspace.id);
      expect(rows).toEqual([{ kind: "upgrade", status: "enquiry", tier: "plus", workspace_id: qaWorkspace.id }]);
      const { data: l } = await modulesAdmin().from("vw_hub_listings").select("tier").eq("slug", slug).single();
      expect(l?.tier).toBe("listing");
    });

    await test.step("no second request, from the owner or the admin", async () => {
      expect((await owner.post(`/api/workspace/${qaWorkspace.slug}/hub/upgrade`, { data: { plan: "pro" } })).status()).toBe(409);
      expect((await api.post(`/api/admin/hub/tenants/${slug}/upgrade-link`, { data: { plan: "page" } })).status()).toBe(409);
      expect((await api.post(`/api/admin/hub/tenants/${slug}/upgrade-link`, { data: { plan: "listing" } })).status()).toBe(400);
      expect((await api.post(`/api/admin/hub/tenants/no-such-${slug}/upgrade-link`, { data: { plan: "page" } })).status()).toBe(404);
    });
  } finally {
    await modulesAdmin().from("vw_hub_signups").delete().eq("workspace_id", qaWorkspace.id).eq("kind", "upgrade");
    await Promise.all([api.dispose(), owner.dispose()]);
  }
});

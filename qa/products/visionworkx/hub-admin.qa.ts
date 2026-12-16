import { request } from "@playwright/test";
import { expect, qa, test } from "../../lib/qa";
import { memberApi, modulesAdmin, target } from "../../lib/modules";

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
      expect(a.tracking.page_events).toBe(false);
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

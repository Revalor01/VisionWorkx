import { expect, qa, test } from "../../lib/qa";
import { modulesAdmin, signIn, target } from "../../lib/modules";

// Workspace menu follows what the customer pays for: open, locked with an upgrade
// page, or (demo workspace only) masked by the "View as" bar.

async function addListing(workspaceId: string) {
  const { error } = await modulesAdmin().from("vw_hub_listings").insert({
    workspace_id: workspaceId,
    slug: `qa-views-${Date.now().toString(36)}`,
    business_name: "QA Views",
    status: "active",
    tagline: "Automated QA listing — safe to ignore.",
  });
  if (error) throw new Error(`QA hub listing: ${error.message}`);
}

qa({ id: "visionworkx/views/modules-customer-sees-hub-locked", area: "Workspace menu", title: "A Modules customer keeps Modules open and sees Hub as a locked option" }, async ({ page, context, qaWorkspace }) => {
  await signIn(context, qaWorkspace.owner);
  await page.goto(`${target()}/workspace/${qaWorkspace.slug}`);
  await expect(page.getByTestId("nav-submissions")).toBeVisible();
  await expect(page.getByTestId("nav-emails")).toBeVisible();
  await expect(page.getByTestId("nav-hub-locked")).toBeVisible();
  await expect(page.getByTestId("demo-bar")).toHaveCount(0);
  await page.getByTestId("nav-hub-locked").click();
  await expect(page.getByTestId("upgrade-page")).toContainText("Revalor Hub");
});

test.describe(() => {
  test.use({ workspaceOptions: { billingStatus: "none" } });
  qa({ id: "visionworkx/views/hub-only-landing", area: "Workspace menu", title: "A Hub-only customer lands on the Hub page with Modules locked" }, async ({ page, context, qaWorkspace }) => {
    await addListing(qaWorkspace.id);
    await signIn(context, qaWorkspace.owner);
    await page.goto(`${target()}/workspace/${qaWorkspace.slug}`);
    await expect(page).toHaveURL(new RegExp(`/workspace/${qaWorkspace.slug}/hub$`));
    await expect(page.getByTestId("nav-hub")).toBeVisible();
    await expect(page.getByTestId("nav-emails-locked")).toBeVisible();
    await page.goto(`${target()}/workspace/${qaWorkspace.slug}/emails`);
    await expect(page).toHaveURL(/\/upgrade\/emails$/);
    await expect(page.getByTestId("upgrade-page")).toBeVisible();
  });
});

qa({ id: "visionworkx/views/demo-bar-only-on-demo", area: "Workspace menu", title: "The demo View-as route refuses ordinary workspaces" }, async ({ page, context, qaWorkspace }) => {
  await signIn(context, qaWorkspace.owner);
  const res = await page.request.get(`${target()}/workspace/${qaWorkspace.slug}/demo-view?view=hub`, { maxRedirects: 0 });
  expect(res.status()).toBe(404);
});

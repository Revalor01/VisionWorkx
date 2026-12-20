import { expect, qa } from "../../lib/qa";
import { target } from "../../lib/modules";

// The operator-only workspace preview must never be reachable without the admin check.
qa({ id: "visionworkx/admin/workspace-preview-needs-admin", area: "Admin", title: "The workspace preview is closed to anyone who isn't the operator" }, async ({ page }) => {
  await page.goto(`${target()}/admin/workspaces/revalor-demo`);
  await expect(page).not.toHaveURL(/\/admin\/workspaces\//);
  await expect(page.getByTestId("workspace-preview")).toHaveCount(0);
});

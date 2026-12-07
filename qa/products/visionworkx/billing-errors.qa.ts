import { expect, qa, test } from "../../lib/qa";
import { signIn, target } from "../../lib/modules";

// When opening Stripe checkout fails, the owner sees why, not just "Couldn't open
// billing". Runs only in local runs (npm run qa:local), where the server has price
// IDs but no Stripe key, so checkout fails the same way a misconfigured deploy does.

test.use({ workspaceOptions: { billingStatus: "none" } });

qa(
  { id: "visionworkx/billing/checkout-failure-explained", area: "Plans & billing", title: "A billing setup problem shows a clear message, not a blank error" },
  async ({ page, context, qaWorkspace }) => {
    test.skip(process.env.QA_TARGET_ENV !== "local", "needs a server without a Stripe key (npm run qa:local)");
    await signIn(context, qaWorkspace.owner);
    await page.goto(`${target()}/workspace/${qaWorkspace.slug}/billing`);
    await page.getByRole("button", { name: "Start 14-day free trial" }).first().click();
    const alert = page.getByRole("alert").first();
    await expect(alert).toContainText("Billing isn't set up yet on our side");
    await expect(alert).not.toContainText("Couldn't open billing");
  },
);

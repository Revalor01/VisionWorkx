import { createClient } from "@supabase/supabase-js";
import { expect, qa, test } from "../../lib/qa";
import { modulesAdmin, signIn, target } from "../../lib/modules";

// Workspace sign-in: email + password, and emailed links that work in ANY browser
// (verified on the server, not tied to the browser that asked for them).

async function passwordWorks(email: string, password: string): Promise<boolean> {
  const anon = createClient(process.env.MODULES_SUPABASE_URL!, process.env.NEXT_PUBLIC_MODULES_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await anon.auth.signInWithPassword({ email, password });
  return !error;
}

/** The link our email would contain, made the same way (lib/modules/authLinks.ts). */
async function emailedLink(kind: "sign_in" | "reset", email: string, next: string): Promise<string> {
  const { data, error } = await modulesAdmin().auth.admin.generateLink({ type: "recovery", email });
  if (error || !data.properties?.hashed_token) throw new Error(`generateLink failed: ${error?.message}`);
  const u = new URL("/workspace/auth/verify", target());
  u.searchParams.set("token_hash", data.properties.hashed_token);
  u.searchParams.set("kind", kind);
  u.searchParams.set("next", next);
  return u.toString();
}

qa({ id: "visionworkx/sign-in/password", area: "Sign-in", title: "Owner signs in with email and password", smoke: true }, async ({ page, qaWorkspace }) => {
  await page.goto(`${target()}/workspace/login`);
  await page.getByLabel("Work email").fill(qaWorkspace.owner.email);
  await page.getByLabel("Password").fill(qaWorkspace.owner.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(new RegExp(`/workspace/${qaWorkspace.slug}`));
});

qa({ id: "visionworkx/sign-in/wrong-password", area: "Sign-in", title: "A wrong password shows a clear message" }, async ({ page, qaWorkspace }) => {
  await page.goto(`${target()}/workspace/login`);
  await page.getByLabel("Work email").fill(qaWorkspace.owner.email);
  await page.getByLabel("Password").fill("not-the-right-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "don't match" })).toBeVisible();
  await expect(page).toHaveURL(/\/workspace\/login/);
});

qa({ id: "visionworkx/sign-in/set-password-in-settings", area: "Sign-in", title: "Owner sets a new password in Settings" }, async ({ page, context, qaWorkspace }) => {
  const newPassword = `Qa-set-${Date.now()}`;
  await signIn(context, qaWorkspace.owner);
  await page.goto(`${target()}/workspace/${qaWorkspace.slug}/settings`);
  await test.step("too short is refused", async () => {
    await page.getByLabel(/New password/).fill("short");
    await page.getByLabel("Type it again").fill("short");
    await page.getByRole("button", { name: "Save password" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "at least 10" })).toBeVisible();
  });
  await test.step("a good password saves and works", async () => {
    await page.getByLabel(/New password/).fill(newPassword);
    await page.getByLabel("Type it again").fill(newPassword);
    await page.getByRole("button", { name: "Save password" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Password saved" })).toBeVisible();
    expect(await passwordWorks(qaWorkspace.owner.email, newPassword)).toBe(true);
  });
});

qa(
  { id: "visionworkx/sign-in/reset-link-any-browser", area: "Sign-in", title: "A password-reset link works in a different browser" },
  async ({ browser, qaWorkspace }) => {
    const link = await emailedLink("reset", qaWorkspace.owner.email, "/workspace");
    const fresh = await browser.newContext(); // nothing shared with whoever asked for the link
    const page = await fresh.newPage();
    try {
      await page.goto(link);
      await page.getByRole("button", { name: "Continue to choose a password" }).click();
      await expect(page.getByRole("heading", { name: "Choose a new password" })).toBeVisible();
      const pw = `Qa-reset-${Date.now()}`;
      await page.getByLabel(/New password/).fill(pw);
      await page.getByLabel("Type it again").fill(pw);
      await page.getByRole("button", { name: "Save password" }).click();
      await test.step("the password is accepted (a refusal shows its message here)", async () => {
        const result = page.locator('section[aria-labelledby="pw-title"] p[aria-live]');
        // Success redirects away at once, so either the message or the new page counts. Each read is
        // short: during the redirect the message disappears, and an open-ended read would wait for it forever.
        await expect
          .poll(async () => {
            if (!page.url().includes("set-password")) return "Password saved";
            return (await result.textContent({ timeout: 500 }).catch(() => "")) || "";
          }, { timeout: 15_000 })
          .toContain("Password saved");
      });
      await expect(page).toHaveURL(new RegExp(`/workspace/${qaWorkspace.slug}`));
      expect(await passwordWorks(qaWorkspace.owner.email, pw)).toBe(true);
    } finally {
      await fresh.close();
    }
  },
);

qa(
  { id: "visionworkx/sign-in/email-link-any-browser", area: "Sign-in", title: "An emailed sign-in link works in a different browser, once" },
  async ({ browser, qaWorkspace }) => {
    const link = await emailedLink("sign_in", qaWorkspace.owner.email, `/workspace/${qaWorkspace.slug}/settings`);
    const fresh = await browser.newContext();
    const page = await fresh.newPage();
    try {
      await test.step("opening the link alone doesn't use it (email scanners)", async () => {
        await page.goto(link);
        await page.goto(link);
      });
      await page.getByRole("button", { name: "Continue to my workspace" }).click();
      await expect(page).toHaveURL(new RegExp(`/workspace/${qaWorkspace.slug}/settings`));
      await test.step("the same link can't be used twice", async () => {
        const other = await browser.newContext();
        const p2 = await other.newPage();
        await p2.goto(link);
        await p2.getByRole("button", { name: "Continue to my workspace" }).click();
        await expect(p2).toHaveURL(/\/workspace\/login\?error=1/);
        await other.close();
      });
    } finally {
      await fresh.close();
    }
  },
);

qa({ id: "visionworkx/sign-in/email-link-no-account-leak", area: "Sign-in", title: "Asking for a link doesn't reveal whether an email has an account" }, async ({ request, qaWorkspace }) => {
  const ask = (email: string) => request.post(`${target()}/api/workspace/auth/email-link`, { data: { email, kind: "sign_in" }, headers: { Origin: target() } });
  const known = await ask(qaWorkspace.owner.email);
  const unknown = await ask(`nobody-${Date.now()}@example.org`);
  expect(known.status()).toBe(200);
  expect(unknown.status()).toBe(200);
  expect(await known.json()).toEqual(await unknown.json());
  await test.step("no account is created for the unknown email", async () => {
    const { data } = await modulesAdmin().auth.admin.listUsers({ page: 1, perPage: 1000 });
    expect(data.users.some((u) => u.email?.startsWith("nobody-") && u.email.endsWith("@example.org"))).toBe(false);
  });
});

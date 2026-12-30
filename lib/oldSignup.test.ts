import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import nextConfig from "../next.config.mjs";

// The old app builder's sign-up page is closed: new customers start at /start.
describe("old sign-up page", () => {
  it("redirects /signup to the Modules sign-up, temporarily", async () => {
    const redirects = await nextConfig.redirects?.();
    expect(redirects).toContainEqual({ source: "/signup", destination: "/start", permanent: false });
  });
  it("is gone, and the login page no longer links to it", () => {
    expect(existsSync("app/signup/page.tsx")).toBe(false);
    expect(existsSync("app/start/page.tsx")).toBe(true);
    const login = readFileSync("app/login/page.tsx", "utf8");
    expect(login).not.toContain('href="/signup"');
    expect(login).toContain('href="/start"');
  });
});

// Runs the VisionWorkx QA suite on this machine against the LOCAL Supabase only:
// starts a Next.js dev server wired to qa/local (see env.mjs), waits for it, runs
// Playwright with QA_PRODUCT=visionworkx and QA_TARGET_URL=<local server>, then stops it.
// Nothing is reported to /admin/qa (QA_REPORT_URL is cleared).
//
//   npm run qa:local                          every VisionWorkx test
//   npm run qa:local -- --grep "Booking"      extra Playwright arguments pass through

import { spawn } from "node:child_process";
import { APP_URL, ROOT, e2eEnv } from "./env.mjs";

const env = {
  ...e2eEnv(),
  QA_PRODUCT: "visionworkx",
  QA_TARGET_URL: APP_URL,
  QA_TARGET_ENV: "local",
  QA_REPORT_URL: "",
  QA_REPORT_SECRET: "",
  QA_RUN_ID: "",
};

async function up() {
  try {
    return (await fetch(APP_URL, { redirect: "manual" })).status < 500;
  } catch {
    return false;
  }
}

// Tests that need something a local run doesn't have. Skipped here; they still run in
// GitHub Actions against a real deployment.
const NEEDS_OUTSIDE = {
  "visionworkx/calendar/bookings-sync-to-google": "the QA Google account's saved connection",
  "visionworkx/calendar/busy-times-block-slots": "the QA Google account's saved connection",
  "visionworkx/emails/confirmation-and-owner-alert": "revalor-automation, which sends the emails",
  "visionworkx/receptionist/chat-widget": "a real Anthropic API key",
  "visionworkx/needs-analyzer/unknown-proposal-link": "the main VisionWorkx database",
  "visionworkx/short-links/unknown-code-redirects": "the main VisionWorkx database",
};
const userGrepInvert = process.argv.slice(2).some((a) => a.startsWith("--grep-invert"));
const skipArgs = userGrepInvert ? [] : [`--grep-invert=${Object.keys(NEEDS_OUTSIDE).map((k) => `@${k.replace(/\//g, "\\/")}(\\s|$)`).join("|")}`];
if (!userGrepInvert) for (const [k, why] of Object.entries(NEEDS_OUTSIDE)) console.log(`[qa:local] skipping ${k} (needs ${why})`);

let server = null;
if (!(await up())) {
  server = spawn("node", ["qa/local/server.mjs"], { cwd: ROOT, env, stdio: ["ignore", "ignore", "inherit"], detached: true });
  const end = Date.now() + 180_000;
  while (!(await up())) {
    if (Date.now() > end) {
      console.error(`The local server didn't start at ${APP_URL}.`);
      process.kill(-server.pid);
      process.exit(1);
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
}

const pw = spawn("npx", ["playwright", "test", "-c", "qa/playwright.config.ts", ...process.argv.slice(2), ...skipArgs, "--project=visionworkx"], { cwd: ROOT, env, stdio: "inherit" });
pw.on("exit", (code) => {
  if (server) process.kill(-server.pid);
  process.exit(code ?? 1);
});

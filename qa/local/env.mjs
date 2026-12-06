// Environment for running the QA suite locally: the LOCAL Supabase (qa/local) only.
//
// Reads the running local stack's addresses and keys from `supabase status`, refuses
// anything that isn't on this machine, and blanks every variable that could reach a
// real service (email, payments, AI, Google, the names in .env.local). Next.js gives
// explicitly set variables priority over .env files, so blanking them here wins.

import { execFileSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const WORKDIR = join(ROOT, "qa", "local");
export const APP_PORT = Number(process.env.E2E_PORT || 3100);
export const APP_URL = `http://localhost:${APP_PORT}`;

const DOCKER_BIN = "/Applications/Docker.app/Contents/Resources/bin";

/** PATH that can find Docker Desktop's CLI even when the shell profile doesn't. */
export function dockerPath() {
  return existsSync(DOCKER_BIN) && !(process.env.PATH || "").includes(DOCKER_BIN) ? `${DOCKER_BIN}:${process.env.PATH}` : process.env.PATH;
}

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

/** Throws unless the URL points at this machine. The suite must never touch a hosted database. */
export function assertLocal(url, what) {
  let host;
  try {
    host = new URL(url).hostname;
  } catch {
    throw new Error(`E2E guard: ${what} isn't a valid URL.`);
  }
  if (!LOCAL_HOSTS.has(host)) throw new Error(`E2E guard: ${what} points at ${host}, not this machine. The end-to-end tests only run against the local Supabase (npm run qa:local:db).`);
}

/** The local stack's status, or null when it isn't running. */
export function localStatus() {
  try {
    const out = execFileSync("npx", ["supabase", "status", "--workdir", WORKDIR, "-o", "json"], { cwd: ROOT, env: { ...process.env, PATH: dockerPath() }, stdio: ["ignore", "pipe", "ignore"] }).toString();
    return JSON.parse(out.slice(out.indexOf("{")));
  } catch {
    return null;
  }
}

/** Variables that must be empty in the test server, whatever .env files say. */
const BLANK = [
  "RESEND_API_KEY",
  "ANTHROPIC_API_KEY",
  "STRIPE_SECRET_KEY",
  "STRIPE_TEST_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "STRIPE_STARTER_PRICE_ID",
  "STRIPE_STARTER_ANNUAL_PRICE_ID",
  "STRIPE_STARTER_LEGACY_PRICE_IDS",
  "STRIPE_GROWTH_PRICE_ID",
  "STRIPE_GROWTH_ANNUAL_PRICE_ID",
  "STRIPE_PRO_PRICE_ID",
  "STRIPE_PRO_ANNUAL_PRICE_ID",
  "GOOGLE_OAUTH_CLIENT_ID",
  "GOOGLE_OAUTH_CLIENT_SECRET",
  "PRICING_FEED_URL",
  "VW_SIGNUP_ALERT_EMAIL",
  "SUPABASE_SERVICE_ROLE_KEY",
];

function envLocalNames() {
  const p = join(ROOT, ".env.local");
  if (!existsSync(p)) return [];
  return readFileSync(p, "utf8")
    .split("\n")
    .map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=/)?.[1])
    .filter(Boolean);
}

/** Full environment for the Next.js test server and the test helpers. */
export function e2eEnv() {
  const s = localStatus();
  if (!s) throw new Error("E2E: the local Supabase isn't running. Start it with `npm run qa:local:db` (Docker Desktop must be running).");
  assertLocal(s.API_URL, "the Supabase API URL");
  assertLocal(s.MAILPIT_URL, "the test mailbox URL");
  const env = { ...process.env, PATH: dockerPath() };
  for (const k of [...envLocalNames(), ...BLANK]) env[k] = "";
  Object.assign(env, {
    E2E: "1",
    E2E_APP_URL: APP_URL,
    E2E_MAILPIT_URL: s.MAILPIT_URL,
    // Modules database: the local stack.
    MODULES_SUPABASE_URL: s.API_URL,
    NEXT_PUBLIC_MODULES_SUPABASE_URL: s.API_URL,
    NEXT_PUBLIC_MODULES_SUPABASE_ANON_KEY: s.ANON_KEY,
    MODULES_SUPABASE_SERVICE_ROLE_KEY: s.SERVICE_ROLE_KEY,
    // The main VisionWorkx database isn't part of these tests: point it at the same local
    // stack so nothing reaches production (the maintenance check fails open, as designed).
    NEXT_PUBLIC_SUPABASE_URL: s.API_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: s.ANON_KEY,
    // Embed snippets, manage links and iframes point at the test server.
    NEXT_PUBLIC_MODULES_EMBED_ORIGIN: APP_URL,
    NEXT_PUBLIC_APP_URL: APP_URL,
    SELF_SERVE_SIGNUP: "true",
    // Fake price IDs (not secrets) with no Stripe key: checkout fails the way a misconfigured
    // deploy does, which billing-errors.qa.ts checks. Nothing can reach Stripe.
    STRIPE_STARTER_PRICE_ID: "price_local_qa_starter",
    STRIPE_GROWTH_PRICE_ID: "price_local_qa_growth",
    STRIPE_PRO_PRICE_ID: "price_local_qa_pro",
    CALENDAR_TOKEN_KEY: "e2e-local-calendar-token-key-not-a-secret-000",
    NEXT_TELEMETRY_DISABLED: "1",
  });
  return env;
}

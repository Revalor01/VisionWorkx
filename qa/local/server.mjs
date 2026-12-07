// Starts the Next.js dev server for the end-to-end tests, wired only to the local
// Supabase (see env.mjs). Playwright launches this as its webServer.

import { spawn } from "node:child_process";
import { APP_PORT, ROOT, e2eEnv } from "./env.mjs";

const env = e2eEnv();
const child = spawn("npx", ["next", "dev", "-p", String(APP_PORT)], { cwd: ROOT, env, stdio: "inherit" });
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));
child.on("exit", (code) => process.exit(code ?? 0));

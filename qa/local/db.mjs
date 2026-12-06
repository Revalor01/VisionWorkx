// Local Supabase for the end-to-end tests.
//   node qa/local/db.mjs start   copy supabase-modules/migrations in, start the stack
//   node qa/local/db.mjs reset   rebuild the database from the migrations (wipes LOCAL test data)
//   node qa/local/db.mjs stop    stop the containers
// Only the services the tests use run (database, API, auth, storage, test mailbox).

import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { ROOT, WORKDIR, dockerPath } from "./env.mjs";

const EXCLUDE = "studio,imgproxy,edge-runtime,logflare,vector,realtime,postgres-meta,supavisor";

function syncMigrations() {
  const src = join(ROOT, "supabase-modules", "migrations");
  const dst = join(WORKDIR, "supabase", "migrations");
  rmSync(dst, { recursive: true, force: true });
  mkdirSync(dst, { recursive: true });
  for (const f of readdirSync(src).filter((f) => f.endsWith(".sql"))) cpSync(join(src, f), join(dst, f));
}

function supabase(args) {
  execFileSync("npx", ["supabase", ...args, "--workdir", WORKDIR], { cwd: ROOT, stdio: "inherit", env: { ...process.env, PATH: dockerPath() } });
}

const cmd = process.argv[2];
if (cmd === "start") {
  syncMigrations();
  supabase(["start", "-x", EXCLUDE]);
} else if (cmd === "reset") {
  syncMigrations();
  supabase(["db", "reset", "--local"]);
} else if (cmd === "stop") {
  supabase(["stop"]);
} else {
  console.error("Usage: node qa/local/db.mjs start|reset|stop");
  process.exit(1);
}

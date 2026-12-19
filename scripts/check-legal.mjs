// Fails the build while any legal text still has an [ALL CAPS] placeholder (for example [MAILING ADDRESS]).
// Only enforced for production builds (VERCEL_ENV=production) or when LEGAL_STRICT=1, so previews and
// local work can still run. Run by hand: LEGAL_STRICT=1 node scripts/check-legal.mjs
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const strict = process.env.VERCEL_ENV === "production" || process.env.LEGAL_STRICT === "1";
const dir = "lib/hub/legal";
const bad = [];
for (const f of readdirSync(dir)) {
  if (!/^(terms|privacy|prohibited)-.*\.ts$/.test(f)) continue;
  const found = new Set(readFileSync(join(dir, f), "utf8").split("\n").filter((l) => !l.startsWith("//")).join("\n").match(/\[[A-Z][A-Z ]*[A-Z]\]/g) ?? []);
  if (found.size) bad.push(`${f}: ${[...found].join(", ")}`);
}
if (bad.length) {
  const msg = `Legal text still has placeholders:\n  ${bad.join("\n  ")}`;
  if (strict) { console.error(msg); process.exit(1); }
  console.warn(`${msg}\n(not enforced for this build; production builds fail until they are filled)`);
}

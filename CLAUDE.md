# Claude Code guardrails (Machine A) — read this first

## What this repo is
VisionWorkx (Next.js App Router + Supabase + Stripe + Resend, hosted on Vercel). Historically an
AI app builder that generates and deploys full web apps for small businesses. It is being
repositioned into embeddable modules (lead capture, booking, quote calculator, intake form,
dashboard) that install on a business's existing website. This repo also hosts the Revalor
internal admin area (`app/admin/*`), the shared admin SSO hub, and a Supabase project that
several other Revalor apps share. The legacy app builder's original project file is in
`docs/legacy-app-builder.md` (historical; partly out of date).

## Machine and naming
- Machine: **A (VisionWorkx)**. Machine B works on revalor-admin and the Needs Analyzer at the same time.
- Branch prefix: `vw/`.
- New Supabase tables and functions: prefix `vw_`.

## Working rules
- **Report first, then wait.** Read the code, report findings, give a numbered plan of every file,
  Supabase change and GitHub action. Change nothing until the user replies "approved".
- **Branches and PRs only.** Never push to `main`, never merge a PR. Small commits, clear messages.
  Don't change repo settings, secrets, Actions workflows or branch protection without asking.
- **Supabase changes only as migration files** in `supabase/migrations`, with the SQL shown to the
  user before it's written.
- **No `DROP`, `TRUNCATE` or `DELETE`, and no column removals or renames**, without explicit OK.
- **Row Level Security on every new table**, with each policy explained in plain English.
- **Never run SQL against production.** Test only against a local, dev or branch database.
- **Never put the service-role key in client code** (anything under a `"use client"` file or
  exposed via a `NEXT_PUBLIC_` variable).
- **Never print or commit secrets.** Name the env vars needed and where (Vercel or Supabase); the
  user adds them.
- **No production deploys.** PR preview deploys are fine.
- **When unsure, stop and ask.**
- **Finish every task with a report:** what changed, migrations to apply (in order), env vars
  needed, how to test, how to roll back.

## Parallel work
- Only change this repo. Never edit revalor-admin or needs-analyzer (Machine B owns them).
- Tell the user before touching any table another app uses, new or existing.

## Shared database — revalor-admin's tables live here
revalor-admin has no Supabase project of its own; it reads and writes these tables in
VisionWorkx's project (via its `VISIONWORKX_SUPABASE_*` service-role client and the Supabase
Management API). **Never alter, rename or drop them, or change their RLS policies:**

- Consulting: `consulting_clients`, `consulting_deliverables`
- SEO/blog: `blog_posts`, `blog_keywords`, `blog_product_config`, `blog_run_log`, `blog_autonomy_flags`
- Maintenance: `system_settings` (row `id = 1`: `maintenance_mode`, `maintenance_message`) and the
  `profiles.blocked` / `profiles.block_reason` columns. `middleware.ts` reads `system_settings`
  for the site-wide maintenance gate.
- Usage / ops: `ai_usage_log`, `claude_code_usage`, `dev_activity_log`, `system_scan_runs`,
  `system_scan_findings`, `video_config`, `video_jobs`
- Any `rv_*` table (revalor-admin's prefix; its migrations live in the revalor-admin repo).

**Tables this repo owns that other apps use** (changes go through migrations here, but tell the user
first — other apps depend on them): `vw_ai_quiz_leads` (revalor-products writes it; revalor-admin reads it
and may set only `call_booked_at`) and `vw_email_send_log` (revalor-products inserts; revalor-admin `/costs`
reads).

## Shared admin sign-in (ADMIN_SSO_SECRET)
This repo is the **hub** of the shared admin SSO used by every Revalor admin app:
`lib/adminSso.ts` signs/verifies tickets and the session cookie, `app/api/admin/sso/issue`
mints tickets and redirects to the allowlisted apps (VisionWorkx, Chorebit, FeelFlow, MindBit,
Sanctum, Proactive, revalor-admin), and `app/api/admin/sso/consume` sets the cookie here.
**Never change `ADMIN_SSO_SECRET`, the cookie name/format, the ticket format or its verification
without the user's explicit OK** — it would log out every Revalor admin app.
(`lib/marketing/unsubscribeToken.ts` deliberately uses a separate secret; keep it separate.)

## Full-app generation is frozen (A3, 2026-09-25)
New full-app builds are blocked unless `FULL_APP_GENERATION=true` (default off; the operator can
still build). Don't remove the gates in `lib/featureFlags.ts` callers or re-enable the builder
without the user's OK. Details: `docs/full-app-generation-freeze.md`; the frozen builder itself is
described in `docs/legacy-app-builder.md`.

## VisionWorkx modules database (A4) — a SEPARATE Supabase project
Embeddable-module data (workspaces, modules, client customers' submissions) lives in the dedicated
**visionworkx-modules** project (`vgyvycepumnrtseciofx`, us-east-1), NOT the main project above.
- Migrations go in `supabase-modules/migrations` — never mix with `supabase/migrations`.
- After any modules migration run `scripts/modules-isolation-test.mjs`.
- revalor-admin reads it only via `/api/internal/modules-directory`.
- Email templates in `lib/modules/emailDefaults.ts` must stay in sync with revalor-automation `lib/vw/templates.mjs`.
- The AI receptionist answers only from the owner's facts and books only through a live booking module.
Code paths, env vars, Lead Capture, file uploads, automation and receptionist details: `docs/modules.md`
and `docs/receptionist.md`.

## QA suite — every new feature ships with its tests
Real-browser Playwright tests for every Revalor product live in `qa/products/<product>/*.qa.ts`, run in GitHub
Actions (`.github/workflows/qa-run.yml`) and are picked/run/reviewed at **/admin/qa** (tables `vw_qa_*`, main project).
When you add or change a user-facing feature, add or update its `qa()` test in the same PR (stable id
`<product>/<area>/<name>`; `smoke: true` for the critical path). Test data must use the `qaWorkspace` fixture
(is_test, deleted after) — never real workspaces. Tests that send real emails get `onDemand: true` (skipped nightly,
run from /admin/qa). Other products are tested black-box from here; don't edit their
repos. Details: `docs/qa-suite.md`.

## Needs Analyzer (online copy of Machine B's offline app)
`/admin/needs-analyzer` (operator), public `/proposal/<token>`, laptop sync `/api/needs-analyzer/sync`
(`NEEDS_ANALYZER_SYNC_SECRET`, script `scripts/needs-analyzer-sync.mjs`). Tables `vw_na_assessments`, `vw_na_settings`
in the **main** project (RLS on, no policies; service role only). `lib/needsAnalyzer/questions.ts` and `rules.ts` must stay
identical in behaviour to the offline app (Machine B owns it; don't edit that repo) — `rules.test.ts` pins the output, so a
rules change here needs the same change there. Website check: `/admin/needs-analyzer/website`, table `vw_na_site_checks`
(same RLS pattern); it only prefills empty answers (and ticks recommended SEO modules on the plan) and never changes the scoring. Its fetcher `lib/needsAnalyzer/siteFetch.ts`
is an SSRF surface: it must keep refusing private/internal addresses for every hop, redirects included. Details: `docs/needs-analyzer.md`.

## Agents — use them
- Before opening any PR: run **release-checker**, **security-reviewer**, and (when the change
  adds or edits files in `supabase/migrations`) **migration-reviewer**. Don't open the PR on a
  STOP; fix FIX items or explain why not.
- At the end of every task: run **docs-keeper**.
  If it reports a `MAP UPDATE for Anubis: …` line, post it with
  `node ~/vision-workx/scripts/log-dev-activity.mjs "<that line>"` so the system map
  (revalor-admin `/agents/map`) gets updated.

## Still in force from the original builder
- **Dev activity log:** at session start run `node scripts/log-dev-activity.mjs --latest`; after every push
  log a one-line summary with `node scripts/log-dev-activity.mjs "<what changed>"` (needs `DEV_LOG_SECRET`
  and `MACHINE_NAME` in `.env.local`).
- **Golden-intake canary:** before shipping any change to the generation prompt (`app/api/generate/route.ts`
  SYSTEM_PROMPT), `lib/apps/repairGenerated.ts`, `validateGenerated.ts` or `app/api/deploy/route.ts`, run
  `node scripts/canary.mjs` (~15 min). Non-zero exit = a golden build broke; don't ship.
- **Stripe Connect:** the VisionWorkx platform account needs **Accounts v1 support** enabled (live *and*
  sandbox) or `accounts.create` fails. Details: `docs/stripe-payments.md`.
- **Generated apps stay pinned to Next 14** (`"next": "^14.2.0"`, React `^18`): their Supabase server
  client uses the sync `cookies()` API that Next 15/16 broke (login redirect loop). `app/api/deploy/route.ts`
  clamps it and `validateGenerated.ts` rejects drift — don't loosen either.
- **Code rules:** TypeScript only; Anthropic and Stripe calls only from API routes; check the Supabase
  session server-side on every page with user data; error boundaries and loading states on data fetching.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

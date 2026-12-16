# Revalor Hub — handoff from RA (Mac) to Anubis

_Written 2026-12-16 by RA at the end of its session. Read this, then `docs/revalor-hub.md` and `HUB_ADMIN_API.md`._

The original build brief is `Revalor Hub Build Brief (Updated).md` (the owner has it). RA built Phases 1, 2, 3 and
3b inside **vision-workx**. Anubis now takes over the remaining RA phases (5, 6, 7) **and** its own Phase 4.

## Ground rules (still in force)
- Read `CLAUDE.md` in vision-workx first. Branches `vw/…`, PRs only — never push to main, never merge (the owner merges).
- Report first and get "approved" before building each phase; stop after each phase with a test checklist.
- Modules-DB migrations go in `supabase-modules/migrations` (project `vgyvycepumnrtseciofx`). The owner runs the SQL:
  `pbcopy` it and give `https://supabase.com/dashboard/project/vgyvycepumnrtseciofx/sql/new`. **Apply migrations
  BEFORE merging code that reads them** (PR #92 outage). After any modules migration run
  `node --env-file=.env.local scripts/modules-isolation-test.mjs` (Node 20 needs `--experimental-websocket`).
- Before each PR run the repo's security-reviewer, release-checker and (for migrations) migration-reviewer agents.
- Every new user-facing feature gets `qa()` tests in `qa/products/visionworkx/`.
- Never print secrets; the owner adds env vars. **Never move `hub.revalorllc.com`** — it is Christian Friends Hub.

## What is live
| Phase | PR | What |
|---|---|---|
| 1 Directory | #275, #276 | `https://directory.revalorllc.com` (rewritten to `/hub/*`): home, categories, search, profiles `/b/<slug>`, LocalBusiness JSON-LD, sitemap, robots. 7 sample listings (`is_sample`). |
| 2 Microsites | #277 | `<subdomain>.sites.revalorllc.com` → `/sites/<slug>`; 3 templates × 3 preset themes (`lib/hub/templates.ts`). Wildcard CNAME `*.sites` → `2d2a7e37c564bb91.vercel-dns-017.com` at SiteGround; **each live name must also be added to the Vercel project** (own certificate) — the admin API does this on PATCH subdomain. Samples: `test`, `firststate`, `bluehen`, `sunrise`. |
| 3 Client editor | #278 | Workspace tab "Hub listing" (`/workspace/<slug>/hub`): draft → `/hub-preview/<slug>` → publish (`vw_hub_publish()`, service role). Photos via signed upload links to public bucket `vw-hub-media`. |
| 3b Admin API | #279 | `/api/admin/hub/*`, bearer `HUB_ADMIN_SECRET` (set on vision-workx Production). Contract: `HUB_ADMIN_API.md`. Verified live. |

Migrations applied (modules project): `20261216000013_vw_hub_directory`, `…014_vw_hub_microsites`, `…015_vw_hub_editor`.

Tables: `vw_hub_listings` (1:1 with `vw_workspaces`; tier listing/microsite/pro; status draft/active/paused),
`vw_hub_sections`, `vw_hub_categories`, `vw_hub_listing_categories`, `vw_hub_placements`, `vw_hub_drafts`,
`vw_hub_upload_links`. Tier gates: `can(tenant, feature)` in `lib/hub/tiers.ts`.

## Next: Phase 4 (Anubis, revalor-admin) — unblocked now
Build the Hub section in revalor-admin against `HUB_ADMIN_API.md` only (never the modules DB directly). Add the env var
`VISIONWORKX_HUB_ADMIN_SECRET` on revalor-admin's Vercel = the same value as vision-workx `HUB_ADMIN_SECRET`
(the owner has it in their password manager; Vercel won't show it again). Follow revalor-admin's gold-trim admin style.

## Remaining vision-workx phases (were RA's)
**Phase 5 — Analytics and reports.** Brief: track `page_events` (`view`, `click_call`, `click_website`,
`click_directions`, `form_submit`) on Hub profiles and microsites; per-tenant dashboard (owner side, e.g. a tab
next to "Hub listing"); automatic monthly report (views, actions, leads, month-over-month) by email (Resend, as the
rest of VisionWorkx). Then fill `views/calls/website_clicks/directions` in
`GET /api/admin/hub/tenants/<slug>/analytics` and set `tracking.page_events: true` (keep the response shape —
revalor-admin depends on it). Keep tracking cheap and privacy-light (no cookies/IPs stored; bot filtering).
Add any new cron to revalor-admin's `lib/calendar/schedules.ts` list (owner's rule).

**Phase 6 — Billing and custom domains.** Stripe subscriptions for tiers and add-ons (VisionWorkx's own Stripe
account; read `docs/stripe-payments.md`, use the stripe skills). Webhooks set tier/status; failed payment pauses after
a grace period. Custom domains (Pro): the DB already accepts `custom_domain` (lowercase, not revalorllc.com /
vercel.app); routing was **deliberately deferred** to here — avoid a DB lookup on every normal app request (e.g. only
look up hosts that aren't known app/hub/sites hosts). Final tier prices are an open owner decision (revalor-admin
`/pricing` is the pricing source of truth).

**Phase 7 — Module embeds.** Lead Capture and Booking on microsites via the existing embed layer (`public/embed.js`,
`docs/modules.md`). Leads land in `vw_submissions` (already what the admin API's `leads` route reads).

## Open items / loose ends
- **Remove before real launch:** the owner's own modules login was added as an **owner of the sample workspace
  `hub-sample-harbor-line-plumbing`** for testing the editor. Remove that membership (ask first).
- Small separate fix suggested by security review: `/api/workspace/*` writes have no Origin check (pre-existing,
  relies on SameSite=Lax). The Hub admin API already requires same-origin JSON for cookie writes.
- QA `hub/admin-api-lifecycle` skips in GitHub Actions until `HUB_ADMIN_SECRET` is added to the QA workflow's env
  (workflow change — ask the owner first). Run locally: start `next dev` with the secret in env and run
  `npx playwright test -c qa/playwright.config.ts --project=visionworkx --grep "Revalor Hub"`
  (`QA_PRODUCT=visionworkx QA_TARGET_URL=http://localhost:<port>`, `NODE_OPTIONS=--experimental-websocket`).
- Open owner decisions: Hub tagline + launch niche (`lib/hub/config.ts`), final tier prices.
- Local tip: the Mac's resolver returned SiteGround's wildcard IP for new names; test live hosts with
  `curl --resolve <host>:443:216.150.1.1`.

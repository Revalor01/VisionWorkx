# Revalor QA suite

Real-browser tests (Playwright) for every Revalor product, run in GitHub
Actions and reported to **/admin/qa**.

```
/admin/qa ──(GitHub API: workflow_dispatch)──▶ .github/workflows/qa-run.yml
                                                  │ qa/sync-catalog.mjs  → catalog
                                                  │ playwright test      → results (qa/reporter.ts)
                                                  ▼
                                   /api/admin/qa/report ──▶ vw_qa_* tables + vw-qa-artifacts bucket
```

## Using it
- **/admin/qa** — one card per product (latest status, pass rate).
- **/admin/qa/<product>** — tick tests (grouped by area) or use *Run smoke*,
  *Run all*, *Re-run failing*; choose production or a preview URL.
- **/admin/qa/runs/<id>** — live results; failures open with the failing step,
  error, screenshot, video and a Playwright trace (open at trace.playwright.dev).
- A run stuck in *queued* for 15 minutes shows "didn't start" — check the
  *QA Run* workflow in GitHub Actions.

## Scheduled runs (and how often)
A Vercel cron, `/api/cron/qa-schedule`, runs daily at 11:00 UTC (7 am Eastern)
and dispatches each enabled product's full test suite against production **when
its cadence says it's due** (one job per product; each suite takes a minute or
two). The cadence is set in **/admin/qa** → the *Testing schedule* panel: a
global default (every night / every 2–3 days / weekly / off) plus a per-product
override. It lives in `vw_qa_schedule` (`lib/qa/schedule.ts` is the pure logic,
`scheduleDb.ts` the load); the scheduler skips a product whose last scheduled
run isn't old enough yet, or that already has a run in flight.

**Weekly runs on Sundays.** A product on *Weekly (Sundays)* is due only at the
Sunday morning check (Eastern time: 7 am EDT / 6 am EST) and only if it hasn't
had a scheduled run in the last 5 days — so every weekly product tests together,
a product never run waits for the next Sunday, and nothing runs twice the same
Sunday. The other cadences count days since the product's last scheduled run.

Each scheduled run appears in /admin/qa as *nightly*. If it fails, the operator
gets an email listing the failed tests with a link to the run; the first green
run after a red one sends a "green again" email. Green runs otherwise send
nothing (`lib/qa/notify.ts`). `qa-run.yml` no longer has its own `schedule:`
trigger — if scheduled runs stop appearing, check the Vercel cron and
`QA_GITHUB_TOKEN`.

## Fix this (AI fix PRs)
On a run page, each **failing** test has a **"Fix this with AI"** button. It
hands the failure (test id, title, error, failed step, a link back to the run)
to the `qa-fix` workflow in **revalor-agents**, which runs an AI coding agent
(Claude Sonnet 5.5) against that product's own repo and opens a **draft PR** for
review. It never merges, and it only touches the product repo (the agent also
reads the test's source from this repo for context). The button appears only for
products mapped in `lib/qa/fixRepos.ts`.

Pieces here: `lib/qa/fixRepos.ts` (product → repo), `lib/qa/fixDispatch.ts`
(dispatch), `app/api/admin/qa/fix/route.ts` (operator-only), and the
`FixButton` on the run page. Secrets (Vercel): `QA_FIX_TOKEN` — a token with
**Actions: write** on `revalor-agents` (optionally `QA_FIX_REPO` / `QA_FIX_REF`
to point elsewhere). The agent's own Anthropic key and product-repo write token
live in **revalor-agents**, not here — see that repo's `qa-fix.yml`. The agent's
cost per click is bounded by the workflow's turn cap; the run is visible in
revalor-agents' Actions log.

## Adding a test
Create or edit `qa/products/<product>/<area>.qa.ts`:

```ts
import { expect, qa } from "../../lib/qa";

qa({ id: "visionworkx/booking/double-booking", area: "Booking", title: "Two visitors can't book the same time" },
  async ({ page, qaWorkspace }) => { /* … */ });
```

- `id` is `<product>/<area>/<name>`, lowercase-dashes, **stable** (history is
  keyed on it). `smoke: true` adds it to *Run smoke*; `requires: ["stripe-test"]`
  shows a setup badge.
- `qaWorkspace` gives a throwaway modules workspace (is_test, comped billing,
  domain `qa-site.revalor.test`) that's deleted afterwards.
- `qaUser` gives a signed-up user with no workspace (onboarding tests).
  `test.use({ workspaceOptions: { plan, notificationEmail } })` changes the
  workspace for a file or `test.describe` block.
- `mobile: true` re-runs the test on a phone-sized screen (Pixel 7, Chromium);
  it's tracked in /admin/qa as a separate `<id>--mobile` entry.
- Helpers in `qa/lib/modules.ts`: `createModule` (insert a live module
  directly), `formConfig`/`NAME_FIELD`/`EMAIL_FIELD`, `openHostPage` (fake
  customer site with the embed), `submitViaApi` (submit as a visitor's
  browser would), `signIn` (owner session), `modulesAdmin` (service-role
  client), `waitFor`.
- **Email:** never use a real address. `resendTestAddress(label)` gives a Resend
  test inbox (`delivered+label@resend.dev`). Email tests check the modules
  `vw_email_log`, and are tagged `requires: ["automation"]` because
  revalor-automation does the sending.
- QA accounts (`qa+…@example.com`) never get welcome emails or trigger the
  operator's signup alert, and self-serve workspaces they create are marked
  `is_test` automatically (`lib/modules/testWorkspaces.ts`).
- Files are `*.qa.ts`, not `*.spec.ts`, so Vitest ignores them.
- The new test appears in /admin/qa after the next run (the catalog syncs first).

## Running it on your own computer (local database)
`npm run qa:local` runs the VisionWorkx tests against a **local** Supabase and a local
dev server — no production data, no real emails, payments or AI calls.

1. Start Docker Desktop.
2. `npm run qa:local:db` — starts the local modules database (first run downloads ~2.5 GB
   of containers) built from `supabase-modules/migrations`.
3. `npm run qa:local` — starts `next dev` on port 3100 wired only to that database and runs
   the tests. Extra Playwright arguments pass through, e.g.
   `npm run qa:local -- booking.qa.ts` or `npm run qa:local -- -g "builder"`.
4. `npm run qa:local:db:stop` when done (`qa:local:db:reset` rebuilds the database).

Safety: `qa/local/env.mjs` refuses any database URL that isn't on this machine, and blanks
Stripe, Resend, Anthropic, Google and every variable in `.env.local` for the test server.
Six tests need an outside service and are skipped locally (listed when the run starts):
Google Calendar sync (2), the emails test, the receptionist chat, and two tests that use the
main project's tables. Stripe billing tests skip themselves (preview only). Local runs turn
off Chrome's Local Network Access check so the fake customer site can load the widget from
localhost; real runs are unchanged. Nothing is reported to /admin/qa.

## VisionWorkx coverage
| Area | Tests |
|---|---|
| Public site | pages load, embed script |
| Signup | onboarding creates the workspace (the /start email link is a manual check) |
| Forms | embed → submit → dashboard (+phone), AI draft & publish, file upload & download, status/notes/CSV, other sites blocked |
| Quote calculator | estimate math matches pricing, lead saved with estimate (+phone) |
| Sign-in | password sign-in, wrong password, set password in Settings, reset link and sign-in link work in a different browser (once), no account leak or creation |
| Booking | owner sets it up in the builder and publishes, slot rules, book in widget (+phone), no double-booking, customer reschedule/cancel, owner cancel, reminder queued |
| Emails | confirmation + owner alert sent (needs revalor-automation) |
| Plans & billing | Starter module cap, Growth allows more, a checkout setup problem shows a clear message (local runs only) |
| Google Calendar | bookings added/moved/removed on the calendar; busy times hide slots and open up again (QA Google account) |
| Manual checks | /start email link, Stripe Connect onboarding, Google consent screen, disconnect revokes access, reminder email arrives |
| Not yet | Stripe trial/upgrade/cancel and deposits (needs Stripe **test** keys in Vercel Preview) |

## Google Calendar tests (QA Google account)
`revalor.qa@gmail.com` is connected **once, by hand** to the permanent
**Revalor QA Calendar** workspace (a normal, non-test workspace). Calendar
tests call `connectQaCalendar(workspaceId)`, which copies that saved,
encrypted connection into their throwaway workspace — no Google password or
token ever goes to GitHub. Rules:
- **Never click Disconnect on Revalor QA Calendar**, and never call the
  app's disconnect on a copied connection: it revokes the grant for every test.
- If calendar tests start failing with "No active Google Calendar connection",
  sign in as the QA account and reconnect in that workspace's Settings.
- Tests cancel their bookings in `finally` so their events are removed from
  the QA calendar even when a step fails.

## Manual checks
`qa/products/<product>/manual.json` lists checks a robot can't do. They sync
with the catalog and show on the product page with Passed / Failed / Skip
buttons and a note (stored in `vw_qa_manual_checks`).

## Adding a product
1. Add it to `qa/products.json` (slug → name + production URL).
2. Add `qa/products/<slug>/*.qa.ts` (and `manual.json`), with product-specific
   sign-in/data helpers in `qa/lib/<slug>.ts`.
3. Add its database secrets to GitHub and pass them in `qa-run.yml`'s `env:`.

That's all: on its next run the catalog sync registers the product in
/admin/qa (new card), and the nightly run picks it up from `products.json`.
Each product gets its own Playwright projects (`<slug>` and `<slug>-mobile`)
with its own URL, and `QA_PRODUCT` limits a run to one product. Other Revalor
products are tested black-box against their live URLs from this repo — their
own repos aren't touched.

## Billing tests (Stripe sandbox, preview only)
`qa/products/visionworkx/billing.qa.ts` tests real billing against the
**Vision Workx Stripe sandbox** (`acct_1UE7GCBedYJHvzis`, test mode):
starting the 14-day trial through Stripe's hosted checkout (card 4242), a plan
change syncing from Stripe, and cancellation pausing live forms.
- They only run when the target is a **preview** (`QA_TARGET_ENV=preview`) and
  `STRIPE_TEST_SECRET_KEY` is a test key; on production they skip. `qa/lib/stripe.ts`
  refuses live keys.
- Vercel **Preview** env has the sandbox keys, the six sandbox price IDs (lookup
  keys `vw_<plan>_<monthly|annual>`), and `STRIPE_WEBHOOK_SECRET` = the Stripe
  CLI's `stripe listen` signing secret.
- In the workflow, `stripe listen --events … --forward-to <preview>/api/webhooks/stripe`
  forwards sandbox webhooks to the preview for the run (the Vercel protection
  bypass header is added). The run log ends with every delivery and its status.
- Test workspaces start with no plan (`billingStatus: "none"`); every Stripe
  customer a test makes is deleted afterwards.
- To run: /admin/qa → VisionWorkx → *A preview deployment…* → paste a preview URL.
- Deposits (Stripe Connect) aren't covered yet.

### Revalor Hub payment tests
`qa/products/visionworkx/hub-payments.qa.ts` (area **Hub payments**, badge `stripe-test`), same sandbox, Stripe's
published test cards only. Seven tests: the pay page hands off to Stripe Checkout for the right plan and price;
cancelling inside 48 hours with no build started refunds in full (checked as a sandbox refund); cancelling inside
the 3-month minimum charges the remaining months (matching the amount the page showed); a stale confirmed
amount is refused. Three yearly-plan tests: the yearly Plus checkout shows $855 a year with no $199 setup fee; cancelling inside 48 hours refunds the full year; cancelling later charges nothing more and the plan ends at the end of the year. Everything a test creates is deleted afterwards.
- **Card entry is manual.** Stripe's hosted checkout shows a human-verification challenge (hCaptcha) to automated
  browsers, so CI can't pay on it and these tests don't try to get past it. To check paying by hand: approve a
  test enquiry on a preview, open its pay link, pay with `4242 4242 4242 4242` (any future date, any CVC), and
  confirm the signup goes active and the owner gets the invite; repeat with `4000 0000 0000 0002` and confirm it
  is declined and stays unpaid.
- **Setup on top of the billing tests:** the **test mode** of the main Vision Workx account (`acct_1UE7GCBedYJHvzis`,
  not the separate sandbox) needs the Hub prices (lookup keys `hub_page_monthly`, `hub_setup_once`, ... from the Hub
  product setup script), and the Preview env needs the seven `STRIPE_HUB_*_PRICE_ID` vars set to those prices.
- **To run:** Revalor Admin -> **QA Tests** (opens /admin/qa) -> VisionWorkx -> **Hub payments** -> *A preview
  deployment...* -> paste the preview URL. Skipped on production. (New tests appear in the list after a first run.)

## Revalor Products site (AI quiz)
https://products.revalorllc.com (repo revalor-products) — the homepage quiz
promo, the free guides, the AI quiz, its follow-up emails, tips and unsubscribe.
Leads live in this repo's **main** project (`vw_ai_quiz_leads`), so the suite
needs `PRODUCTS_SUPABASE_URL` / `PRODUCTS_SUPABASE_SERVICE_ROLE_KEY` (the main
project's URL and service-role key), `PRODUCTS_CRON_SECRET` (revalor-products'
`CRON_SECRET`) and, for the real-unsubscribe step, `PRODUCTS_UNSUB_SECRET`
(revalor-products' `VW_WAITLIST_UNSUB_SECRET`). Tests skip what they can't reach.
- Test leads always use `delivered+aiquiz-…@resend.dev` (`qa/lib/revalorProducts.ts`);
  revalor-products never sends the call alert to info@ for `@resend.dev`
  addresses. Each test deletes its leads; `global-setup.ts` sweeps leftovers.
- Follow-up and tip tests drive the real routes with their `?email=` option,
  so real leads are never touched.
- **On-demand tests** (`onDemand: true` in `qa()`) send emails, so they're
  registered as skipped in the nightly run and only run when started from
  /admin/qa: the business call request, the follow-up series and the tip.
  The nightly run sends one email (the quiz's Email 1).
- The quiz API allows 5 submissions per IP per 10 minutes; the suite submits at
  most 3 times per run.
- Manual checks: Email 1 in a real inbox, the call alert, the PDF QR codes,
  unsubscribing from a real email.

## Christian Friends Hub (read-only)
https://christian-friends-hub.vercel.app — the Summit Bridge community hub.
**Read-only by the owner's decision:** tests never post anything members could
see (prayer requests, directory listings, …) and never submit volunteer forms,
which email the real coordinators/deacons — those are manual checks. Coverage:
public pages, signed-out redirects, a wrong access code refused at sign-up (no
account made), member login (+phone), every member page opens (+phone), blocked
account, admin pages refused. `qa/lib/cfh.ts` makes throwaway members directly
(no access code) and deletes them **and their login-history rows**, so the
admin activity/log pages stay free of test sign-ins. Secrets: `CFH_SUPABASE_URL`,
`CFH_SUPABASE_SERVICE_ROLE_KEY`.

## Kids apps (Chorebit, FeelFlow, MindBit)
All three are built on one template, so `qa/lib/kidsSharedTests.ts` defines 9
tests once and each app registers them (`qa/products/<app>/shared.qa.ts`):
public pages, signed-out redirects, parent login (+phone), no plan → /start,
add a kid with a PIN, kid-mode PIN check (+phone), the Free plan's 1-kid limit,
blocked account → "Account paused", admin refused. Plus each app's own loop:
- **Chorebit** — chore created & assigned → kid marks done → parent approves →
  15 points in `points_ledger`/`kid_point_balances`; kid sets a savings goal.
- **FeelFlow** — kid picks a mood monster, completes the challenge, check-in saved.
- **MindBit** — kid plays The Wait Game, session saved; the quiz page loads
  (submitting it emails the operator, so that's a manual check).

`qa/lib/kidsApp.ts` makes throwaway `qa+…@example.com` parents (plan, an active
subscription row so the dashboard opens, optional `blocked`), kids with PINs,
and deletes everything afterwards — kid tables don't cascade from the parent,
so it deletes children first. The `kids` fixture picks the app from the
Playwright project. URLs: chorebit.vercel.app, **feelflow-eight.vercel.app**
(feelflow.vercel.app is someone else's app), mindbit-one.vercel.app.

Since 2026-10-13 all three apps live in **one** Supabase project, Revalor Kids
(`uzxspbwpgcmyemqpbgkf`): one `auth.users`, a schema per app, and a signup
trigger that creates `<app>.profiles` from `user_metadata.product`. The helper
sends `Accept-Profile`/`Content-Profile: <app>` on every table call, creates
parents with `{ product }`, and only sweeps its own app's QA parents. Secrets:
`<APP>_SUPABASE_URL`, `<APP>_SUPABASE_SERVICE_ROLE_KEY` (legacy `eyJ…` key) —
all three pairs hold the Revalor Kids project's URL and service key.

## Consumer web apps on the shared template (Sanctum, Proactive, Elevate)
Sanctum, Proactive and Elevate are built from the same template (tiers on
`users_profile.subscription_tier`, `onboarding_state`, a localStorage
disclaimer flag, password login, AI chat via the Supabase function `chat`).
`qa/lib/templateApp.ts` holds the shared helpers; `qa/lib/sanctum.ts`,
`qa/lib/proactive.ts` and `qa/lib/elevate.ts` configure it (env prefix, disclaimer key, tables that
don't cascade). A future app on the same template is a new ~20-line file.

An app either has its **own** Supabase project on the public schema (Sanctum,
Elevate), or shares a project with siblings under **one schema per app** — set
`product` in its `templateApp({ … })` config for the latter. When `product` is
set the helper names that schema (`Accept-Profile`/`Content-Profile`) on every
table call, creates users tagged `{ product }` (so the shared signup trigger
builds the profile in that schema), and only sweeps its own product's QA users
— the same mechanism the kids apps use on the Revalor Kids project.

## Proactive (web app)
Tests in `qa/products/proactive/` run against https://proactive-zeta-three.vercel.app.
Same fixture pattern as Sanctum (`proactiveUser({ tier })`, `proactiveLogin`,
`mockCollaborator`). Proactive calls its plus tier **Entry**; Collaborator (the
AI) is Premium and always simulated. Coverage: public pages, signed-out
redirects, login, disclaimer, onboarding, Temperature Check, journal,
Prioritization (read + Collaborator hand-off), decision tools open for Free,
Entry gates, Insights cap, Collaborator upsell and chat, payment self-upgrade
blocked, invalid test code, profile, admin refused. Proactive's own `e2e/`
tests are ported. Manual: sign-up email, Stripe checkout, reminder email, a
real Collaborator reply. Since the 2026-10-16 "wellness-switch", Proactive
lives on the shared **Revalor Wellness** Supabase project under the `proactive`
schema (its config sets `product: "proactive"`), so `PROACTIVE_SUPABASE_URL`
and `PROACTIVE_SUPABASE_SERVICE_ROLE_KEY` must hold that project's URL and
service-role key — not the old standalone Proactive project. Secrets:
`PROACTIVE_SUPABASE_URL`, `PROACTIVE_SUPABASE_SERVICE_ROLE_KEY`.

## Elevate (web app)
Tests in `qa/products/elevate/` run against https://elevate-pink-iota.vercel.app.
Same fixture pattern (`elevateUser({ tier })`, `elevateLogin`, `mockClarity`).
Plus unlocks Evolution's full history, export and unlimited experiments;
Clarity (the AI) is Premium and always simulated. Coverage: public pages,
signed-out redirects, login, disclaimer, onboarding, a full 6-step retro with
an experiment, retro autosave, the free 3-experiment limit, Playbook,
Clarity upsell and chat, export gate, payment self-upgrade blocked, invalid
test code, profile, admin refused. Manual: sign-up email, Stripe checkout,
follow-up reminder email, a real Clarity reply. Secrets: `ELEVATE_SUPABASE_URL`,
`ELEVATE_SUPABASE_SERVICE_ROLE_KEY`.

## Sanctum (web app)
Tests in `qa/products/sanctum/` run against https://sanctum-web-xi.vercel.app
(the Sanctum **web** app). Helpers in `qa/lib/sanctum.ts` use plain REST calls
to Sanctum's own Supabase project.
- The `sanctumUser` fixture makes throwaway `qa+…@example.com` users at a tier
  (`free` / `plus` / `premium` / `test`), with onboarding skipped unless
  `onboarded: false`; after the test it deletes them and everything they wrote
  (check-ins and journal entries are deleted explicitly — those tables don't
  cascade). The global setup sweeps leftovers older than 3 hours.
- `sanctumLogin` logs in through the real login page and pre-accepts the 18+
  disclaimer (except where a test checks the disclaimer itself).
- **Tessa is always simulated** (`mockTessa`) — no real AI calls, no test
  messages through the real model.
- Phone numbers in tests are fictional 555-01xx numbers; the SMS opt-in test
  turns SMS off again straight away.
- Coverage: public pages, signed-out redirects, login, disclaimer, onboarding,
  check-in, journal, crisis banner (journal + Tessa), crisis resources, plan
  gates (free/Plus/Premium), payment self-upgrade blocked, invalid test code,
  emergency contacts, SMS opt-in, profile, admin page refused. Sanctum's own
  `e2e/` tests are ported here. Manual: sign-up email, Stripe checkout,
  reminder email, a real Tessa reply.

## Test data
Everything is created in the modules DB with `vw_workspaces.is_test = true`
and deleted after each test (only `is_test` rows and `qa+…@example.com` users).
`qa/global-setup.ts` sweeps leftovers older than 3 hours. `is_test`
workspaces are filtered out of /admin/modules and the modules directory.

## Running locally
```bash
npx playwright install chromium
# public tests only (no secrets needed):
npx playwright test -c qa/playwright.config.ts --grep @visionworkx/public
# everything (needs MODULES_SUPABASE_URL, MODULES_SUPABASE_SERVICE_ROLE_KEY,
# NEXT_PUBLIC_MODULES_SUPABASE_ANON_KEY in the environment):
npx playwright test -c qa/playwright.config.ts
QA_TARGET_URL=https://<preview>.vercel.app npx playwright test -c qa/playwright.config.ts
node qa/sync-catalog.mjs --dry   # print the catalog
```
Without QA_REPORT_URL/QA_REPORT_SECRET the reporter does nothing.

## Setup (once)
| Where | Name | Value |
|---|---|---|
| Vercel (Production) | `QA_REPORT_SECRET` | random secret |
| Vercel (Production) | `QA_GITHUB_TOKEN` | fine-grained PAT: this repo only, **Actions: read & write** |
| GitHub secret | `QA_REPORT_SECRET` | same as Vercel |
| GitHub secret | `MODULES_SUPABASE_URL`, `MODULES_SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_MODULES_SUPABASE_ANON_KEY` | visionworkx-modules |
| GitHub secret | `SANCTUM_SUPABASE_URL`, `SANCTUM_SUPABASE_SERVICE_ROLE_KEY` | Sanctum's Supabase project |
| GitHub secret | `PROACTIVE_SUPABASE_URL`, `PROACTIVE_SUPABASE_SERVICE_ROLE_KEY` | Revalor Wellness project (Proactive's `proactive` schema) |
| GitHub secret | `ELEVATE_SUPABASE_URL`, `ELEVATE_SUPABASE_SERVICE_ROLE_KEY` | Elevate's Supabase project |
| GitHub secret (optional) | `VERCEL_AUTOMATION_BYPASS_SECRET` | for protected previews |
| GitHub variable (optional) | `QA_REPORT_URL` | defaults to https://vision-workx.vercel.app |

Migrations: `supabase/migrations/20240101000092_vw_qa.sql` (**main** project)
and `supabase-modules/migrations/20260928000010_vw_workspace_is_test.sql`
(**visionworkx-modules**, `vgyvycepumnrtseciofx`).

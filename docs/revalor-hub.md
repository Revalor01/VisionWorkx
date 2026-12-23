# Revalor Hub

_As of 2026-12-16 — Phase 1 (directory MVP), Phase 2 (client microsites), Phase 3 (client editor) and Phase 3b (admin API)._

A public directory of local client businesses. Full brief: `~/revalor-documents/revalor-hub/`
(build brief from the owner). This repo is the Hub builder (RA); revalor-admin gets a management
view later, only through an admin API documented in `HUB_ADMIN_API.md` (Phase 3b).

## Where things live
- **Data:** `vw_hub_*` tables in the **visionworkx-modules** project
  (`supabase-modules/migrations/20261216000013_vw_hub_directory.sql`). A Hub client is a
  `vw_workspaces` row; `vw_hub_listings.workspace_id` is the one-to-one extension.
- **Pages:** `app/hub/*` — home, `/c/[category]`, `/b/[slug]`, `/search`, `/sitemap.xml`, `/robots.txt`.
- **Logic:** `lib/hub/*` — host routing (`host.ts`), tier gating `can(tenant, feature)` (`tiers.ts`),
  JSON-LD (`jsonld.ts`), public reads (`data.ts`).

## Routing
On a Hub host (`HUB_HOSTS`, default `directory.revalorllc.com`) middleware rewrites every path under
`/hub`, so that host can only serve Hub pages (anything else is the Hub 404). On the app host the
same pages are at `/hub/...` — use that for previews. `/hub` is exempt from maintenance mode.

## Access
Public pages read with the modules **anon** key, so RLS decides what's visible: active listings,
visible sections, running placements. Listings have column-level grants: the public never gets
`street`/`postal_code` (it reads `public_street`/`public_postal_code`, empty when `show_address`
is off). Since Phase 2 it may read `subdomain`, `custom_domain` and `theme` (public by nature once a
site is live). Only the server (service role) writes.
`scripts/modules-isolation-test.mjs` checks all of this.

## Microsites (Phase 2)
- Address: `<subdomain>.sites.revalorllc.com` (`SITES_DOMAIN`). Middleware looks the label up
  (`lib/hub/siteLookup.ts`, anon key, 60 s in-memory cache) and rewrites every path to
  `/sites/<slug>/...`; unknown, paused or Listing-tier names get the "no page here" 404. `/sites` is
  exempt from maintenance mode. Preview on the app host at `/sites/<slug>`.
- Templates (`lib/hub/templates.ts`): `trades`, `professional`, `food_retail`, each with 3 preset
  themes chosen by `theme.preset`. Colours come from code only — never from the database.
- DNS: one wildcard CNAME `*.sites` → `2d2a7e37c564bb91.vercel-dns-017.com` at SiteGround (done
  2026-12-16). Each live site's hostname must also be added to the Vercel project (own certificate):
  `provisionSiteDomain()` in `lib/hub/siteDomains.ts` (admin API, Phase 3b) or
  `vercel domains add <name>.sites.revalorllc.com vision-workx`.
- Reserved names (www, admin, hub, directory, …) are refused by a database check.
- Samples: `scripts/hub-seed-samples.mjs --sites` gives the Microsite/Pro samples addresses
  (`test`, `firststate`, `bluehen`, `sunrise`).

## Page designs (redesign, 2026-12)

The public pages use one stylesheet, `app/hub/hub.css` (tokens and `hub-*` classes, scoped under `.hub-root`), and Red Hat
fonts loaded in `app/hub/layout.tsx`. Each business page (`Profile.tsx`, also the editor preview) is one of four designs in
`app/hub/_components/profile/`, chosen from the stored `template_key` by `pageDesign()` in `lib/hub/design.ts`:
`trades` → Bold, `professional` → Professional, `food_retail` → Showcase, anything else → Classic. No new template keys or
columns. `lib/hub/profileModel.ts` works out links (tier-gated), hours, "open now" (`HUB_TIME_ZONE`, Eastern) and the parts
of each stored section once, so the designs stay thin. Home search takes a service and a town and searches them together
(`/search?q=…&town=…`); ZIP isn't searchable because the search index covers name, tagline, town, service area and about.

## Terms, Privacy and the signup agreement (clickwrap)

- **Pages:** `/terms`, `/privacy` and `/prohibited-businesses` (`/hub/...` on the app host). Every published version stays at `/terms/<version>` and `/privacy/<version>`. Text lives in `lib/hub/legal/*-<version>.ts` (a version is never edited once live: add a file, register it in `lib/hub/legal/index.ts`, bump `CURRENT_*`). Linked from the Hub footer and the signup checkbox.
- **Placeholders:** `scripts/check-legal.mjs` runs before every build and fails a **production** build (`VERCEL_ENV=production`, or `LEGAL_STRICT=1`) while any `[ALL CAPS]` placeholder (it was `[MAILING ADDRESS]` until the address was added) is in the legal text. Previews and local builds only warn. Replace it in all three files, then merge.
- **Signup (`/get-listed`):** an unchecked box above the button, an order summary (plan, billing, price, setup, first renewal, auto-renew and refund line, and for monthly paid plans a bold 3-month-minimum line with the date and the most they could owe). The button stays disabled until the box is ticked; changing plan or billing clears it. The server action rejects a missing `acceptedTerms` or a stale `termsVersion`/`privacyVersion`.
- **Proof:** table `vw_hub_terms_acceptances` in the **modules** project (migration `supabase-modules/migrations/20261219000016_vw_hub_terms_acceptances.sql`): version, SHA-256 of the exact text, privacy version, time, IP, browser, plan, price and setup shown, minimum term, refund window, the checkbox words, and source. Append-only (a trigger refuses UPDATE, DELETE, TRUNCATE); RLS on with no policies. The row is written before anything is emailed; if it fails, the signup fails.
- **Receipt:** the customer is emailed the plan, price, renewal, a link to the exact Terms version, and the refund and cancel lines.
- **Status of the rest:** accounts, Stripe subscriptions, online cancel, the 48-hour refund and minimum-term charge, `build_started_at`, re-acceptance on Terms changes and the acceptance-record export are built (see below). Still not built: the yearly renewal reminder email and the revalor-admin approve / Start build / Download record screens.

## Paid signups, cancel and refunds (Part 2)

Flow: **Get listed** saves the enquiry (`vw_hub_signups`, status `enquiry`) -> Revalor **approves** it (`PATCH /api/admin/hub/signups/<id> {"action":"approve"}`, which emails the customer a payment link `/pay/<token>`) -> the customer re-confirms the Terms and pays on Stripe Checkout -> the webhook marks it `active`, stamps `signup_at`, and creates the customer's workspace + draft listing and invites them as owner (the same `createTenant` the admin API uses).

- **Admin API** (`HUB_ADMIN_API.md`): `GET /signups`, `PATCH /signups/<id>` with `approve`, `decline`, `start_build`. **Start build** sets `build_started_at`; after that the 48-hour refund no longer applies. (A button in revalor-admin is a follow-up.)
- **Cancel:** owners see a **Your plan** card on the workspace Hub tab with a Cancel plan button. It shows the exact amount first and re-checks it on confirm (if it changed, nothing happens until they confirm again).
  - Inside 48 hours and `build_started_at` empty: the subscription is cancelled at once and the first payment (setup fee included) is refunded in full through Stripe. No minimum term. The site is unpublished.
  - Monthly Page/Plus/Pro before `signup_at + 3 months`: the remaining whole months (monthly price x months left after the current one) are charged to the card on file, then the plan ends at the close of the current period. If the card declines, the plan is **not** cancelled.
  - Yearly plans and anything past the minimum term: the plan ends at the close of the period, no charge.
  - Every refund and charge is appended to the row's `charge_log`, and the customer and Revalor get an email. If the automatic refund fails, Revalor gets an ACTION email to refund by hand.
- **Config:** `MIN_TERM_MONTHS` (3) and `REFUND_WINDOW_HOURS` (48) in `lib/hub/terms.ts`; they are also stored on each acceptance row.
- **Stripe setup (you create these; nothing sells until the env vars are set).** One product per plan with a monthly and a yearly recurring price, plus a one-time $199 setup price. Env vars on the VisionWorkx Vercel project: `STRIPE_HUB_PAGE_MONTHLY_PRICE_ID` ($29), `STRIPE_HUB_PAGE_YEARLY_PRICE_ID` ($279), `STRIPE_HUB_PLUS_MONTHLY_PRICE_ID` ($89), `STRIPE_HUB_PLUS_YEARLY_PRICE_ID` ($855), `STRIPE_HUB_PRO_MONTHLY_PRICE_ID` ($159), `STRIPE_HUB_PRO_YEARLY_PRICE_ID` ($1,525), `STRIPE_HUB_SETUP_PRICE_ID` ($199 one-time). The existing Stripe webhook already receives `checkout.session.completed` and `customer.subscription.*`; Hub events are recognised by `metadata.vw_hub_signup_id`, so they never touch Modules billing.
- **Not built yet (Part 3):** the yearly renewal reminder email, and the revalor-admin screens for approve / Start build.
- **Re-acceptance (built):** `lib/hub/legal/index.ts` has `MIN_ACCEPTED_TERMS_VERSION`, the oldest Terms version a customer can have accepted without being asked again. For a typo or contact fix, add a new version file and bump `CURRENT_TERMS_VERSION` only. For a **material** change (fees, renewal, refunds, arbitration, liability) also raise `MIN_ACCEPTED_TERMS_VERSION`: every `active` customer whose latest acceptance is older then sees a blocking prompt (`components/hub/HubTermsGate.tsx`) on their workspace Hub page, and agreeing writes a `reacceptance` row (`/api/workspace/<slug>/hub/terms`). Still to do for a material change: email customers 30 days before it takes effect (not automated).
- **Acceptance record export (built):** `GET /api/admin/hub/signups/<id>/acceptance-record` (Hub admin gate, `HUB_ADMIN_SECRET`) returns every acceptance for that customer's email, the exact Terms/Privacy text for each version, and whether each text still matches the hash saved at the time. `?format=json` (default, downloads) or `?format=html` (printable; Save as PDF) for a Stripe dispute. The "Download acceptance record" button belongs on the revalor-admin Hub screens (Part 3).

## Hub 2.0 design (part A)

- **Look:** `app/hub/hub2.css` (`h2-*` classes, tokens `--h2-*`) is the dark shell for the header, footer, home, `/for-business` and `/pricing`. `hub.css` still styles business pages (their four designs) and legal pages. Get listed keeps its `gl-*` layout from `hub.css`, recoloured dark by the `.hub-root .gl` overrides at the end of `hub2.css`; the agreement box stays dark-on-white on purpose.
- **Header:** `app/hub/_components/SiteHeader.tsx` (client: mobile menu, Escape closes it). Links are built on the server in `app/hub/layout.tsx`.
- **Free CTA:** every "Get Listed FREE" uses `HUB_JOIN_PATH` (`lib/hub/config.ts`), which is `/join` (part B). Paid plans still go through `/get-listed`.
- **Sign In:** `hubSignInUrl()` goes to `<NEXT_PUBLIC_APP_URL>/workspace/login`. Hub hosts don't share cookies with the app host, so owners sign in there.
- **Pricing page:** `/pricing` renders `PLANS` and `ADDONS` from `lib/hub/getListed.ts`. Change prices there (after revalor-admin `/pricing`), never on the page.

## Free signup /join (Hub 2.0 part B)

- **Page:** `app/hub/join/` (page, `JoinClient.tsx`, server action `actions.ts`). Validation and listing-address choice: `lib/hub/join.ts` (unit tested).
- **What a signup does, in order:**
  1. Honeypot, validation, Terms box (`checkAcceptance`). Rate limits fail closed: 5/hour per IP, 3/day per email, 40/hour overall.
  2. Writes an append-only Terms acceptance row (tier `listing`, billing `none`). No row, nothing else happens.
  3. Finds or creates the login: created already confirmed, the same pattern as `/api/start`.
  4. Calls `createTenant(..., { join: { ownerUserId } })`, which creates the workspace, the draft listing and the category, and makes that login the owner directly (no invite).
     - The listing starts with `review_status = 'incomplete'` and `signup_source = 'join'`.
     - It tries the business name, then the name plus the town, then random suffixes.
  5. Emails a sign-in link (`sendAuthEmail`) that lands on `/workspace/<slug>/hub`.
  6. Tells admin@revalorllc.com (best effort; QA emails are skipped).
- **Going public:** still only `status = 'active'`, which only Revalor sets. Owners submit for review in part C.
- **Review columns:** migration `supabase-modules/migrations/20261223000018_vw_hub_review.sql`.
  - Adds `review_status` (incomplete / pending / needs_changes / approved), `submitted_at`, `reviewed_at`, `review_note` and `signup_source` (admin / join).
  - Existing listings become `approved` / `admin`.
  - None of these columns can be read from a browser.
- **Known limit:** whoever types an email gets that inbox's login made owner of the new draft workspace. A draft is never public, and a third party can do this at most 3 times a day per email. The inbox owner gets the sign-in email and can ignore it.

## Review flow (Hub 2.0 part C)

- **Rules (pure, unit tested):** `lib/hub/review.ts`.
  - `submissionGaps`: a listing needs a business name, a category, a description of at least 40 characters, a phone or email, and a town or service area.
  - Also holds the status-card text, the admin action rules and the owner emails.
- **Owner:**
  - A status card at the top of `/workspace/<slug>/hub` (`components/hub/HubReviewCard.tsx`) shows one of: Finish your listing · Submitted for review · Changes needed (with Revalor's note) · Live · Turned off.
  - **Submit for review** calls `POST /api/workspace/<slug>/hub/submit` (owners only). It needs the changes published first and nothing missing. It moves `incomplete`/`needs_changes` to `pending`, then emails admin@revalorllc.com (not for QA workspaces).
  - A Revalor-made draft that's `approved` shows no card (a paid build in progress).
  - Free-plan owners without a paid signup see an "upgrades" link to `/pricing`.
- **Admin:**
  - `GET /api/admin/hub/tenants?review=pending` is the queue.
  - `POST /api/admin/hub/tenants/<slug>/review` approves (goes live) or sends back with a note; owners are emailed.
  - Logic: `lib/hub/reviewServer.ts`. Contract: `HUB_ADMIN_API.md`.
- **After approval:** edits an owner publishes on a live listing show straight away; they aren't re-reviewed.
- **Tests:** QA `visionworkx/hub/review-flow` (needs `HUB_ADMIN_SECRET`, like the other admin API tests).

## Usage counts (Hub 2.0 part D)

- **Privacy:** no cookies, no third-party script and nothing personal.
  - Table `vw_hub_events` (migration `supabase-modules/migrations/20261223000019_vw_hub_events.sql`, RLS on, server only) stores the event, the time, the listing (for listing events) and a short source label.
  - The visitor's address is used only, hashed, for a rate limit (120 per 10 minutes) and is never stored.
  - Bots, link previews and the QA suite (header `x-revalor-qa`) are skipped. QA workspaces never count.
- **Browser side:**
  - `app/hub/_components/HubTracker.tsx` (in the Hub layout) reports profile views and Call / Directions / Website taps. Listing containers carry `data-hub-listing`, `data-hub-source` and `data-hub-website`.
  - It also reports Get Listed clicks (any link to `/join`) and pricing views. `/join` reports `hub_signup_started` on first focus.
  - Events go to `POST /e` on the Hub host (`/hub/e` on the app host) with `fetch(..., { keepalive: true })`. The endpoint accepts only the browser events listed in `lib/hub/events.ts`.
- **Server side:** `recordHubEvent()` (`lib/hub/eventsServer.ts`) records signup completed, profile submitted, upgrade started (a paid enquiry) and upgrade completed (Stripe activation). It is best effort and never breaks the flow.
- **Reading the counts:**
  - Admin: `GET /api/admin/hub/tenants/<slug>/analytics` (views, calls, directions, website clicks per month) and `GET /api/admin/hub/funnel`.
  - Owners: a live listing shows **Listing performance** (last 30 days) on its Hub tab.
  - Months before `TRACKING_START_MONTH` show "—", never 0.

## Get listed page

`app/hub/get-listed/` (page, `GetListedClient.tsx`, server action `actions.ts`). Plans, add-ons, checklist, totals and the
enquiry email are all in `lib/hub/getListed.ts`; keep its prices in step with revalor-admin `/pricing`. The form is a server
action (not an `/api` route) because the Hub host rewrites every path under `/hub`. Nothing is stored: the enquiry goes by
Resend (`RESEND_API_KEY`) to admin@revalorllc.com, rate limited per IP, per email and overall with `vw_rate_check`, with a
honeypot field.

## Microsite vs website page

`app/hub/microsite-vs-website/`. All figures are in `lib/hub/compare.ts`: Hub Page cost is computed from `PLANS` in `getListed.ts`
(monthly billing, no setup fee); the full-website figures ($1,500 freelancer, $5,000 agency, $30/mo upkeep) are fixed low-end
published numbers with the sources footer kept on the page. Hub Plus is deliberately not charted: at $89/mo plus setup it costs
more than a freelancer site over 3 years, so the comparison is Hub Page only.

## Client editor (Phase 3)
- Owners sign in with the normal workspace login (password or emailed link) and see a **Hub listing** tab
  (`/workspace/<slug>/hub`, owners only, shown when the workspace has a listing). Editor: `components/hub/HubEditor.tsx`.
- Tabs: Profile (text, contact, hide street, areas served, socials, up to 3 categories), Hours (per day, up to
  two ranges), Photos (logo, main photo, gallery), Sections (services, reviews, gallery, FAQ, closing CTA — only
  those the tier allows), Look (Microsite/Pro: template + preset theme only).
- **Draft → preview → publish.** `PUT/DELETE /api/workspace/<slug>/hub/draft` saves/discards the draft
  (`vw_hub_drafts`, server-only); `/hub-preview/<slug>?view=site|profile` renders the draft for the owner (noindex);
  `POST /api/workspace/<slug>/hub/publish` re-checks and calls `vw_hub_publish()` (service role only), which
  copies it into the listing, sections and categories in one step and clears the draft.
- Every save is checked by `validateDraft()` in `lib/hub/editor.ts` (lengths, times, https links, tier sections,
  photos only from the owner's own folder or already live). Owners can't change slug, tier, status, site
  address or placements.
- Photos: `POST /api/workspace/<slug>/hub/upload` returns a one-time signed upload link to
  `vw-hub-media/<workspace id>/<uuid>.<ext>` (public bucket, no storage policies, jpg/png/webp ≤ 5 MB, 200
  files and 100 upload links per workspace per day, logged in `vw_hub_upload_links`). Publish/discard delete unused photos older than 30 minutes.
- The veteran-owned badge is NOT owner-editable: Revalor verifies it.

## Admin API (Phase 3b)
`/api/admin/hub/*` — tenants (list/detail/create/patch), leads, analytics, placements, categories. Bearer
`HUB_ADMIN_SECRET` (revalor-admin server) or the operator's admin SSO session (`hubAdminGate`,
`lib/hub/adminServer.ts`). Full contract for Anubis: **`HUB_ADMIN_API.md`** (repo root). Setting a subdomain
connects it on Vercel (`provisionSiteDomain`, team id defaults to the Revalor team). No deletes: pause hides,
placements are ended not removed. QA: `qa/products/visionworkx/hub-admin.qa.ts` (lifecycle test skips when
`HUB_ADMIN_SECRET` isn't in the run's env).

## Owner guide

`app/workspace/[slug]/hub/help/page.tsx` is the owner's field-by-field guide. Keep it in step with:
- `components/hub/HubEditor.tsx`: fields and buttons.
- `lib/hub/editor.ts`: limits.
- `lib/hub/review.ts`: submission requirements.
- `lib/hub/tiers.ts`: what each plan unlocks.

The QA step in `visionworkx/hub/upgrade-request` checks that it opens from the Hub tab.

## Paid upgrades of an existing listing

`vw_hub_signups.kind` is `new` (Get listed: paying creates the workspace and listing) or `upgrade` (an existing listing: paying raises its tier).

- **Owner:** the Hub tab's "Upgrade your listing" card posts to `POST /api/workspace/<slug>/hub/upgrade`. That creates an `enquiry` and emails the team.
- **Admin:** `POST /api/admin/hub/tenants/<slug>/upgrade-link` creates the request already approved and emails the owner the payment link.
- **Paying and ending:** both use the existing `/pay/<token>` page, with Terms acceptance and Stripe Checkout. The webhook's `completeHubCheckout` calls `applyPaidTier`. When the plan ends, `endPlanOnListing` drops an upgrade back to `listing`; a `new` signup's listing is paused as before.
- **One open upgrade per listing:** enforced by a partial unique index.
- **Code:** `lib/hub/upgrade.ts` (pure) and `lib/hub/upgradeServer.ts`.
- **Admin Change tier** (`PATCH { tier }`) never bills anyone.

## Env vars (optional; safe defaults)
| Var | Where | Default |
|---|---|---|
| `HUB_HOSTS` | Vercel (vision-workx) | `directory.revalorllc.com` |
| `HUB_ORIGIN` | Vercel (vision-workx) | `https://directory.revalorllc.com` (canonical URLs, sitemap, JSON-LD) |
| `SITES_DOMAIN` | Vercel (vision-workx) | `sites.revalorllc.com` |
| `HUB_VERCEL_PROJECT` | Vercel (vision-workx) | `vision-workx` (where microsite hostnames are added) |
| `HUB_VERCEL_TEAM_ID` | Vercel (vision-workx) | the Revalor team id |
| `HUB_ADMIN_SECRET` | Vercel (vision-workx) — **required for revalor-admin** | none: bearer key for `/api/admin/hub/*` (≥ 32 chars) |

## DNS
(`hub.revalorllc.com` is taken: it is the Christian Friends Hub site, a separate Vercel project. Never move it.)

`directory.revalorllc.com`: CNAME to Vercel at SiteGround, then add the domain to the vision-workx
Vercel project (same as the other branded subdomains).

## Sample listings
`node --env-file=.env.local scripts/hub-seed-samples.mjs` (add `--dry-run` first). 7 fictional
businesses: workspace slugs `hub-sample-*`, `billing_status = 'comped'`, `is_sample = true`
(badged, noindex, not in the sitemap). Re-runnable; never deletes.

## Tests
`lib/hub/hub.test.ts`, `middleware.test.ts`, QA `qa/products/visionworkx/hub.qa.ts`.

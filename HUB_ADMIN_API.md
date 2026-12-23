# Revalor Hub admin API

_For revalor-admin (Anubis, Phase 4). Served by VisionWorkx. Version 1, 2026-12-16._

Server-side routes to manage Revalor Hub businesses ("tenants"): list, create, go live or pause, change plan,
set the microsite address, manage featured spots, read leads and analytics. Each tenant is a VisionWorkx
workspace plus its Hub listing in the **visionworkx-modules** database. revalor-admin calls these routes only —
it never reads the modules database directly.

## Base URL and auth

```
https://vision-workx.vercel.app/api/admin/hub
Authorization: Bearer <HUB_ADMIN_SECRET>
Content-Type: application/json            (POST / PATCH)
```

- **Server to server only.** Call from revalor-admin's server code (route handlers / server actions), never from
  the browser. Store the key in revalor-admin's Vercel env as `VISIONWORKX_HUB_ADMIN_SECRET` (same value as
  `HUB_ADMIN_SECRET` on vision-workx). The key is at least 32 characters; anything else is refused.
- The Revalor operator signed in to VisionWorkx admin (shared admin SSO cookie) may also call these routes from a
  browser on the VisionWorkx host. Clients' workspace logins are always refused.
- Responses are JSON with `Cache-Control: no-store`. Errors are `{ "error": "<plain English>" }` with:
  `400` bad input · `401` missing/wrong key (the `Bearer ` prefix is required) · `403` browser (cookie) change
  that isn't a same-origin JSON request · `404` no such tenant/workspace/placement/category · `409` conflict
  (slug/subdomain taken, already ended) · `500` server problem · `503` modules database not configured.
- Tenants are addressed by their **Hub slug** (the `/b/<slug>` in the directory URL), which never changes.
- Times are ISO 8601 UTC. QA test workspaces are hidden from lists.

## Field reference

| Field | Values |
|---|---|
| `tier` | `listing` (Hub profile only) · `microsite` (+ one-page site at `<subdomain>.sites.revalorllc.com`) · `pro` (+ custom domain, Phase 6) |
| `status` | `draft` (not public; new tenants start here) · `active` (public) · `paused` (hidden immediately) |
| `template_key` | `trades` · `professional` · `food_retail` |
| placement `type` | `featured` (Hub home) · `category_top` (top of a category; needs `category_slug`) · `spotlight` |
| `profile_url` | Directory page, e.g. `https://directory.revalorllc.com/b/joes-plumbing` |
| `site_url` | Microsite, or `null` when the tier has none or no subdomain is set |
| `review_status` | `incomplete` (free /join signup, owner still filling it in) · `pending` (owner submitted it: **your review queue**) · `needs_changes` (sent back with `review_note`) · `approved`. Listings Revalor creates start `approved`. |
| `signup_source` | `admin` (made by Revalor or a paid signup) · `join` (free self-serve signup) |
| `submitted_at` / `reviewed_at` / `review_note` | When the owner last submitted, when Revalor last decided, Revalor's note to the owner (≤1000 chars) |

---

## Tenants

### `GET /tenants`
List tenants, sorted by name. Query (all optional): `status`, `tier`, `review` (a `review_status`; `review=pending` is the review queue), `q` (name contains, max 100 chars),
`samples=include|exclude|only` (default `include`; sample listings are Revalor's demos). Returns at most
1000 tenants. (`tests=include` also shows QA test tenants — for the test suite only.)

```json
{ "tenants": [ {
  "workspace_id": "6f1c…", "slug": "harbor-line-plumbing", "business_name": "Harbor Line Plumbing",
  "tier": "microsite", "status": "active", "subdomain": "test", "custom_domain": null,
  "template_key": "trades", "theme": { "preset": "established" }, "is_sample": true, "veteran_owned": true,
  "city": "Dover", "region": "DE", "phone": "(302) 555-0101", "email": null,
  "review_status": "approved", "submitted_at": null, "reviewed_at": null, "review_note": null, "signup_source": "admin",
  "created_at": "2026-12-16T…", "updated_at": "2026-12-16T…",
  "profile_url": "https://directory.revalorllc.com/b/harbor-line-plumbing",
  "site_url": "https://test.sites.revalorllc.com",
  "categories": [ { "slug": "plumbing", "name": "Plumbing", "primary": true } ],
  "owners": [ "owner@example.com" ], "has_draft": false, "leads_30d": 3
} ] }
```
`has_draft` = the owner has unpublished edits. `leads_30d` = form submissions in the last 30 days.

### `GET /tenants/<slug>`
The listing columns above (`profile_url`, `site_url`, `categories` too — but **not** `owners`, `has_draft`
or `leads_30d`) plus the full listing (`tagline`, `about`, `website_url`, `street`, `postal_code`,
`show_address`, `service_area`, `hours`, `socials`, `logo_url`, `hero_url`), `workspace`
(`slug`, `name`, `plan`, `billing_status` — the VisionWorkx Modules plan, separate from the Hub tier),
`members` (`[{ email, role }]`), `sections` (`[{ id, type, position, visible, content }]`), `placements`
(`[{ id, type, category_slug, starts_at, ends_at, live }]`) and `draft_updated_at` (or `null`).
`street`/`postal_code` are returned even when the business hides its address publicly — don't show them on
public pages.

### `POST /tenants` → `201`
Create a tenant. It starts as `status: "draft"` (not public) until you PATCH it to `active`.

```json
{
  "business_name": "Joe's Plumbing",          // required, 1–120
  "slug": "joes-plumbing",                    // optional; made from the name if left out (3–48, a-z 0-9 -)
  "tier": "microsite",                        // optional, default "listing"
  "template_key": "trades",                   // optional, default "trades"
  "city": "Dover", "region": "DE", "phone": "(302) 555-0100", "email": "joe@example.com",   // optional
  "categories": ["plumbing"],                 // optional, up to 3 category slugs; first = primary
  "owner_email": "joe@example.com",           // optional: invites them as owner (email from VisionWorkx)
  "workspace_slug": "joes-workspace"          // optional: attach to an EXISTING VisionWorkx workspace
}
```
Without `workspace_slug` a new workspace is created (named after the business; its workspace slug is the
Hub slug, or `<first 40 chars>-hub` if that workspace slug is already used). `404` if `workspace_slug` doesn't exist. Response:
`{ "tenant": { …, "profile_url", "site_url" }, "created_workspace": true, "invite": { "ok": true, "invited": true } | null }`.
`invite.invited: false` means they already had a login and were just added. `409` if the slug is taken or the
workspace is already in the Hub. Unknown category slugs are skipped.

### `PATCH /tenants/<slug>`
Send only what changes:

```json
{ "status": "active", "tier": "pro", "subdomain": "joes", "template_key": "trades",
  "veteran_owned": true, "business_name": "Joe's Plumbing & Heating" }
```
- `status`: go live (`active`), hide (`paused`), or back to `draft`.
- `tier`: moving down to `listing` stops the microsite at once (its address is kept for later).
- `subdomain`: the microsite address `<subdomain>.sites.revalorllc.com` (lowercase, 1–63, not reserved such as
  `www`, `admin`, `hub`, `directory`). `null` removes it. When a Microsite/Pro tenant gets a new address (or an
  upgrade gives an existing address a site) it's connected on Vercel automatically; the response's `domain`
  says how that went: `{ "ok": true, "hostname": "joes.sites.revalorllc.com" }` or
  `{ "ok": false, "hostname": …, "error": "…" }` (the address is still saved — retry by PATCHing it again or tell RA).
- `veteran_owned`: Revalor verifies this; owners can't set it themselves.
- Not changeable here: `slug`, and the business's own content (owners edit that in their workspace).

Response: `{ "tenant": { … }, "domain": null | { … } }`. `409` subdomain already used; `400` reserved/badly formed.

### `GET /tenants/<slug>/leads`
The tenant's leads (VisionWorkx form submissions), newest first. **Personal data** — show only to Revalor staff.
Query: `limit` 1–100 (default 50), `before=<created_at of the last lead you have>` for the next page.

```json
{ "leads": [ { "id": "…", "created_at": "…", "status": "new", "source_url": "https://…",
  "data": { "name": "Sam", "email": "sam@example.com", "phone": "…", "message": "…" },
  "module": { "name": "Contact form", "type": "lead_capture" } } ],
  "next_before": "2026-12-01T…" }
```
`data` keys are whatever the form asked for. (Paging is by `created_at`; two leads with the exact same
timestamp at a page boundary could be skipped — rare enough to ignore for admin views.) `status` is `new|contacted|won|lost`. `next_before` is `null` on
the last page.

### `POST /tenants/<slug>/review`
Decide a submitted free listing. Body: `{ "action": "approve" }` or `{ "action": "send_back", "note": "Please add your hours." }`
(note required, ≤1000 chars).
- **approve** (from `pending`, `needs_changes` or `incomplete`): `review_status` → `approved`, `status` → `active` (public now).
- **send_back** (only from `pending`): `review_status` → `needs_changes` with the note; the owner sees it on their Hub tab and can resubmit.
- The owners get an email either way (QA addresses skipped).
- 409 when the listing isn't in a state that allows the action, or changed meanwhile.

`{ "tenant": { "slug", "status", "review_status", "reviewed_at", "review_note" }, "emailed": 1 }`

`PATCH /tenants/<slug>` with `status: "active"` also marks a not-yet-approved listing `approved`.

### `GET /tenants/<slug>/analytics`
Per month, oldest first. Query: `months` 1–24 (default 6).
```json
{ "slug": "joes-plumbing", "tracking": { "leads": true, "page_events": true, "since": "2026-12" },
  "months": [ { "month": "2026-12", "leads": 4, "views": 31, "calls": 3, "website_clicks": 1, "directions": 2 } ] }
```
- `views` are profile page views. `calls`, `directions` and `website_clicks` are taps on those buttons, on the profile or on the listing's card in search, categories and the home page.
- These are counts of views and taps, not unique people. Bots and the QA suite aren't counted, and nothing personal is stored.
- Months before `tracking.since` are `null` (show "—"), never 0.
- Lead counts use at most 20,000 submissions per request.

## Upgrade an existing listing (paid)

`POST /tenants/<slug>/upgrade-link` with `{ "plan": "page" | "plus" | "pro", "billing"?: "monthly" | "yearly" }`

- Emails the listing's owner a payment link for that plan; the link is approved at once.
- On the payment page they review the Terms and pay through Stripe. Paying raises **this** listing's tier.
- Nothing changes and nothing is charged until they pay.
- When the paid plan ends, the listing drops back to the free Hub Listing tier instead of being hidden.
- Returns `201 { signup_id, pay_url, emailed }`.
- `400`: not a paid plan, or not a step up from the current tier.
- `404`: no such tenant.
- `409`: an upgrade is already waiting for payment, the listing already has a paid plan, or there's no owner login to bill.

**Change tier is not billing.** `PATCH /tenants/<slug>` `{ tier }` switches features on at once and charges nobody. Use it for comps and fixes only. Paid tiers should come from `upgrade-link` or Get listed.

Owners can also ask for an upgrade themselves from their Hub tab. That creates the same kind of request, waiting in Signups as an `enquiry` with `kind: "upgrade"`; approving it emails the payment link.

## Funnel

### `GET /funnel`
How many times each Hub 2.0 funnel event happened. Query: `days` 1–365 (default 30).
```json
{ "days": 30, "since": "2026-11-23T…", "tracking_since": "2026-12",
  "events": { "hub_cta_get_listed_click": 120, "hub_signup_started": 40, "hub_signup_completed": 12, "hub_profile_submitted": 8,
              "hub_pricing_viewed": 90, "hub_upgrade_started": 3, "hub_upgrade_completed": 1 } }
```
- **Recorded in the browser:**
  - `hub_cta_get_listed_click`: any link to `/join`.
  - `hub_signup_started`: the first focus on the `/join` form.
  - `hub_pricing_viewed`.
- **Recorded on the server:**
  - `hub_signup_completed`: free account and draft created.
  - `hub_profile_submitted`: Submit for review.
  - `hub_upgrade_started`: a paid-plan enquiry sent from Get listed.
  - `hub_upgrade_completed`: the Stripe payment activated the plan.

## Placements (paid spots)

### `GET /placements`
Query: `state=live|upcoming|ended|all` (default `live`), `type`, `slug`. At most 500, newest start first.
```json
{ "placements": [ { "id": "…", "type": "featured", "slug": "joes-plumbing", "business_name": "Joe's Plumbing",
  "category_slug": null, "starts_at": "…", "ends_at": "…", "live": true, "created_at": "…" } ] }
```

### `POST /placements` → `201`
```json
{ "slug": "joes-plumbing", "type": "category_top", "category_slug": "plumbing",
  "starts_at": "2027-01-01T00:00:00Z",   // optional, default now
  "days": 30 }                            // or "ends_at": "<ISO>"; at most 366 days
```
Response: `{ "placement": { … }, "warning": null | "The tenant isn't live, so this placement won't show until it is." }`.
A placement only shows while the tenant is `active`.

### `PATCH /placements/<id>`
`{ "end": true }` ends it now (an upcoming one is cancelled), or `{ "ends_at": "<ISO>" }` moves the end date
(after `starts_at`, at most 366 days after it). Placements are never deleted, so the history stays for billing
and reports. `409` if it has already ended (create a new one instead). `404` for an unknown id.

## Categories

### `GET /categories`
`{ "categories": [ { "id", "slug", "name", "description", "position", "active" } ] }` — for pickers.

---

## Setup

| Where | Env var | Value |
|---|---|---|
| Vercel · vision-workx (Production + Preview) | `HUB_ADMIN_SECRET` | random, 64 hex chars |
| Vercel · revalor-admin | `VISIONWORKX_HUB_ADMIN_SECRET` | the same value |

Optional on vision-workx: `HUB_VERCEL_PROJECT` (default `vision-workx`) and `HUB_VERCEL_TEAM_ID` (default the
Revalor team) — where microsite addresses are connected; uses the existing `VERCEL_API_TOKEN`.

Quick check (from a terminal, with the key in `$KEY`):
```
curl -s https://vision-workx.vercel.app/api/admin/hub/categories -H "Authorization: Bearer $KEY"
```

## Not yet (later phases)
- Billing (Stripe tiers, failed payment → pause) and custom domains — Phase 6. Until then tier and status are set
  by hand through this API.
- Microsite contact forms feeding leads — Phase 7 (leads today come from VisionWorkx modules).

Code: `app/api/admin/hub/*`, checks in `lib/hub/admin.ts`, tests in `lib/hub/admin.test.ts` and
`qa/products/visionworkx/hub-admin.qa.ts`.

## Signups (paid customers)

### `GET /signups?status=`
Enquiries and customers, newest first. `status`: `enquiry` · `approved` · `active` · `canceling` · `ended` · `refunded` · `declined`.
Each row has the plan (`tier`, `billing`), contact details, `signup_at` (payment time), `build_started_at`, `minimum_term_ends`, `ends_at`,
`workspace_id`, `charge_log` (every refund or minimum-term charge made) and, while `approved`, `pay_url`. Personal data: staff only.

### `PATCH /signups/<id>`
`{ "action": "approve" }` emails the customer their payment link and returns `{ pay_url, emailed }`. Not for `listing` (free).
`{ "action": "decline" }` closes an enquiry. `{ "action": "start_build" }` stamps `build_started_at` on an `active` signup: from then on the
48-hour refund no longer applies, so call it when work really starts. `409` when the signup isn't in a state that allows it.

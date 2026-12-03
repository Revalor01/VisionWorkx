# VisionWorkx modules — details

> Moved from `CLAUDE.md` on 2026-12-03. The rules that must always be followed (separate project,
> separate migrations folder, isolation test) stay in CLAUDE.md; this file holds the detail.

## VisionWorkx modules database (A4) — a SEPARATE Supabase project
Embeddable-module data (workspaces, modules, client customers' submissions) lives in the dedicated
**visionworkx-modules** project (`vgyvycepumnrtseciofx`, us-east-1), NOT the main project above.
Migrations: `supabase-modules/migrations` (never mix with `supabase/migrations`). Code: `lib/modules/*`,
`public/embed.js`, `/m/[publicId]`, `/api/m/*`, `/workspace`, `/admin/modules`. Env: `MODULES_SUPABASE_URL`,
`NEXT_PUBLIC_MODULES_SUPABASE_URL`, `NEXT_PUBLIC_MODULES_SUPABASE_ANON_KEY`, `MODULES_SUPABASE_SERVICE_ROLE_KEY`,
`MODULES_DIRECTORY_SECRET`. Embed origin: `https://modules.revalorllc.com`. After any modules migration run
`scripts/modules-isolation-test.mjs`. revalor-admin reads it only via `/api/internal/modules-directory`.
Lead Capture (A5): owners build forms at `/workspace/<slug>/modules/new` — plain English is drafted by
**Claude Haiku 4.5** (`lib/modules/formFromPrompt.ts`, structured outputs, logged to `ai_usage_log` as
`module_config`, 20 drafts/hour/workspace). File fields upload to the private `vw-uploads` bucket via one-time
signed links (`/api/m/[id]/upload`); the submit route re-checks each file with `storage.info()`; members download
via `/api/workspace/[slug]/file` (5-min signed links). `/api/cron/modules-upload-cleanup` (daily 06:30 UTC)
deletes uploads older than 24h that no submission references (`vw_orphan_uploads()`).
Automation (A6): emails are SENT by revalor-automation (modules DB, `vw_automation` role). VisionWorkx owns the
schema (`20260926000003_vw_automation.sql`), the `/workspace/<slug>/emails` page (usage vs plan, send log, owner
template editing via `PUT /api/workspace/[slug]/templates`; defaults mirrored in `lib/modules/emailDefaults.ts`
— keep in sync with revalor-automation `lib/vw/templates.mjs`), and `email_usage` in the modules directory.
AI receptionist: module type `receptionist`, code in `lib/receptionist/*`, public chat at `/api/m/[id]/chat`
(embed `data-widget="chat"`), tables `vw_receptionist_*` (members read their own workspace only, service role writes).
It answers only from the owner's facts and books only through a live booking module in the same workspace.
Leads are ordinary submissions. Details, including the limits and abuse caps: `docs/receptionist.md`.

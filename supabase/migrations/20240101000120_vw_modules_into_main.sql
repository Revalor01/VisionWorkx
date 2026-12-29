-- APPLIED to the main VisionWorkx project (etiddiiqmcipmqsktjvf) on 2026-12-28; kept here as the record.
-- Modules schema for the VisionWorkx project: tables, rules, functions and 2 storage buckets. No data.
begin;

-- ===== 20260925000001_vw_core.sql =====
-- VisionWorkx modules core (A4). Lives in the DEDICATED "visionworkx-modules"
-- Supabase project — NOT the main VisionWorkx project — because submissions are
-- our clients' customers' personal data. Nothing here touches the main project.
--
-- Access model (plain English):
--   * Client logins (Supabase Auth in THIS project) belong to workspaces through
--     vw_workspace_members (role owner | staff). They can only ever see rows for
--     workspaces they belong to.
--   * Visitors on client websites never talk to the database. The VisionWorkx
--     server (service role) validates and stores their submissions.
--   * Operator-only data (events queue, webhook log, rate-limit hits) has RLS on
--     and NO policies, so only the server can touch it.

create extension if not exists pgcrypto;

-- ── helpers ─────────────────────────────────────────────────────────────────
create or replace function public.vw_touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end $$;

-- ── workspaces: one per client business ─────────────────────────────────────
create table public.vw_workspaces (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null check (char_length(name) between 1 and 120),
  slug               text not null unique check (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$'),
  domains            text[] not null default '{}',   -- hostnames allowed to embed, e.g. {example.com,www.example.com}
  brand              jsonb not null default '{}'::jsonb, -- {color, font, radius}
  logo_url           text check (logo_url is null or logo_url ~ '^https://'),
  notification_email text check (notification_email is null or char_length(notification_email) <= 254),
  time_zone          text not null default 'America/New_York',
  webhook_url        text check (webhook_url is null or webhook_url ~ '^https://'),
  webhook_secret     text not null default encode(gen_random_bytes(24), 'hex'),
  plan               text not null default 'free' check (plan in ('free','starter','growth','pro')),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create trigger vw_workspaces_touch before update on public.vw_workspaces
  for each row execute function public.vw_touch_updated_at();

create table public.vw_workspace_members (
  workspace_id uuid not null references public.vw_workspaces(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  role         text not null check (role in ('owner','staff')),
  created_at   timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index vw_workspace_members_user_idx on public.vw_workspace_members (user_id);

-- Membership checks used by every policy. SECURITY DEFINER so the policy on
-- vw_workspace_members itself doesn't recurse.
create or replace function public.vw_is_member(ws uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.vw_workspace_members
                 where workspace_id = ws and user_id = auth.uid());
$$;
create or replace function public.vw_is_owner(ws uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.vw_workspace_members
                 where workspace_id = ws and user_id = auth.uid() and role = 'owner');
$$;
revoke all on function public.vw_is_member(uuid) from public;
revoke all on function public.vw_is_owner(uuid) from public;
grant execute on function public.vw_is_member(uuid) to authenticated;
grant execute on function public.vw_is_owner(uuid) to authenticated;

-- ── modules ─────────────────────────────────────────────────────────────────
create table public.vw_modules (
  id           uuid primary key default gen_random_uuid(),
  public_id    text not null unique default ('m_' || encode(gen_random_bytes(9), 'hex')), -- goes in the embed snippet
  workspace_id uuid not null references public.vw_workspaces(id) on delete cascade,
  type         text not null check (type in ('lead_capture','booking','quote_calculator','intake_form')),
  name         text not null check (char_length(name) between 1 and 120),
  config       jsonb not null default '{}'::jsonb,
  status       text not null default 'draft' check (status in ('draft','live','paused')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index vw_modules_workspace_idx on public.vw_modules (workspace_id);
create trigger vw_modules_touch before update on public.vw_modules
  for each row execute function public.vw_touch_updated_at();

-- ── submissions ─────────────────────────────────────────────────────────────
create table public.vw_submissions (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.vw_workspaces(id) on delete cascade,
  module_id    uuid not null references public.vw_modules(id) on delete cascade,
  data         jsonb not null,
  status       text not null default 'new' check (status in ('new','contacted','won','lost')),
  notes        text not null default '' check (char_length(notes) <= 5000),
  source_url   text check (source_url is null or char_length(source_url) <= 500),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index vw_submissions_ws_created_idx on public.vw_submissions (workspace_id, created_at desc);
create index vw_submissions_module_idx on public.vw_submissions (module_id);
create trigger vw_submissions_touch before update on public.vw_submissions
  for each row execute function public.vw_touch_updated_at();

-- ── events for the automation service (A6) ─────────────────────────────────
create table public.vw_events (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.vw_workspaces(id) on delete cascade,
  module_id     uuid references public.vw_modules(id) on delete cascade,
  submission_id uuid references public.vw_submissions(id) on delete cascade,
  type          text not null check (type in ('submission.created')),
  payload       jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now(),
  delivered_at  timestamptz
);
create index vw_events_undelivered_idx on public.vw_events (created_at) where delivered_at is null;

-- ── outgoing webhook log ────────────────────────────────────────────────────
create table public.vw_webhook_deliveries (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.vw_workspaces(id) on delete cascade,
  submission_id uuid references public.vw_submissions(id) on delete cascade,
  status_code   integer,
  error         text,
  created_at    timestamptz not null default now()
);
create index vw_webhook_deliveries_ws_idx on public.vw_webhook_deliveries (workspace_id, created_at desc);

-- ── durable rate limiting (shared across all server instances) ─────────────
create table public.vw_rate_hits (
  key    text not null,
  hit_at timestamptz not null default now()
);
create index vw_rate_hits_key_idx on public.vw_rate_hits (key, hit_at);

-- Returns true and records a hit if `key` is under `max_hits` in the last
-- `window_seconds`; false (no hit recorded) otherwise. Server-only.
create or replace function public.vw_rate_check(p_key text, max_hits integer, window_seconds integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  delete from public.vw_rate_hits where key = p_key and hit_at < now() - make_interval(secs => window_seconds);
  select count(*) into n from public.vw_rate_hits where key = p_key;
  if n >= max_hits then return false; end if;
  insert into public.vw_rate_hits (key) values (p_key);
  return true;
end $$;
revoke all on function public.vw_rate_check(text, integer, integer) from public, anon, authenticated;
grant execute on function public.vw_rate_check(text, integer, integer) to service_role;

-- ── Row Level Security ──────────────────────────────────────────────────────
alter table public.vw_workspaces         enable row level security;
alter table public.vw_workspace_members  enable row level security;
alter table public.vw_modules            enable row level security;
alter table public.vw_submissions        enable row level security;
alter table public.vw_events             enable row level security;
alter table public.vw_webhook_deliveries enable row level security;
alter table public.vw_rate_hits          enable row level security;

-- Workspaces: members can see their workspace; only owners can edit it, and
-- only the business-facing columns (not plan, slug or webhook secret).
create policy "members read own workspace" on public.vw_workspaces
  for select to authenticated using (public.vw_is_member(id));
create policy "owners update own workspace" on public.vw_workspaces
  for update to authenticated using (public.vw_is_owner(id)) with check (public.vw_is_owner(id));
revoke insert, update, delete on public.vw_workspaces from anon, authenticated;
grant update (name, domains, brand, logo_url, notification_email, time_zone, webhook_url)
  on public.vw_workspaces to authenticated;
-- Column-level read: the webhook signing secret is never readable by client
-- logins (RLS is row-level only). Owners see it via a server route instead.
revoke select on public.vw_workspaces from anon, authenticated;
grant select (id, name, slug, domains, brand, logo_url, notification_email, time_zone, webhook_url, plan, created_at, updated_at)
  on public.vw_workspaces to authenticated;

-- Members: you can see who else is in your workspace. Membership changes are
-- server-only (invites go through the operator).
create policy "members read own workspace members" on public.vw_workspace_members
  for select to authenticated using (public.vw_is_member(workspace_id));
revoke insert, update, delete on public.vw_workspace_members from anon, authenticated;

-- Modules: members can see their workspace's modules; owners can edit name,
-- config and status. Creating/deleting modules is server-only for now.
create policy "members read own modules" on public.vw_modules
  for select to authenticated using (public.vw_is_member(workspace_id));
create policy "owners update own modules" on public.vw_modules
  for update to authenticated using (public.vw_is_owner(workspace_id)) with check (public.vw_is_owner(workspace_id));
revoke insert, update, delete on public.vw_modules from anon, authenticated;
grant update (name, config, status) on public.vw_modules to authenticated;

-- Submissions: members can see their workspace's submissions and change only
-- status and notes. New submissions arrive only through the server.
create policy "members read own submissions" on public.vw_submissions
  for select to authenticated using (public.vw_is_member(workspace_id));
create policy "members update own submissions" on public.vw_submissions
  for update to authenticated using (public.vw_is_member(workspace_id)) with check (public.vw_is_member(workspace_id));
revoke insert, update, delete on public.vw_submissions from anon, authenticated;
grant update (status, notes) on public.vw_submissions to authenticated;

-- Webhook log: owners can see delivery results for their workspace.
create policy "owners read own webhook deliveries" on public.vw_webhook_deliveries
  for select to authenticated using (public.vw_is_owner(workspace_id));
revoke insert, update, delete on public.vw_webhook_deliveries from anon, authenticated;

-- vw_events and vw_rate_hits: RLS on, no policies => server (service role) only.
revoke all on public.vw_events, public.vw_rate_hits from anon, authenticated;

-- ===== 20260926000002_vw_uploads_bucket.sql =====
-- A5 Lead Capture: private storage for files visitors attach to module forms
-- (photos, PDFs), up to 10 MB each.
--
-- Access (plain English): the bucket is PRIVATE and has NO storage policies,
-- so no browser — visitor or workspace member — can list, read or write it
-- directly. The VisionWorkx server (service role) hands out one-time signed
-- UPLOAD links to visitors after domain + rate-limit checks, and short-lived
-- signed DOWNLOAD links to signed-in members of the owning workspace only.
-- Paths are <module uuid>/<random uuid>/<file name>.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'vw-uploads', 'vw-uploads', false, 10485760,
  array['image/jpeg','image/png','image/webp','image/gif','image/heic','image/heif','application/pdf']
)
on conflict (id) do nothing;

-- ===== 20260926000003_vw_automation.sql =====
-- A6 VisionWorkx Automation: email templates, send log, monthly usage, a
-- scheduled-jobs queue, suppressions, and a restricted role for the
-- revalor-automation service (modules DB only).
--
-- Access (plain English):
--   * Workspace members can READ their workspace's send log and usage (so the
--     dashboard can show "emails sent" and "37 of 100 this month").
--   * Owners can READ their templates; changing them goes through the
--     VisionWorkx server (owner-checked), like module edits.
--   * Scheduled jobs and suppressions are server-only (RLS on, no policies).
--   * revalor-automation connects as the vw_automation role, which can only
--     read what it needs to send, mark events done, and write logs/usage/jobs/
--     suppressions. It cannot read or change anything else. Its password is
--     set separately, never in this file.

-- ── workspace additions ─────────────────────────────────────────────────────
alter table public.vw_workspaces
  add column if not exists sending_domain text
    check (sending_domain is null or sending_domain ~ '^[a-z0-9.-]+\.[a-z]{2,}$');
-- A domain the operator has verified in Resend (SPF/DKIM). When set, mail is
-- sent from notifications@<sending_domain>; otherwise from notify.revalorllc.com.

-- ── templates ───────────────────────────────────────────────────────────────
create table public.vw_email_templates (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.vw_workspaces(id) on delete cascade,
  module_id    uuid references public.vw_modules(id) on delete cascade, -- null = workspace default
  kind         text not null check (kind in ('customer_confirmation','owner_alert','follow_up','review_request','reminder')),
  enabled      boolean not null default true,
  subject      text not null check (char_length(subject) between 1 and 200),
  body         text not null check (char_length(body) between 1 and 5000),
  delay_hours  integer not null default 0 check (delay_hours between 0 and 2160), -- scheduled kinds only
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index vw_email_templates_scope_key
  on public.vw_email_templates (workspace_id, coalesce(module_id, '00000000-0000-0000-0000-000000000000'::uuid), kind);
create trigger vw_email_templates_touch before update on public.vw_email_templates
  for each row execute function public.vw_touch_updated_at();

-- ── send log ────────────────────────────────────────────────────────────────
create table public.vw_email_log (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.vw_workspaces(id) on delete cascade,
  module_id     uuid references public.vw_modules(id) on delete set null,
  submission_id uuid references public.vw_submissions(id) on delete set null,
  job_id        uuid,
  kind          text not null,
  to_email      text not null check (char_length(to_email) <= 254),
  subject       text,
  status        text not null check (status in ('sent','failed','skipped_limit','suppressed','bounced','complained')),
  provider_id   text,
  error         text check (error is null or char_length(error) <= 500),
  created_at    timestamptz not null default now()
);
create index vw_email_log_ws_created_idx on public.vw_email_log (workspace_id, created_at desc);
create index vw_email_log_provider_idx on public.vw_email_log (provider_id) where provider_id is not null;

-- ── monthly usage (plan caps) ───────────────────────────────────────────────
create table public.vw_email_usage (
  workspace_id uuid not null references public.vw_workspaces(id) on delete cascade,
  period       text not null check (period ~ '^\d{4}-\d{2}$'),
  sent_count   integer not null default 0 check (sent_count >= 0),
  updated_at   timestamptz not null default now(),
  primary key (workspace_id, period)
);

-- ── scheduled jobs (reminders, follow-ups, review requests) ────────────────
create table public.vw_scheduled_jobs (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.vw_workspaces(id) on delete cascade,
  submission_id uuid references public.vw_submissions(id) on delete cascade,
  template_id   uuid references public.vw_email_templates(id) on delete cascade,
  kind          text not null,
  run_at        timestamptz not null,
  status        text not null default 'pending' check (status in ('pending','running','done','failed','cancelled')),
  attempts      integer not null default 0,
  payload       jsonb not null default '{}'::jsonb,
  last_error    text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index vw_scheduled_jobs_due_idx on public.vw_scheduled_jobs (run_at) where status = 'pending';
create trigger vw_scheduled_jobs_touch before update on public.vw_scheduled_jobs
  for each row execute function public.vw_touch_updated_at();

-- ── suppressions (unsubscribes, bounces, complaints) ───────────────────────
create table public.vw_email_suppressions (
  workspace_id uuid not null references public.vw_workspaces(id) on delete cascade,
  email        text not null,
  reason       text not null check (reason in ('unsubscribe','bounce','complaint')),
  created_at   timestamptz not null default now(),
  primary key (workspace_id, email)
);

-- ── RLS ─────────────────────────────────────────────────────────────────────
alter table public.vw_email_templates    enable row level security;
alter table public.vw_email_log          enable row level security;
alter table public.vw_email_usage        enable row level security;
alter table public.vw_scheduled_jobs     enable row level security;
alter table public.vw_email_suppressions enable row level security;

create policy "owners read own templates" on public.vw_email_templates
  for select to authenticated using (public.vw_is_owner(workspace_id));
create policy "members read own email log" on public.vw_email_log
  for select to authenticated using (public.vw_is_member(workspace_id));
create policy "members read own email usage" on public.vw_email_usage
  for select to authenticated using (public.vw_is_member(workspace_id));

revoke insert, update, delete on public.vw_email_templates, public.vw_email_log, public.vw_email_usage from anon, authenticated;
revoke all on public.vw_scheduled_jobs, public.vw_email_suppressions from anon, authenticated;
-- sending_domain is set by the operator only.
revoke update (sending_domain) on public.vw_workspaces from authenticated;
grant select (sending_domain) on public.vw_workspaces to authenticated;

-- ── restricted role for revalor-automation ─────────────────────────────────
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'vw_automation') then
    create role vw_automation login noinherit;
  end if;
end $$;
grant usage on schema public to vw_automation;
grant select on public.vw_workspaces, public.vw_modules, public.vw_submissions, public.vw_email_templates to vw_automation;
grant select, update (delivered_at) on public.vw_events to vw_automation;
grant select, insert, update on public.vw_email_log, public.vw_email_usage, public.vw_scheduled_jobs to vw_automation;
grant select, insert, update on public.vw_email_suppressions to vw_automation;
-- The role bypasses nothing: give it explicit RLS policies scoped to itself.
alter role vw_automation set statement_timeout = '15s';
create policy "automation reads workspaces" on public.vw_workspaces for select to vw_automation using (true);
create policy "automation reads modules" on public.vw_modules for select to vw_automation using (true);
create policy "automation reads submissions" on public.vw_submissions for select to vw_automation using (true);
create policy "automation reads templates" on public.vw_email_templates for select to vw_automation using (true);
create policy "automation reads events" on public.vw_events for select to vw_automation using (true);
create policy "automation marks events" on public.vw_events for update to vw_automation using (true) with check (true);
create policy "automation email log" on public.vw_email_log for all to vw_automation using (true) with check (true);
create policy "automation email usage" on public.vw_email_usage for all to vw_automation using (true) with check (true);
create policy "automation jobs" on public.vw_scheduled_jobs for all to vw_automation using (true) with check (true);
create policy "automation suppressions" on public.vw_email_suppressions for all to vw_automation using (true) with check (true);

-- Atomic "count this send if under the cap" for the automation service.
create or replace function public.vw_take_email_credit(p_workspace uuid, p_period text, p_limit integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  insert into public.vw_email_usage (workspace_id, period, sent_count)
  values (p_workspace, p_period, 0)
  on conflict (workspace_id, period) do nothing;
  update public.vw_email_usage
     set sent_count = sent_count + 1, updated_at = now()
   where workspace_id = p_workspace and period = p_period and sent_count < p_limit
  returning sent_count into n;
  return n is not null;
end $$;
revoke all on function public.vw_take_email_credit(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.vw_take_email_credit(uuid, text, integer) to vw_automation, service_role;

-- ===== 20260926000004_vw_orphan_uploads.sql =====
-- A5 follow-up: find uploads nobody ever submitted (a visitor attached a file
-- and left). Returns object paths in vw-uploads older than p_older_hours that
-- no submission references, so a server-only cron can delete them through the
-- storage API. Read-only; server (service role) only.
create or replace function public.vw_orphan_uploads(p_older_hours integer default 24, p_limit integer default 500)
returns setof text language sql stable security definer set search_path = public, storage as $$
  select o.name
    from storage.objects o
   where o.bucket_id = 'vw-uploads'
     and o.created_at < now() - make_interval(hours => greatest(p_older_hours, 1))
     and not exists (
       select 1 from public.vw_submissions s
        where jsonb_path_exists(s.data, '$.* ? (@.path == $p)', jsonb_build_object('p', o.name))
     )
   order by o.created_at
   limit least(greatest(p_limit, 1), 1000);
$$;
revoke all on function public.vw_orphan_uploads(integer, integer) from public, anon, authenticated;
grant execute on function public.vw_orphan_uploads(integer, integer) to service_role;

-- ===== 20260926000005_vw_plans_billing.sql =====
-- VisionWorkx pricing: Starter $59 / Growth $129 / Pro $299, no free tier,
-- 14-day Starter trial via Stripe, plan caps enforced in code.
--
-- Access (plain English): billing columns are set by the server only (Stripe
-- webhook / operator). Members can READ their plan and billing status so the
-- dashboard can show it; nobody but the server can change them. Usage-alert
-- rows (which warning emails were already sent) are server-only.

-- ── no free tier ────────────────────────────────────────────────────────────
update public.vw_workspaces set plan = 'starter' where plan = 'free';
alter table public.vw_workspaces drop constraint if exists vw_workspaces_plan_check;
alter table public.vw_workspaces alter column plan set default 'starter';
alter table public.vw_workspaces add constraint vw_workspaces_plan_check check (plan in ('starter','growth','pro'));

-- ── billing state ───────────────────────────────────────────────────────────
alter table public.vw_workspaces
  add column if not exists billing_status text not null default 'none'
    check (billing_status in ('none','trialing','active','past_due','canceled','comped')),
  add column if not exists stripe_customer_id text unique,
  add column if not exists stripe_subscription_id text unique,
  add column if not exists trial_ends_at timestamptz,
  add column if not exists current_period_end timestamptz;
-- 'none'    = created, owner hasn't started a trial/subscription yet (forms can't go live)
-- 'comped'  = internal/demo workspace, never billed
update public.vw_workspaces set billing_status = 'comped' where slug in ('revalor-demo', 'revalor-business');

grant select (billing_status, trial_ends_at, current_period_end) on public.vw_workspaces to authenticated;
-- (no update grant: plan/billing columns are server-only)

-- ── one warning email per workspace, limit and month ───────────────────────
create table public.vw_usage_alerts (
  workspace_id uuid not null references public.vw_workspaces(id) on delete cascade,
  period       text not null check (period ~ '^\d{4}-\d{2}$'),
  kind         text not null check (kind in ('submissions_80','submissions_100','submissions_150','emails_100','storage_100')),
  created_at   timestamptz not null default now(),
  primary key (workspace_id, period, kind)
);
alter table public.vw_usage_alerts enable row level security;
revoke all on public.vw_usage_alerts from anon, authenticated;
grant select, insert on public.vw_usage_alerts to vw_automation;
create policy "automation usage alerts" on public.vw_usage_alerts for all to vw_automation using (true) with check (true);

-- ── storage used by a workspace (bytes), for the storage cap ───────────────
create or replace function public.vw_workspace_storage_bytes(p_workspace uuid)
returns bigint language sql stable security definer set search_path = public, storage as $$
  select coalesce(sum((o.metadata->>'size')::bigint), 0)
    from storage.objects o
   where o.bucket_id = 'vw-uploads'
     and split_part(o.name, '/', 1) in (select id::text from public.vw_modules where workspace_id = p_workspace);
$$;
revoke all on function public.vw_workspace_storage_bytes(uuid) from public, anon, authenticated;
grant execute on function public.vw_workspace_storage_bytes(uuid) to service_role;

-- ── fast monthly submission counts ─────────────────────────────────────────
-- (vw_submissions_ws_created_idx on (workspace_id, created_at desc) already covers it)

-- ===== 20260926000006_vw_self_serve.sql =====
-- Self-serve signup: a business owner signs up at modules.revalorllc.com/start,
-- confirms their email (magic link), and creates their own workspace.
--
-- Access (plain English): these columns are written by the server only.
-- Members can read their workspace's onboarding state (for the checklist).
-- One self-created workspace per account — more go through Revalor.

alter table public.vw_workspaces
  add column if not exists created_by uuid references auth.users(id) on delete set null,
  add column if not exists self_serve boolean not null default false,
  add column if not exists install_requested_at timestamptz;

create unique index if not exists vw_workspaces_one_self_serve_per_user
  on public.vw_workspaces (created_by) where self_serve;

grant select (self_serve, install_requested_at, created_at) on public.vw_workspaces to authenticated;

-- New alert kinds for onboarding emails (once per workspace per month bucket).
alter table public.vw_usage_alerts drop constraint if exists vw_usage_alerts_kind_check;
alter table public.vw_usage_alerts add constraint vw_usage_alerts_kind_check check (kind in (
  'submissions_80','submissions_100','submissions_150','emails_100','storage_100',
  'welcome','install_nudge','install_request'
));

-- ===== 20260926000007_vw_module_payments.sql =====
-- Stripe Connect for module workspaces, separate from the platform
-- subscription billing added in 20260926000005. This lets a workspace
-- collect payments FROM ITS OWN CUSTOMERS (deposits, invoices) through its
-- own connected Stripe account -- same Standard/direct-charge/application-fee
-- model already proven for generated apps (lib/apps/payments.ts), just
-- rescoped from `apps` to `vw_workspaces`.
--
-- Access (plain English): Connect fields are set by the server only (Stripe
-- webhook / onboarding route). Members can read their own workspace's
-- connect status so the dashboard can show it; nobody but the server can
-- change it. Submission payment fields follow the same pattern: members can
-- read their own submissions' payment state (already true via the existing
-- submissions policy), but only the server can write it.

alter table public.vw_workspaces
  add column if not exists stripe_connect_account_id text unique,
  add column if not exists connect_payments_status text not null default 'none'
    check (connect_payments_status in ('none','pending','active')),
  add column if not exists connect_payments_test_mode boolean not null default false;

grant select (stripe_connect_account_id, connect_payments_status) on public.vw_workspaces to authenticated;
-- (no update grant: these columns are server-only, same as the billing columns)

alter table public.vw_submissions
  add column if not exists payment_status text not null default 'none'
    check (payment_status in ('none','pending','paid','failed')),
  add column if not exists payment_amount_cents integer check (payment_amount_cents is null or payment_amount_cents > 0),
  add column if not exists stripe_checkout_session_id text;

-- vw_submissions was never column-restricted for select (unlike
-- vw_workspaces), so members already read these new columns via the core
-- migration's "members read own submissions" row policy. The existing
-- `grant update (status, notes)` is untouched -- payment fields stay
-- server-only, same as billing_status on vw_workspaces.

-- ===== 20260927000008_vw_bookings.sql =====
-- Online booking (A7-A). One calendar per workspace: confirmed bookings
-- (including their buffer time) can never overlap -- enforced by the
-- database with an exclusion constraint, so two visitors racing for the same
-- slot can't both win.
--
-- Access (plain English): members can read their own workspace's bookings;
-- nobody but the server writes them (it checks availability first).

create extension if not exists btree_gist;

create table public.vw_bookings (
  id                uuid primary key default gen_random_uuid(),
  workspace_id      uuid not null references public.vw_workspaces(id) on delete cascade,
  module_id         uuid not null references public.vw_modules(id) on delete cascade,
  submission_id     uuid references public.vw_submissions(id) on delete set null,
  service_id        text not null,
  service_name      text not null,
  starts_at         timestamptz not null,
  ends_at           timestamptz not null,
  block_ends_at     timestamptz not null,           -- ends_at + buffer
  status            text not null default 'confirmed' check (status in ('confirmed','cancelled')),
  customer_tz       text,
  manage_token_hash text not null unique,           -- only a hash; the link holds the token
  reminder_job_id   uuid references public.vw_scheduled_jobs(id) on delete set null,
  cancelled_at      timestamptz,
  created_at        timestamptz not null default now(),
  check (ends_at > starts_at and block_ends_at >= ends_at),
  constraint vw_bookings_no_overlap exclude using gist (
    workspace_id with =, tstzrange(starts_at, block_ends_at) with &&
  ) where (status = 'confirmed')
);
create index vw_bookings_ws_start_idx on public.vw_bookings (workspace_id, starts_at);

alter table public.vw_bookings enable row level security;
create policy "members read own bookings" on public.vw_bookings
  for select to authenticated using (public.vw_is_member(workspace_id));
revoke insert, update, delete on public.vw_bookings from anon, authenticated;
revoke all on public.vw_bookings from anon;

-- ===== 20260927000009_vw_calendar_sync.sql =====
-- Google Calendar sync for booking modules (A7-B). One connected calendar
-- per workspace (the owner's primary): its busy times block booking slots,
-- and confirmed bookings are written to it as events.
--
-- Access (plain English): only the server can read or write calendar
-- connections -- not even the workspace's own members -- because each row
-- holds the (encrypted) Google refresh token. The Settings page shows
-- connection status through the server. The new booking column is written by
-- the server like the rest of vw_bookings; members can already read it via
-- the existing "members read own bookings" policy.

create table public.vw_calendar_connections (
  workspace_id      uuid primary key references public.vw_workspaces(id) on delete cascade,
  provider          text not null default 'google' check (provider in ('google')),
  account_email     text check (account_email is null or char_length(account_email) <= 254),
  calendar_id       text not null default 'primary',
  refresh_token_enc text,            -- AES-256-GCM (CALENDAR_TOKEN_KEY); null once disconnected
  status            text not null default 'active' check (status in ('active','error','disconnected')),
  last_error        text,
  connected_by      uuid references auth.users(id) on delete set null,
  connected_at      timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

alter table public.vw_calendar_connections enable row level security;
-- No policies on purpose: with RLS on and no policy, members and visitors can't
-- read or change anything here; only the server (service role) can.
revoke all on public.vw_calendar_connections from anon, authenticated;

alter table public.vw_bookings add column if not exists gcal_event_id text;

-- ===== 20260928000010_vw_workspace_is_test.sql =====
-- APPLY TO: visionworkx-modules (project vgyvycepumnrtseciofx), NOT the main project.
--
-- Workspaces created by the QA suite. Excluded from admin stats, billing and
-- usage alerts; the suite deletes its own is_test workspaces after each run.
-- Access (plain English): unchanged -- not added to the column grants, so
-- members can't see or set it; only the server can.
alter table public.vw_workspaces
  add column if not exists is_test boolean not null default false;
create index if not exists vw_workspaces_is_test_idx
  on public.vw_workspaces (is_test) where is_test;

-- ===== 20261010000011_vw_receptionist.sql =====
-- AI receptionist (chat + voice) for VisionWorkx modules. Additive, except two
-- check constraints widened in place (same drop-if-exists/add pattern as
-- 20260926000005_vw_plans_billing and 20260926000006_vw_self_serve). The drops
-- were explicitly OK'd; each is immediately replaced by a wider check, so all
-- existing rows stay valid.
--
-- Access model (plain English):
--   * Business logins (owners and staff) can READ their own workspace's
--     receptionist conversations, transcripts, phone number, calls and usage —
--     never another workspace's.
--   * Nobody signed in can write to these tables. Every write goes through the
--     VisionWorkx server (service role), same as submissions.
--   * Some columns are hidden even from the owner: the chat visitor's token
--     hash, AI token/cost columns, and the voice provider's agent id.
--   * Website visitors and callers never touch the database directly.
--   * The usage counter only changes through vw_receptionist_add_usage(),
--     which adds atomically so two calls can't race past the cap.

-- 1. Allow the new module type.
alter table public.vw_modules drop constraint if exists vw_modules_type_check;
alter table public.vw_modules add constraint vw_modules_type_check
  check (type in ('lead_capture','booking','quote_calculator','intake_form','receptionist'));

-- 2. New usage-alert kinds.
alter table public.vw_usage_alerts drop constraint if exists vw_usage_alerts_kind_check;
alter table public.vw_usage_alerts add constraint vw_usage_alerts_kind_check check (kind in (
  'submissions_80','submissions_100','submissions_150','emails_100','storage_100',
  'welcome','install_nudge','install_request',
  'chats_80','chats_100','chats_150','voice_80','voice_100'
));

-- 3. Conversations (one per chat session or phone call).
create table public.vw_receptionist_conversations (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null references public.vw_workspaces(id) on delete cascade,
  module_id      uuid not null references public.vw_modules(id) on delete cascade,
  channel        text not null check (channel in ('chat','voice')),
  visitor_hash   text,                       -- sha256 of the chat visitor token (chat only)
  submission_id  uuid references public.vw_submissions(id) on delete set null,
  message_count  integer not null default 0,
  tokens_in      integer not null default 0,
  tokens_out     integer not null default 0,
  cost_usd       numeric(10,4) not null default 0,
  started_at     timestamptz not null default now(),
  last_at        timestamptz not null default now()
);
create index vw_receptionist_conv_ws_idx on public.vw_receptionist_conversations (workspace_id, started_at desc);

create table public.vw_receptionist_messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.vw_receptionist_conversations(id) on delete cascade,
  workspace_id    uuid not null references public.vw_workspaces(id) on delete cascade,
  role            text not null check (role in ('visitor','assistant')),
  content         text not null check (char_length(content) <= 4000),
  created_at      timestamptz not null default now()
);
create index vw_receptionist_msg_conv_idx on public.vw_receptionist_messages (conversation_id, created_at);

-- 4. Phone numbers (max one active per workspace).
create table public.vw_receptionist_numbers (
  id                 uuid primary key default gen_random_uuid(),
  workspace_id       uuid not null references public.vw_workspaces(id) on delete cascade,
  module_id          uuid not null references public.vw_modules(id) on delete cascade,
  phone_e164         text not null check (phone_e164 ~ '^\+1[0-9]{10}$'),
  provider           text not null default 'retell' check (provider in ('retell')),
  provider_agent_id  text,
  status             text not null default 'active' check (status in ('active','released')),
  created_at         timestamptz not null default now(),
  released_at        timestamptz
);
create unique index vw_receptionist_numbers_active_ws on public.vw_receptionist_numbers (workspace_id) where status = 'active';
create unique index vw_receptionist_numbers_phone on public.vw_receptionist_numbers (phone_e164) where status = 'active';

-- 5. Calls.
create table public.vw_receptionist_calls (
  id                uuid primary key default gen_random_uuid(),
  workspace_id      uuid not null references public.vw_workspaces(id) on delete cascade,
  conversation_id   uuid references public.vw_receptionist_conversations(id) on delete set null,
  provider_call_id  text not null unique,
  from_number       text check (from_number is null or char_length(from_number) <= 20),
  duration_seconds  integer not null default 0,
  cost_usd          numeric(10,4) not null default 0,
  outcome           text check (outcome in ('booked','message','transferred','answered','abandoned')),
  summary           text check (summary is null or char_length(summary) <= 2000),
  started_at        timestamptz not null default now(),
  ended_at          timestamptz
);
create index vw_receptionist_calls_ws_idx on public.vw_receptionist_calls (workspace_id, started_at desc);

-- 6. Monthly usage counters + an atomic add that enforces the voice cap.
create table public.vw_receptionist_usage (
  workspace_id   uuid not null references public.vw_workspaces(id) on delete cascade,
  period         text not null check (period ~ '^[0-9]{4}-[0-9]{2}$'),
  chats          integer not null default 0,
  voice_seconds  integer not null default 0,
  primary key (workspace_id, period)
);

create or replace function public.vw_receptionist_add_usage(
  p_workspace uuid, p_period text, p_chats integer, p_voice_seconds integer)
returns table (chats integer, voice_seconds integer)
language sql security definer set search_path = public as $$
  insert into public.vw_receptionist_usage as u (workspace_id, period, chats, voice_seconds)
  values (p_workspace, p_period, greatest(p_chats,0), greatest(p_voice_seconds,0))
  on conflict (workspace_id, period) do update
    set chats = u.chats + greatest(p_chats,0),
        voice_seconds = u.voice_seconds + greatest(p_voice_seconds,0)
  returning u.chats, u.voice_seconds;
$$;
revoke all on function public.vw_receptionist_add_usage(uuid, text, integer, integer) from public, anon, authenticated;
grant execute on function public.vw_receptionist_add_usage(uuid, text, integer, integer) to service_role;

-- 7. Row Level Security.
alter table public.vw_receptionist_conversations enable row level security;
alter table public.vw_receptionist_messages      enable row level security;
alter table public.vw_receptionist_numbers       enable row level security;
alter table public.vw_receptionist_calls         enable row level security;
alter table public.vw_receptionist_usage         enable row level security;

create policy "members read own receptionist conversations" on public.vw_receptionist_conversations
  for select to authenticated using (public.vw_is_member(workspace_id));
create policy "members read own receptionist messages" on public.vw_receptionist_messages
  for select to authenticated using (public.vw_is_member(workspace_id));
create policy "members read own receptionist numbers" on public.vw_receptionist_numbers
  for select to authenticated using (public.vw_is_member(workspace_id));
create policy "members read own receptionist calls" on public.vw_receptionist_calls
  for select to authenticated using (public.vw_is_member(workspace_id));
create policy "members read own receptionist usage" on public.vw_receptionist_usage
  for select to authenticated using (public.vw_is_member(workspace_id));

revoke insert, update, delete on public.vw_receptionist_conversations, public.vw_receptionist_messages,
  public.vw_receptionist_numbers, public.vw_receptionist_calls, public.vw_receptionist_usage from anon, authenticated;
revoke all on public.vw_receptionist_conversations, public.vw_receptionist_messages,
  public.vw_receptionist_numbers, public.vw_receptionist_calls, public.vw_receptionist_usage from anon;
-- Hide visitor_hash, token/cost columns and provider_agent_id from client logins (column-level read).
revoke select on public.vw_receptionist_conversations, public.vw_receptionist_numbers from authenticated;
grant select (id, workspace_id, module_id, channel, submission_id, message_count, started_at, last_at)
  on public.vw_receptionist_conversations to authenticated;
grant select (id, workspace_id, module_id, phone_e164, status, created_at, released_at)
  on public.vw_receptionist_numbers to authenticated;

-- ===== 20261010000012_vw_receptionist_calls_grants.sql =====
-- Follow-up to 20261010000011_vw_receptionist (already applied): hide the
-- per-call AI cost from client logins, as that migration's header promised.
-- vw_receptionist_calls only had insert/update/delete revoked, so members could
-- still read every column (including cost_usd) of their own workspace's calls.
--
-- Access (plain English): unchanged rows — members still read only their own
-- workspace's calls (the existing RLS policy) — but now only these columns;
-- cost_usd stays server-only. No data or columns are changed or removed.

revoke select on public.vw_receptionist_calls from authenticated;
grant select (id, workspace_id, conversation_id, provider_call_id, from_number,
              duration_seconds, outcome, summary, started_at, ended_at)
  on public.vw_receptionist_calls to authenticated;

-- ===== 20261216000013_vw_hub_directory.sql =====
-- Revalor Hub Phase 1: public directory of client businesses.
-- APPLY TO: visionworkx-modules (project vgyvycepumnrtseciofx), NOT the main project.
-- Reuses vw_workspaces as the "tenant": one workspace per client business, so a Hub
-- client is the same login, Stripe customer and lead inbox as a Modules client.
-- Hub data is a 1:1 extension (vw_hub_listings.workspace_id). vw_workspaces itself is
-- NOT changed and is never readable by the public (it holds webhook_secret).
--
-- Run ONCE, in a fresh SQL-editor tab. Rollback (new tables only, nothing depends on
-- them; needs the owner's OK because it deletes Hub data):
--   drop table if exists public.vw_hub_placements, public.vw_hub_listing_categories,
--     public.vw_hub_sections, public.vw_hub_categories, public.vw_hub_listings;
--   drop function if exists public.vw_hub_join_text(text[]);
--
-- Access (plain English):
--   * Anyone (signed out included) can read ACTIVE listings, their VISIBLE sections,
--     their categories and their CURRENT placements. Nothing else.
--   * A workspace's own members can also read their listing while it's draft/paused.
--   * Nobody but the VisionWorkx server (service role) can create or change anything.
--     Owner editing arrives in Phase 3 with column-level grants (tier, status,
--     subdomain, custom_domain stay server-only even then).
--   * Revalor admin goes through the server-side admin API (Phase 3b), not RLS.

-- array_to_string is only STABLE, which a stored generated column won't accept.
-- For text[] it is in fact deterministic, so this wrapper is declared IMMUTABLE.
create or replace function public.vw_hub_join_text(arr text[]) returns text
language sql immutable parallel safe set search_path = '' as $$
  select coalesce(pg_catalog.array_to_string(arr, ' '), '')
$$;

-- ── listing: one per workspace ──────────────────────────────────────────────
create table public.vw_hub_listings (
  workspace_id   uuid primary key references public.vw_workspaces(id) on delete cascade,
  slug           text not null unique check (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$'),
  business_name  text not null check (char_length(business_name) between 1 and 120),
  tier           text not null default 'listing' check (tier in ('listing','microsite','pro')),
  status         text not null default 'draft'   check (status in ('draft','active','paused')),
  subdomain      text unique check (subdomain is null or subdomain ~ '^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$'),
  custom_domain  text unique check (custom_domain is null or char_length(custom_domain) <= 253),
  template_key   text not null default 'trades' check (template_key in ('trades','professional','food_retail')),
  theme          jsonb not null default '{}'::jsonb,          -- preset key + colours only
  tagline        text check (tagline is null or char_length(tagline) <= 160),
  about          text check (about is null or char_length(about) <= 4000),
  phone          text check (phone is null or char_length(phone) <= 40),
  email          text check (email is null or char_length(email) <= 254),
  website_url    text check (website_url is null or website_url ~ '^https?://'),
  street         text check (street is null or char_length(street) <= 200),
  city           text check (city is null or char_length(city) <= 100),
  region         text check (region is null or char_length(region) <= 50),   -- state, e.g. DE
  postal_code    text check (postal_code is null or char_length(postal_code) <= 20),
  show_address   boolean not null default true,               -- service-area businesses can hide it
  service_area   text[] not null default '{}',
  hours          jsonb not null default '{}'::jsonb,          -- {"mon":[["08:00","17:00"]],...}
  socials        jsonb not null default '{}'::jsonb,          -- {"facebook":"https://..."}
  logo_url       text check (logo_url is null or logo_url ~ '^https://'),
  hero_url       text check (hero_url is null or hero_url ~ '^https://'),
  veteran_owned  boolean not null default false,
  is_sample      boolean not null default false,              -- seeded demo rows, badged "Sample"
  -- The public reads these instead of street / postal_code (see grants below), so a
  -- home-based business that hides its address never exposes it through the API.
  public_street      text generated always as (case when show_address then street end) stored,
  public_postal_code text generated always as (case when show_address then postal_code end) stored,
  search         tsvector generated always as (
                   setweight(to_tsvector('english', coalesce(business_name,'')), 'A') ||
                   setweight(to_tsvector('english', coalesce(tagline,'')), 'B') ||
                   setweight(to_tsvector('english', coalesce(city,'') || ' ' || public.vw_hub_join_text(service_area)), 'B') ||
                   setweight(to_tsvector('english', coalesce(about,'')), 'C')
                 ) stored,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index vw_hub_listings_active_idx on public.vw_hub_listings (status) where status = 'active';
create index vw_hub_listings_search_idx on public.vw_hub_listings using gin (search);
create trigger vw_hub_listings_touch before update on public.vw_hub_listings
  for each row execute function public.vw_touch_updated_at();

-- ── template sections ───────────────────────────────────────────────────────
create table public.vw_hub_sections (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.vw_hub_listings(workspace_id) on delete cascade,
  type         text not null check (type in ('services','gallery','testimonials','faq','cta')),
  position     integer not null default 0,
  content      jsonb not null default '{}'::jsonb,
  visible      boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index vw_hub_sections_ws_idx on public.vw_hub_sections (workspace_id, position);
create trigger vw_hub_sections_touch before update on public.vw_hub_sections
  for each row execute function public.vw_touch_updated_at();

-- ── categories ──────────────────────────────────────────────────────────────
create table public.vw_hub_categories (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique check (slug ~ '^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$'),
  name        text not null check (char_length(name) between 1 and 80),
  description text check (description is null or char_length(description) <= 300),
  position    integer not null default 0,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table public.vw_hub_listing_categories (
  workspace_id uuid not null references public.vw_hub_listings(workspace_id) on delete cascade,
  category_id  uuid not null references public.vw_hub_categories(id) on delete cascade,
  is_primary   boolean not null default false,
  primary key (workspace_id, category_id)
);
create index vw_hub_listing_categories_cat_idx on public.vw_hub_listing_categories (category_id);

-- ── paid placements (featured / category top / spotlight) ──────────────────
create table public.vw_hub_placements (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.vw_hub_listings(workspace_id) on delete cascade,
  type         text not null check (type in ('featured','category_top','spotlight')),
  category_id  uuid references public.vw_hub_categories(id) on delete cascade,
  starts_at    timestamptz not null default now(),
  ends_at      timestamptz not null,
  created_at   timestamptz not null default now(),
  check (ends_at > starts_at),
  check (type <> 'category_top' or category_id is not null)
);
create index vw_hub_placements_live_idx on public.vw_hub_placements (type, starts_at, ends_at);

-- ── Row Level Security ──────────────────────────────────────────────────────
alter table public.vw_hub_listings           enable row level security;
alter table public.vw_hub_sections           enable row level security;
alter table public.vw_hub_categories         enable row level security;
alter table public.vw_hub_listing_categories enable row level security;
alter table public.vw_hub_placements         enable row level security;

revoke all on public.vw_hub_listings, public.vw_hub_sections, public.vw_hub_categories,
              public.vw_hub_listing_categories, public.vw_hub_placements from anon, authenticated;
grant select on public.vw_hub_sections, public.vw_hub_categories,
                public.vw_hub_listing_categories, public.vw_hub_placements to anon, authenticated;
-- Listings: column-level read. NOT granted: street and postal_code (the public gets
-- public_street / public_postal_code, which are empty when the address is hidden),
-- and subdomain, custom_domain, theme (server-only until the phases that need them).
grant select (workspace_id, slug, business_name, tier, status, template_key, tagline, about, phone, email,
              website_url, public_street, city, region, public_postal_code, show_address, service_area, hours,
              socials, logo_url, hero_url, veteran_owned, is_sample, search, created_at, updated_at)
  on public.vw_hub_listings to anon, authenticated;

-- Anyone may read a listing that is active.
create policy "public reads active listings" on public.vw_hub_listings
  for select to anon, authenticated using (status = 'active');
-- A workspace's members may read their own listing in any status (draft preview).
create policy "members read own listing" on public.vw_hub_listings
  for select to authenticated using (public.vw_is_member(workspace_id));

-- Anyone may read a visible section of an active listing.
create policy "public reads visible sections" on public.vw_hub_sections
  for select to anon, authenticated using (
    visible and exists (select 1 from public.vw_hub_listings l
                        where l.workspace_id = vw_hub_sections.workspace_id and l.status = 'active'));
-- Members may read all of their own sections, hidden ones included.
create policy "members read own sections" on public.vw_hub_sections
  for select to authenticated using (public.vw_is_member(workspace_id));

-- Anyone may read active categories.
create policy "public reads active categories" on public.vw_hub_categories
  for select to anon, authenticated using (active);

-- Anyone may see which categories an active listing is in.
create policy "public reads active listing categories" on public.vw_hub_listing_categories
  for select to anon, authenticated using (
    exists (select 1 from public.vw_hub_listings l
            where l.workspace_id = vw_hub_listing_categories.workspace_id and l.status = 'active'));
create policy "members read own listing categories" on public.vw_hub_listing_categories
  for select to authenticated using (public.vw_is_member(workspace_id));

-- Anyone may see placements that are running now, for active listings.
create policy "public reads live placements" on public.vw_hub_placements
  for select to anon, authenticated using (
    now() >= starts_at and now() < ends_at
    and exists (select 1 from public.vw_hub_listings l
                where l.workspace_id = vw_hub_placements.workspace_id and l.status = 'active'));
create policy "members read own placements" on public.vw_hub_placements
  for select to authenticated using (public.vw_is_member(workspace_id));

-- No insert/update/delete policies: only the server (service role) writes in Phase 1.

-- ── starter categories (data, editable later from the admin API) ───────────
-- (category rows are copied with the data, so their ids match)

-- Sample listings (5–10, is_sample = true, workspaces billing_status 'comped') are
-- inserted by a separate seed script, not this migration, so removing them later is
-- one clearly-scoped step that needs your OK.

-- ===== 20261216000014_vw_hub_microsites.sql =====
-- Revalor Hub Phase 2: client microsites at <subdomain>.sites.revalorllc.com.
-- APPLY TO: visionworkx-modules (project vgyvycepumnrtseciofx), NOT the main project.
-- Safe to re-run. Rollback (needs the owner's OK):
--   revoke select (subdomain, custom_domain, theme) on public.vw_hub_listings from anon, authenticated;
--   alter table public.vw_hub_listings drop constraint if exists vw_hub_listings_subdomain_format,
--     drop constraint if exists vw_hub_listings_custom_domain_format;
--
-- Access (plain English):
--   * The public may now read a listing's site address (subdomain, custom_domain) and
--     its preset theme. These are public by nature once a microsite is live, and RLS
--     still limits the public to ACTIVE listings only. Street / postal code stay hidden.
--   * Nothing else changes: only the server writes.

-- Site addresses are stored lowercase, and a few names are reserved so a client can
-- never take an address that looks like ours.
-- Guarded so a second run is harmless.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'vw_hub_listings_subdomain_format') then
    alter table public.vw_hub_listings add constraint vw_hub_listings_subdomain_format check (
      subdomain is null or (
        subdomain = lower(subdomain)
        and subdomain not in ('www','api','app','admin','mail','email','ftp','hub','directory','sites',
                              'revalor','support','help','status','login','secure','billing','static','cdn')
      )
    );
  end if;
  if not exists (select 1 from pg_constraint where conname = 'vw_hub_listings_custom_domain_format') then
    alter table public.vw_hub_listings add constraint vw_hub_listings_custom_domain_format check (
      custom_domain is null or (
        custom_domain = lower(custom_domain)
        and custom_domain ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$'
        and custom_domain not like '%revalorllc.com'
        and custom_domain not like '%.vercel.app'
      )
    );
  end if;
end $$;

grant select (subdomain, custom_domain, theme) on public.vw_hub_listings to anon, authenticated;

-- ===== 20261216000015_vw_hub_editor.sql =====
-- Revalor Hub Phase 3: client editor (draft → preview → publish) and photo storage.
-- APPLY TO: visionworkx-modules (project vgyvycepumnrtseciofx), NOT the main project.
-- Safe to re-run. Rollback (needs the owner's OK; the bucket must be emptied first):
--   drop function if exists public.vw_hub_publish(uuid, jsonb);
--   drop table if exists public.vw_hub_drafts;
--   drop table if exists public.vw_hub_upload_links;
--   delete from storage.buckets where id = 'vw-hub-media';
--
-- Access (plain English):
--   * vw_hub_drafts — one unpublished draft per business. RLS is ON with NO policies, so
--     no browser can read or write it. Owners reach their own draft only through
--     VisionWorkx server routes that first check they own the workspace.
--   * vw-hub-media bucket — photos for Hub profiles and microsites. Anyone can VIEW a photo
--     (they appear on public pages), but there are NO storage policies, so no browser can
--     list, upload or delete. The server hands an owner a one-time upload link for a path
--     inside their own folder (<workspace id>/...). jpg/png/webp only, 5 MB max.
--   * vw_hub_upload_links — one row per photo upload link handed out, so the server can
--     cap uploads per business per day. RLS ON, NO policies: server only.
--   * vw_hub_publish() — copies a checked draft into the live listing, its sections and
--     categories in one step (all or nothing). Only the server (service role) may run it.

create table if not exists public.vw_hub_drafts (
  workspace_id uuid primary key references public.vw_hub_listings(workspace_id) on delete cascade,
  data         jsonb not null,
  updated_by   uuid,
  updated_at   timestamptz not null default now()
);
alter table public.vw_hub_drafts enable row level security;
revoke all on public.vw_hub_drafts from anon, authenticated;

create table if not exists public.vw_hub_upload_links (
  id           bigint generated always as identity primary key,
  workspace_id uuid not null references public.vw_hub_listings(workspace_id) on delete cascade,
  created_at   timestamptz not null default now()
);
create index if not exists vw_hub_upload_links_ws_idx on public.vw_hub_upload_links (workspace_id, created_at);
alter table public.vw_hub_upload_links enable row level security;
revoke all on public.vw_hub_upload_links from anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vw-hub-media', 'vw-hub-media', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

-- p_data is the draft AFTER the server has validated it (lib/hub/editor.ts):
--   { profile: {business_name, tagline, about, phone, email, website_url, street, city, region,
--               postal_code, show_address, service_area[], socials{}, veteran_owned, logo_url, hero_url},
--     hours: {...}, template_key, theme: {preset}, categories: [slug, ...] (first = primary),
--     sections: [{type, visible, content}, ...] }  -- order = position
create or replace function public.vw_hub_publish(p_workspace uuid, p_data jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  pr jsonb := p_data->'profile';
begin
  update public.vw_hub_listings set
    business_name = pr->>'business_name',
    tagline       = nullif(pr->>'tagline', ''),
    about         = nullif(pr->>'about', ''),
    phone         = nullif(pr->>'phone', ''),
    email         = nullif(pr->>'email', ''),
    website_url   = nullif(pr->>'website_url', ''),
    street        = nullif(pr->>'street', ''),
    city          = nullif(pr->>'city', ''),
    region        = nullif(pr->>'region', ''),
    postal_code   = nullif(pr->>'postal_code', ''),
    show_address  = coalesce((pr->>'show_address')::boolean, true),
    service_area  = coalesce(array(select jsonb_array_elements_text(pr->'service_area')), '{}'),
    socials       = coalesce(pr->'socials', '{}'::jsonb),
    veteran_owned = coalesce((pr->>'veteran_owned')::boolean, false),
    logo_url      = nullif(pr->>'logo_url', ''),
    hero_url      = nullif(pr->>'hero_url', ''),
    hours         = coalesce(p_data->'hours', '{}'::jsonb),
    template_key  = coalesce(p_data->>'template_key', template_key),
    theme         = coalesce(p_data->'theme', theme)
  where workspace_id = p_workspace;
  if not found then raise exception 'no Hub listing for workspace %', p_workspace; end if;

  delete from public.vw_hub_sections where workspace_id = p_workspace;
  insert into public.vw_hub_sections (workspace_id, type, position, content, visible)
  select p_workspace, s.value->>'type', (s.ordinality * 10)::int,
         coalesce(s.value->'content', '{}'::jsonb), coalesce((s.value->>'visible')::boolean, true)
    from jsonb_array_elements(coalesce(p_data->'sections', '[]'::jsonb)) with ordinality s;

  delete from public.vw_hub_listing_categories where workspace_id = p_workspace;
  insert into public.vw_hub_listing_categories (workspace_id, category_id, is_primary)
  select p_workspace, c.id, k.ordinality = 1
    from jsonb_array_elements_text(coalesce(p_data->'categories', '[]'::jsonb)) with ordinality k
    join public.vw_hub_categories c on c.slug = k.value and c.active;

  delete from public.vw_hub_drafts where workspace_id = p_workspace;
end $$;
revoke all on function public.vw_hub_publish(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.vw_hub_publish(uuid, jsonb) to service_role;

-- ===== 20261219000016_vw_hub_terms_acceptances.sql =====
-- Revalor Hub: proof that each customer agreed to the Terms (clickwrap record).
-- APPLY TO: visionworkx-modules (project vgyvycepumnrtseciofx), NOT the main project.
-- Safe to re-run. Rollback (needs the owner's OK; this is legal evidence, so export it first):
--   drop table if exists public.vw_hub_terms_acceptances;
--   drop function if exists public.vw_hub_terms_acceptances_immutable();
--
-- Access (plain English):
--   * One row per acceptance: who, which Terms version, a SHA-256 of the exact text, when, from
--     which IP and browser, the plan and price shown, and the checkbox words they saw.
--   * RLS is ON with NO policies and anon/authenticated have no grants, so no browser can read or
--     write it. Only VisionWorkx server code (service role) inserts rows.
--   * Append-only: a trigger refuses UPDATE, DELETE and TRUNCATE, even for the service role.

create table if not exists public.vw_hub_terms_acceptances (
  id                   uuid primary key default gen_random_uuid(),
  customer_id          uuid,
  email                text not null,
  terms_version        text not null,
  terms_hash           text not null check (terms_hash ~ '^[0-9a-f]{64}$'),
  privacy_version      text not null,
  accepted_at          timestamptz not null default now(),
  ip_address           inet,
  user_agent           text,
  tier                 text not null check (tier in ('listing','page','plus','pro')),
  billing_period       text not null check (billing_period in ('monthly','yearly','none')),
  price_shown          numeric(10,2) not null,
  setup_fee_shown      numeric(10,2) not null,
  minimum_term_months  int not null default 0,
  minimum_term_ends    date,
  refund_window_hours  int not null default 48,
  checkbox_text        text not null,
  source               text not null check (source in ('signup','reacceptance','upgrade'))
);
create index if not exists vw_hub_terms_acceptances_email_idx on public.vw_hub_terms_acceptances (lower(email), accepted_at desc);

alter table public.vw_hub_terms_acceptances enable row level security;
revoke all on public.vw_hub_terms_acceptances from anon, authenticated;

create or replace function public.vw_hub_terms_acceptances_immutable()
returns trigger language plpgsql as $$
begin
  raise exception 'vw_hub_terms_acceptances is append-only';
end $$;

drop trigger if exists vw_hub_terms_acceptances_no_change on public.vw_hub_terms_acceptances;
create trigger vw_hub_terms_acceptances_no_change
  before update or delete on public.vw_hub_terms_acceptances
  for each row execute function public.vw_hub_terms_acceptances_immutable();

drop trigger if exists vw_hub_terms_acceptances_no_truncate on public.vw_hub_terms_acceptances;
create trigger vw_hub_terms_acceptances_no_truncate
  before truncate on public.vw_hub_terms_acceptances
  for each statement execute function public.vw_hub_terms_acceptances_immutable();

-- ===== 20261219000017_vw_hub_signups.sql =====
-- Revalor Hub: one row per customer signup, from enquiry through payment to cancellation.
-- APPLY TO: visionworkx-modules (project vgyvycepumnrtseciofx), NOT the main project.
-- Safe to re-run. Rollback (needs the owner's OK; it holds billing history, export first):
--   drop table if exists public.vw_hub_signups;
--
-- Access (plain English):
--   * status: enquiry (sent from Get listed) -> approved (Revalor emailed a payment link) -> active
--     (paid) -> canceling (cancelled, plan runs to the end of the period) -> ended; or refunded
--     (cancelled inside the 48-hour window, before the build began).
--   * signup_at is the moment of payment. The 3-month minimum term and the 48-hour refund window both
--     count from it. build_started_at is set by Revalor ("Start build"); the refund needs it empty.
--   * charge_log records every money movement we make (refund, minimum-term charge), newest last.
--   * RLS is ON with NO policies and anon/authenticated have no grants: server only (service role).

create table if not exists public.vw_hub_signups (
  id                      uuid primary key default gen_random_uuid(),
  created_at              timestamptz not null default now(),
  name                    text not null,
  business                text not null,
  email                   text not null,
  phone                   text,
  tier                    text not null check (tier in ('listing','page','plus','pro')),
  billing                 text not null check (billing in ('monthly','yearly')),
  addon                   text not null default 'none',
  checklist_ready         text[] not null default '{}',
  acceptance_id           uuid references public.vw_hub_terms_acceptances(id),
  status                  text not null default 'enquiry'
                          check (status in ('enquiry','approved','active','canceling','ended','refunded','declined')),
  pay_token               text unique,
  approved_at             timestamptz,
  workspace_id            uuid references public.vw_workspaces(id) on delete set null,
  stripe_customer_id      text,
  stripe_subscription_id  text,
  signup_at               timestamptz,
  build_started_at        timestamptz,
  minimum_term_ends       date,
  cancel_requested_at     timestamptz,
  ends_at                 timestamptz,
  charge_log              jsonb not null default '[]'::jsonb
);
create index if not exists vw_hub_signups_email_idx on public.vw_hub_signups (lower(email));
create index if not exists vw_hub_signups_status_idx on public.vw_hub_signups (status, created_at desc);
create index if not exists vw_hub_signups_sub_idx on public.vw_hub_signups (stripe_subscription_id);

alter table public.vw_hub_signups enable row level security;
revoke all on public.vw_hub_signups from anon, authenticated;

-- ===== 20261223000018_vw_hub_review.sql =====
-- Revalor Hub 2.0: free self-serve listings that Revalor reviews before they go public.
-- APPLY TO: visionworkx-modules (project vgyvycepumnrtseciofx), NOT the main project.
-- Apply BEFORE merging the code that uses it (the /join signup writes review_status).
-- Safe to re-run. Rollback (needs the owner's OK; removes the review history):
--   alter table public.vw_hub_listings drop column if exists review_status,
--     drop column if exists submitted_at, drop column if exists reviewed_at,
--     drop column if exists review_note, drop column if exists signup_source;
--
-- What it adds to vw_hub_listings (no existing column changes):
--   * review_status: incomplete (just signed up) -> pending (owner submitted it) ->
--     needs_changes (Revalor sent it back with a note) or approved.
--     Existing listings were all set up by Revalor, so they start as 'approved'.
--   * submitted_at / reviewed_at: when the owner last submitted, when Revalor last decided.
--   * review_note: Revalor's note to the owner when sending it back (max 1,000 characters).
--   * signup_source: 'admin' (made by Revalor) or 'join' (the free /join signup).
--
-- Access (plain English): nothing changes. The public can still read only the columns it was
-- granted before (none of these new ones), and only for ACTIVE listings. Only VisionWorkx
-- server code (service role) writes these columns. Going public is still status = 'active',
-- which only Revalor sets.

alter table public.vw_hub_listings
  add column if not exists review_status text not null default 'approved',
  add column if not exists submitted_at  timestamptz,
  add column if not exists reviewed_at   timestamptz,
  add column if not exists review_note   text,
  add column if not exists signup_source text not null default 'admin';

do $$ begin
  alter table public.vw_hub_listings add constraint vw_hub_listings_review_status_check
    check (review_status in ('incomplete','pending','needs_changes','approved'));
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.vw_hub_listings add constraint vw_hub_listings_review_note_check
    check (review_note is null or char_length(review_note) <= 1000);
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.vw_hub_listings add constraint vw_hub_listings_signup_source_check
    check (signup_source in ('admin','join'));
exception when duplicate_object then null; end $$;

-- The admin review queue lists submitted listings, oldest first.
create index if not exists vw_hub_listings_review_idx
  on public.vw_hub_listings (review_status, submitted_at) where review_status in ('pending','needs_changes');

-- Belt and braces: the new columns are never readable from a browser.
revoke select (review_status, submitted_at, reviewed_at, review_note, signup_source)
  on public.vw_hub_listings from anon, authenticated;

-- ===== 20261223000019_vw_hub_events.sql =====
-- Revalor Hub 2.0 part D: privacy-friendly usage counts (no cookies, no personal data).
-- APPLY TO: visionworkx-modules (project vgyvycepumnrtseciofx), NOT the main project.
-- Apply BEFORE merging the code that writes it. Safe to re-run.
-- Rollback (needs the owner's OK; deletes the counts):
--   drop function if exists public.vw_hub_event_months(uuid, timestamptz);
--   drop function if exists public.vw_hub_event_totals(timestamptz, uuid);
--   drop table if exists public.vw_hub_events;
--
-- What it stores: one row per event: which event, when, which listing (for listing events)
-- and a short source label (e.g. "card", "profile", "header"). NO names, emails, phone numbers,
-- IP addresses, user agents, cookies or form contents. Counts are taps and views, not people.
--
-- Access (plain English): RLS is ON with NO policies and browsers have no grants, so nobody can
-- read or write it from a browser. Only VisionWorkx server code (service role) inserts rows and
-- runs the two counting functions, which are closed to everyone else.

create table if not exists public.vw_hub_events (
  id           bigint generated always as identity primary key,
  created_at   timestamptz not null default now(),
  event        text not null check (event in (
                 -- funnel (Hub 2.0 brief)
                 'hub_cta_get_listed_click','hub_signup_started','hub_signup_completed','hub_profile_submitted',
                 'hub_pricing_viewed','hub_upgrade_started','hub_upgrade_completed',
                 -- per listing
                 'hub_profile_view','hub_call_click','hub_directions_click','hub_website_click')),
  workspace_id uuid references public.vw_hub_listings(workspace_id) on delete cascade,
  source       text check (source is null or source ~ '^[a-z_]{1,30}$')
);
create index if not exists vw_hub_events_ws_idx on public.vw_hub_events (workspace_id, created_at) where workspace_id is not null;
create index if not exists vw_hub_events_event_idx on public.vw_hub_events (event, created_at);

alter table public.vw_hub_events enable row level security;
revoke all on public.vw_hub_events from anon, authenticated;

-- Per month and event for one listing (admin analytics, owner "Listing performance").
create or replace function public.vw_hub_event_months(p_workspace uuid, p_since timestamptz)
returns table (month text, event text, n bigint)
language sql stable set search_path = public as $$
  select to_char(date_trunc('month', created_at at time zone 'America/New_York'), 'YYYY-MM'), event, count(*)
  from public.vw_hub_events
  where workspace_id = p_workspace and created_at >= p_since
  group by 1, 2
$$;

-- Totals per event since a time, optionally for one listing (funnel report).
create or replace function public.vw_hub_event_totals(p_since timestamptz, p_workspace uuid default null)
returns table (event text, n bigint)
language sql stable set search_path = public as $$
  select event, count(*)
  from public.vw_hub_events
  where created_at >= p_since and (p_workspace is null or workspace_id = p_workspace)
  group by 1
$$;

revoke all on function public.vw_hub_event_months(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.vw_hub_event_totals(timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.vw_hub_event_months(uuid, timestamptz) to service_role;
grant execute on function public.vw_hub_event_totals(timestamptz, uuid) to service_role;

-- ===== 20261223000020_vw_hub_signup_kind.sql =====
-- Revalor Hub: paid upgrades of an EXISTING listing (owner "Upgrade" button, admin "Send upgrade
-- payment link"). APPLY TO: visionworkx-modules (project vgyvycepumnrtseciofx). Apply BEFORE merging.
-- Safe to re-run. Rollback (needs the owner's OK):
--   alter table public.vw_hub_signups drop column if exists kind;
--
-- kind = 'new'     a new customer from Get listed: paying creates their workspace and listing (as today).
-- kind = 'upgrade' an existing listing's owner: paying raises THAT listing's tier, and when the paid
--                  plan ends the listing drops back to the free tier instead of being hidden.
-- Existing rows are all 'new'. Access is unchanged (RLS on, no policies: server only).

alter table public.vw_hub_signups
  add column if not exists kind text not null default 'new';

do $$ begin
  alter table public.vw_hub_signups add constraint vw_hub_signups_kind_check check (kind in ('new','upgrade'));
exception when duplicate_object then null; end $$;

-- At most one open upgrade per listing, so two clicks can't make two payment links.
create unique index if not exists vw_hub_signups_open_upgrade_idx
  on public.vw_hub_signups (workspace_id) where kind = 'upgrade' and status in ('enquiry','approved');

commit;

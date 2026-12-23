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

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

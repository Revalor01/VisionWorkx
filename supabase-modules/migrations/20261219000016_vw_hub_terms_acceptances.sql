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

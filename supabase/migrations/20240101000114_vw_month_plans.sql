-- Monthly content planner (Social > Plan). One plan per brand per month holds
-- the owner's choices (products, platforms, posts/videos per week, weekly
-- themes, approved videos picked). The posts themselves stay in social_content,
-- tagged with month_plan_id so a week can be rebuilt and the daily autopilot
-- can stand down for a planned brand.
--
-- Access: RLS on with NO policies, like the other social tables — only
-- service-role server code reads or writes. Purely additive.
create table if not exists public.social_month_plans (
  id          uuid primary key default gen_random_uuid(),
  brand_id    uuid not null references public.social_brands(id) on delete cascade,
  month       text not null check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  config      jsonb not null default '{}'::jsonb,
  status      text not null default 'planning' check (status in ('planning', 'built', 'approved', 'archived')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (brand_id, month)
);

alter table public.social_month_plans enable row level security;

alter table public.social_content
  add column if not exists month_plan_id uuid references public.social_month_plans(id) on delete set null;

create index if not exists social_content_month_plan_idx
  on public.social_content (month_plan_id)
  where month_plan_id is not null;

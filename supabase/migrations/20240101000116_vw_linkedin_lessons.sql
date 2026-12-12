-- =============================================================
-- LinkedIn "AI in Practice" lesson series (Migration 116)
-- =============================================================
--
-- A numbered series of practical-AI teaching posts for the owner's PERSONAL
-- LinkedIn profile, generated on /admin/social -> LinkedIn. Fully separate
-- from linkedin_posts and the company-page Zapier pipeline: these are never
-- scheduled and never reach the RSS feed, so a personal lesson can't go out
-- as a Revalor LLC company post. The owner generates a lesson, edits it,
-- copies it, and posts it by hand (then may mark it posted for their own
-- tracking) -- hence just two statuses, draft -> posted.
--
--   lesson_number - 1, 2, 3 ... the series number shown as "Lesson N".
--   topic         - short label of what the lesson teaches (used so later
--                   lessons don't repeat a technique already covered).
--
-- New table only, nothing else touched. RLS on with NO policies
-- (service-role only, like linkedin_posts / vw_na_*); the admin reaches it
-- only through the admin-guarded /api/social/linkedin/lessons routes.
-- Safe to re-run.

create table if not exists public.vw_linkedin_lessons (
  id uuid primary key default gen_random_uuid(),
  lesson_number integer not null,
  topic text,
  hook text,
  caption text not null,
  hashtags text[] not null default '{}',
  status text not null default 'draft' check (status in ('draft', 'posted')),
  posted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Newest first in the panel, and fast lookup of the highest number so far.
create index if not exists vw_linkedin_lessons_number_idx
  on public.vw_linkedin_lessons (lesson_number desc);

alter table public.vw_linkedin_lessons enable row level security;

-- Rollback (destructive, needs explicit OK under CLAUDE.md):
--   drop table if exists public.vw_linkedin_lessons;

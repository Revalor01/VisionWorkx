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

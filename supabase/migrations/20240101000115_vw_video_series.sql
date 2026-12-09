-- Two-part video series: a Studio idea becomes two 15-second videos (Part 1 and Part 2) that share a
-- series_id. They are approved together and the monthly planner posts them on consecutive days.
--
-- Purely additive: two nullable columns and a partial index. Existing videos are untouched
-- (series_id null = a normal stand-alone video). No new table, so no new RLS.
alter table public.social_video_assets
  add column if not exists series_id uuid,
  add column if not exists series_part smallint check (series_part in (1, 2));
create index if not exists social_video_assets_series_idx
  on public.social_video_assets (series_id) where series_id is not null;

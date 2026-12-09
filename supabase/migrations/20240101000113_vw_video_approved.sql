-- Owner approval on a finished video, so the monthly planner (Social > Plan)
-- only ever picks videos Steve has approved by hand.
--
-- Purely additive: one nullable column, no change to status or any policy.
-- null = not approved; a timestamp = approved at that time.
alter table public.social_video_assets
  add column if not exists approved_at timestamptz;

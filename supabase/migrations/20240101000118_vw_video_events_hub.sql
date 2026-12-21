-- Allows plays of the Revalor Hub overview video ('revalor-hub') in vw_video_events,
-- written by revalor-products' /api/video-event and read by revalor-admin's
-- /traffic/products. Widens the video CHECK only; no data changes.

alter table public.vw_video_events
  drop constraint if exists vw_video_events_video_check;

alter table public.vw_video_events
  add constraint vw_video_events_video_check
    check (video in ('proactive','visionworkx','consulting','revalor-kids','sanctum','elevate','revalor-hub'));

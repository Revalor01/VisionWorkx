-- Adds "revalor_hub" (Revalor Hub, part of Revalor Business) as a product for
-- LinkedIn posts and Media Studio videos. Same pattern as migrations 83/87/91.

alter table public.linkedin_posts
  drop constraint linkedin_posts_product_check;

alter table public.linkedin_posts
  add constraint linkedin_posts_product_check
    check (product in ('visionworkx', 'proactive', 'revalor_consulting', 'revalor_hub', 'revalor'));

alter table public.social_video_assets
  drop constraint social_video_assets_studio_product_check;

alter table public.social_video_assets
  add constraint social_video_assets_studio_product_check
    check (studio_product in (
      'visionworkx', 'proactive', 'revalor_consulting', 'revalor_hub', 'chorebit', 'feelflow', 'mindbit',
      'sanctum', 'revalor'
    ));
